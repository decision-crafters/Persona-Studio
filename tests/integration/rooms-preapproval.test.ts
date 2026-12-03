import { randomBytes } from "node:crypto";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { ROOM_PREAPPROVAL_REASON } from "@/lib/chat/tool-view";
import { listMessages } from "@/lib/server/repos/conversations";
import { getRoomConversation } from "@/lib/server/repos/rooms";
import {
  getRoomPreapproval,
  listRoomToolRows,
  replaceRoomPreapproval,
} from "@/lib/server/repos/room-preapprovals";
import { eligibleForRoom } from "@/lib/server/rooms/preapproval-rules";
import { chunksOfStream, roomCtx, setupRoom } from "./rooms-helpers";
import {
  automaticOf,
  cardsOf,
  lookupModel,
  setupLookupRoom,
} from "./rooms-preapproval-helpers";
import { seedUser } from "./helpers";

/**
 * 022 T016 (SC-001; FR-008, FR-009, FR-010, FR-016): with the gate on and the list
 * confirmed, a member's lookups in an independent round run with no card, each recorded as
 * decided by the room before it ran, and shown with the room's reason. The gate is false
 * until the owner's recorded review passes, so the test turns it on through the module,
 * never the environment.
 */
const flag = vi.hoisted(() => ({ on: true }));
vi.mock("@/lib/server/mcp/policy", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/server/mcp/policy")>();
  return {
    ...real,
    get ROOM_READ_PREAPPROVAL_REVIEWED() {
      return flag.on;
    },
  };
});
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.RATE_LIMIT_CHAT_PER_10_MIN = "500";

describe("read tools without a card in a room (SC-001)", () => {
  let ctx: Awaited<ReturnType<typeof setupLookupRoom>>;
  beforeAll(async () => {
    ctx = await setupLookupRoom(["Keeper", "Gardener"]);
    await ctx.confirm();
  });
  afterAll(() => ctx.fake.close());
  beforeEach(() => {
    flag.on = true;
  });

  it("four lookups run with no card, each decided by the room before it ran", async () => {
    const room = roomCtx(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
      lookupModel({ Keeper: 4 }),
    );
    const r = await room.start({
      text: "Look it up",
      addressed: [ctx.personas.Keeper],
    });
    if (!r.ok) throw new Error(r.error.message);
    const before = ctx.lookups();
    const cs = await chunksOfStream(
      await room.turn(r.data.roundId, ctx.personas.Keeper),
    );
    expect(cardsOf(cs)).toEqual([]);
    expect(automaticOf(cs)).toHaveLength(4);
    expect(ctx.lookups() - before).toBe(4);

    const rows = await ctx.roomRows(r.data.roundId);
    expect(rows).toHaveLength(4);
    for (const row of rows) {
      expect(row).toMatchObject({
        decidedBy: "room",
        roomRoundId: r.data.roundId,
        status: "completed",
        personaId: ctx.personas.Keeper,
        toolId: ctx.toolIds.Keeper,
      });
      expect(row.decidedAt!.getTime()).toBeLessThanOrEqual(
        row.startedAt!.getTime(),
      );
    }

    // Each call is shown with its exact arguments, result and the room's reason (FR-010).
    const conversation = await getRoomConversation(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
    );
    const reply = (
      await listMessages(ctx.db, ctx.ownerId, conversation!.id)
    ).find(
      (m) =>
        m.metadata?.roomRoundId === r.data.roundId && m.role === "assistant",
    )!;
    const parts = (
      reply.parts as {
        type: string;
        state?: string;
        input?: unknown;
        approval?: { reason?: string };
      }[]
    ).filter((p) => p.type === "dynamic-tool");
    expect(parts).toHaveLength(4);
    for (const [i, p] of parts.entries()) {
      expect(p.state).toBe("output-available");
      expect(p.input).toEqual({ title: `Note ${i}` });
      expect(p.approval?.reason).toBe(ROOM_PREAPPROVAL_REASON);
    }
  });

  it("logs one event per call, with ids and counts only (T032, FR-017)", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      const room = roomCtx(
        ctx.db,
        ctx.ownerId,
        ctx.roomId,
        lookupModel({ Keeper: 2 }, (_, i) => ({ title: `Secret plan ${i}` })),
      );
      const r = await room.start({
        text: "Look it up",
        addressed: [ctx.personas.Keeper],
      });
      if (!r.ok) throw new Error(r.error.message);
      await chunksOfStream(
        await room.turn(r.data.roundId, ctx.personas.Keeper),
      );
      const lines = info.mock.calls
        .map((c) => String(c[0]))
        .filter((l) => l.startsWith("[rooms.preapproval]"));
      expect(lines).toHaveLength(2);
      expect(lines[0]).toContain(`roundId=${r.data.roundId}`);
      expect(lines[0]).toContain("inRound=1");
      expect(lines[1]).toContain("inRound=2");
      // Neither the arguments nor the fake server's results appear.
      for (const l of lines) {
        expect(l).not.toMatch(/Secret plan|title|Note|room-test/);
      }
    } finally {
      info.mockRestore();
    }
  });

  it("with the gate off, the same call waits for a card and nothing runs", async () => {
    flag.on = false;
    const room = roomCtx(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
      lookupModel({ Keeper: 1 }),
    );
    const r = await room.start({
      text: "Look it up",
      addressed: [ctx.personas.Keeper],
    });
    if (!r.ok) throw new Error(r.error.message);
    const before = ctx.lookups();
    const cs = await chunksOfStream(
      await room.turn(r.data.roundId, ctx.personas.Keeper),
    );
    expect(cardsOf(cs)).toHaveLength(1);
    expect(ctx.lookups()).toBe(before);
    expect(await ctx.roomRows(r.data.roundId)).toEqual([]);
  });
});

/**
 * The owner's #93 review: the repo refuses a list for a room, persona or tool that isn't the
 * caller's, or a persona that isn't a member, and stores nothing; it never quietly does
 * nothing.
 */
describe("replaceRoomPreapproval checks ownership", () => {
  it("refuses another owner's room, a non-member, or a tool that isn't the member's", async () => {
    const a = await setupLookupRoom(["Ada", "Bea"]);
    try {
      // Each member's eligible lookup; a write tool would be refused for that reason alone.
      const rows = (await listRoomToolRows(a.db, a.ownerId, a.roomId)).filter(
        eligibleForRoom,
      );
      const entry = {
        personaId: rows[0].personaId,
        toolId: rows[0].toolId,
        fingerprint: rows[0].fingerprint!,
        serverUrl: rows[0].serverUrl,
      };
      const other = await seedUser();
      await expect(
        replaceRoomPreapproval(a.db, other, a.roomId, [entry]),
      ).rejects.toThrow();
      const b = await setupRoom(["Cy", "Di"], { db: a.db, ownerId: a.ownerId });
      // Ada isn't in b's room.
      await expect(
        replaceRoomPreapproval(a.db, a.ownerId, b.roomId, [entry]),
      ).rejects.toThrow();
      // Bea's tool isn't Ada's.
      await expect(
        replaceRoomPreapproval(a.db, a.ownerId, a.roomId, [
          {
            ...entry,
            toolId: rows.find((r) => r.personaId !== entry.personaId)!.toolId,
          },
        ]),
      ).rejects.toThrow();
      expect(
        (await getRoomPreapproval(a.db, a.ownerId, a.roomId)).entries,
      ).toEqual([]);
      expect(
        (await getRoomPreapproval(a.db, a.ownerId, b.roomId)).entries,
      ).toEqual([]);
      expect((await getRoomPreapproval(a.db, other, a.roomId)).enabled).toBe(
        false,
      );
      // A tool that changed since it was read is refused (#104 review).
      await expect(
        replaceRoomPreapproval(a.db, a.ownerId, a.roomId, [
          { ...entry, fingerprint: "an-older-definition" },
        ]),
      ).rejects.toThrow(/changed/);
      // The owner's own list for their own room is stored.
      await replaceRoomPreapproval(a.db, a.ownerId, a.roomId, [entry]);
      expect(
        (await getRoomPreapproval(a.db, a.ownerId, a.roomId)).entries,
      ).toHaveLength(1);
    } finally {
      await a.fake.close();
    }
  });
});
