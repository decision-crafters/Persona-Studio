import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { roomReadPreapprovalTools, tools } from "@/lib/server/db/schema";
import { getRoomPreapproval } from "@/lib/server/repos/room-preapprovals";
import {
  confirmRoomReadPreapproval,
  getRoomReadPreapproval,
  getRoundReadPreapprovals,
  removeRoomReadPreapprovalEntry,
  setRoomReadPreapproval,
} from "@/lib/server/rooms/preapproval";
import { startRound, stopRound } from "@/lib/server/rooms/rounds";
import { setRoomsEnabled } from "@/lib/server/settings-service";
import { chunksOfStream, roomCtx } from "./rooms-helpers";
import {
  automaticOf,
  cardsOf,
  lookupModel,
  setupLookupRoom,
} from "./rooms-preapproval-helpers";

/**
 * 022 T027 (US3; FR-001, FR-002, FR-011–FR-014, FR-023; contracts/room-preapproval.md; the
 * owner's #104 review): the room's switch, list and off switch. Turning it on needs the
 * owner's confirmation of the list as the server has it now; a tool that changed since the
 * owner saw it is refused. Turning it off and removing an entry always work, even with the
 * gate off, and take effect for the next call.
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

describe("a room's tool permissions (US3)", () => {
  let ctx: Awaited<ReturnType<typeof setupLookupRoom>>;
  const started: string[] = [];
  beforeAll(async () => {
    ctx = await setupLookupRoom(["Ada", "Bea"]);
  });
  afterAll(() => ctx.fake.close());
  beforeEach(() => {
    flag.on = true;
  });
  afterEach(async () => {
    for (const roundId of started.splice(0))
      await stopRound(ctx.db, ctx.ownerId, { roomId: ctx.roomId, roundId });
    await setRoomReadPreapproval(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      on: false,
    });
  });

  const view = async () => {
    const r = await getRoomReadPreapproval(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
    });
    if (!r.ok) throw new Error(r.error.message);
    return r.data;
  };
  const confirmAll = async () => {
    const v = await view();
    return confirmRoomReadPreapproval(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      entries: v.entries.map((e) => ({
        personaId: e.personaId,
        toolId: e.toolId,
      })),
      listVersion: v.listVersion,
      confirm: true,
    });
  };

  it("lists each member's read tools that need approval, and every tool's setting here", async () => {
    const v = await view();
    expect(v.available).toBe(true);
    expect(v.on).toBe(false);
    expect(v.entries.map((e) => [e.personaName, e.toolName, e.state])).toEqual([
      ["Ada", "lookup_note", "new"],
      ["Bea", "lookup_note", "new"],
    ]);
    // create_note is a write tool, Off by default: shown, never on the list.
    const create = v.permissions.filter((p) => p.toolName === "create_note");
    expect(create).toHaveLength(2);
    for (const p of create) expect(p.inThisRoom).toBe("off");
    expect(
      v.permissions
        .filter((p) => p.toolName === "lookup_note")
        .map((p) => p.inThisRoom),
    ).toEqual(["card", "card"]);
    expect(v.limits).toEqual({
      perRound: 8,
      perReply: 4,
      argChars: 200,
      perRoundChars: 1600,
    });
    // The view never carries fingerprints or secrets.
    expect(JSON.stringify(v)).not.toMatch(/fingerprint|room-test/);
  });

  it("refuses without confirm: true, with an empty list, or with a tool not on the list, and stores nothing", async () => {
    const v = await view();
    const entries = v.entries.map((e) => ({
      personaId: e.personaId,
      toolId: e.toolId,
    }));
    const base = {
      roomId: ctx.roomId,
      listVersion: v.listVersion,
    };
    const refused = [
      await confirmRoomReadPreapproval(ctx.db, ctx.ownerId, {
        ...base,
        entries,
      }),
      await confirmRoomReadPreapproval(ctx.db, ctx.ownerId, {
        ...base,
        entries,
        confirm: false,
      }),
      await confirmRoomReadPreapproval(ctx.db, ctx.ownerId, {
        ...base,
        entries: [],
        confirm: true,
      }),
      await confirmRoomReadPreapproval(ctx.db, ctx.ownerId, {
        ...base,
        entries: [
          {
            personaId: ctx.personas.Ada,
            toolId: v.permissions.find(
              (p) =>
                p.personaId === ctx.personas.Ada &&
                p.toolName === "create_note",
            )!.toolId,
          },
        ],
        confirm: true,
      }),
      // Bea's tool under Ada's name.
      await confirmRoomReadPreapproval(ctx.db, ctx.ownerId, {
        ...base,
        entries: [{ personaId: ctx.personas.Ada, toolId: ctx.toolIds.Bea }],
        confirm: true,
      }),
    ];
    for (const r of refused) expect(r.ok).toBe(false);
    const stored = await getRoomPreapproval(ctx.db, ctx.ownerId, ctx.roomId);
    expect(stored).toMatchObject({ enabled: false, entries: [] });
  });

  it("confirming stores the list as the server has it and turns it on; the tools run without a card", async () => {
    const r = await confirmAll();
    expect(r.ok).toBe(true);
    const v = await view();
    expect(v.on).toBe(true);
    expect(v.confirmedAt).not.toBeNull();
    expect(v.needsReview).toBe(false);
    expect(v.entries.every((e) => e.state === "covered")).toBe(true);
    expect(
      v.permissions
        .filter((p) => p.toolName === "lookup_note")
        .map((p) => p.inThisRoom),
    ).toEqual(["no-card", "no-card"]);
    const [kept] = await ctx.db
      .select()
      .from(roomReadPreapprovalTools)
      .where(eq(roomReadPreapprovalTools.toolId, ctx.toolIds.Ada));
    const [tool] = await ctx.db
      .select()
      .from(tools)
      .where(eq(tools.id, ctx.toolIds.Ada));
    expect(kept.fingerprint).toBe(tool.fingerprint);
  });

  it("refuses a confirmation when a tool changed since the owner saw the list (#104 review)", async () => {
    const v = await view();
    const where = and(eq(tools.id, ctx.toolIds.Ada));
    const [before] = await ctx.db.select().from(tools).where(where);
    await ctx.db
      .update(tools)
      .set({ fingerprint: "changed-since" })
      .where(where);
    try {
      const r = await confirmRoomReadPreapproval(ctx.db, ctx.ownerId, {
        roomId: ctx.roomId,
        entries: v.entries.map((e) => ({
          personaId: e.personaId,
          toolId: e.toolId,
        })),
        listVersion: v.listVersion,
        confirm: true,
      });
      expect(r).toMatchObject({ ok: false, error: { code: "conflict" } });
      expect(
        (await getRoomPreapproval(ctx.db, ctx.ownerId, ctx.roomId)).enabled,
      ).toBe(false);
    } finally {
      await ctx.db
        .update(tools)
        .set({ fingerprint: before.fingerprint })
        .where(where);
    }
  });

  it("turning it off mid-round: the next call gets a card, and nothing is recalled", async () => {
    expect((await confirmAll()).ok).toBe(true);
    const room = roomCtx(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
      lookupModel({ Ada: 1, Bea: 1 }),
    );
    const r = await room.start({
      text: "Look it up",
      addressed: [ctx.personas.Ada, ctx.personas.Bea],
    });
    if (!r.ok) throw new Error(r.error.message);
    started.push(r.data.roundId);
    const ada = await chunksOfStream(
      await room.turn(r.data.roundId, ctx.personas.Ada),
    );
    expect(automaticOf(ada)).toHaveLength(1);
    // With the gate off too: turning off is never refused.
    flag.on = false;
    expect(
      (
        await setRoomReadPreapproval(ctx.db, ctx.ownerId, {
          roomId: ctx.roomId,
          on: false,
        })
      ).ok,
    ).toBe(true);
    flag.on = true;
    const bea = await chunksOfStream(
      await room.turn(r.data.roundId, ctx.personas.Bea),
    );
    expect(cardsOf(bea)).toHaveLength(1);
    expect(automaticOf(bea)).toEqual([]);
    // Ada's call stays recorded and listed for the round (FR-011).
    const listed = await getRoundReadPreapprovals(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      roundId: r.data.roundId,
    });
    if (!listed.ok) throw new Error(listed.error.message);
    expect(listed.data).toMatchObject({ count: 1, perRound: 8 });
    expect(listed.data.calls).toEqual([
      expect.objectContaining({
        personaName: "Ada",
        toolName: "lookup_note",
        serverName: "Fake notes",
        args: { title: "Note 0" },
      }),
    ]);
  });

  it("removing one entry: that member's next call gets a card, the other's still runs", async () => {
    expect((await confirmAll()).ok).toBe(true);
    flag.on = false;
    const removed = await removeRoomReadPreapprovalEntry(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      personaId: ctx.personas.Ada,
      toolId: ctx.toolIds.Ada,
    });
    flag.on = true;
    expect(removed.ok).toBe(true);
    const room = roomCtx(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
      lookupModel({ Ada: 1, Bea: 1 }),
    );
    const r = await room.start({
      text: "Look it up",
      addressed: [ctx.personas.Ada, ctx.personas.Bea],
    });
    if (!r.ok) throw new Error(r.error.message);
    started.push(r.data.roundId);
    const ada = await chunksOfStream(
      await room.turn(r.data.roundId, ctx.personas.Ada),
    );
    const bea = await chunksOfStream(
      await room.turn(r.data.roundId, ctx.personas.Bea),
    );
    expect(cardsOf(ada)).toHaveLength(1);
    expect(automaticOf(bea)).toHaveLength(1);
    // Removing it makes the room "Needs review" until it is confirmed again.
    expect((await view()).needsReview).toBe(true);
  });

  it("with the gate off: the view says it isn't available, and turning it on is refused", async () => {
    flag.on = false;
    const v = await view();
    expect(v.available).toBe(false);
    expect(v.entries).toEqual([]);
    expect(v.permissions).toEqual([]);
    const r = await confirmRoomReadPreapproval(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      entries: [{ personaId: ctx.personas.Ada, toolId: ctx.toolIds.Ada }],
      listVersion: "x",
      confirm: true,
    });
    expect(r).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(
      (await getRoomPreapproval(ctx.db, ctx.ownerId, ctx.roomId)).enabled,
    ).toBe(false);
  });

  it("with Rooms off, every action answers not found", async () => {
    await setRoomsEnabled(ctx.db, ctx.ownerId, { enabled: false });
    try {
      const input = { roomId: ctx.roomId };
      const results = [
        await getRoomReadPreapproval(ctx.db, ctx.ownerId, input),
        await confirmRoomReadPreapproval(ctx.db, ctx.ownerId, {
          ...input,
          entries: [{ personaId: ctx.personas.Ada, toolId: ctx.toolIds.Ada }],
          listVersion: "x",
          confirm: true,
        }),
        await setRoomReadPreapproval(ctx.db, ctx.ownerId, {
          ...input,
          on: false,
        }),
        await removeRoomReadPreapprovalEntry(ctx.db, ctx.ownerId, {
          ...input,
          personaId: ctx.personas.Ada,
          toolId: ctx.toolIds.Ada,
        }),
        await getRoundReadPreapprovals(ctx.db, ctx.ownerId, {
          ...input,
          roundId: "r",
        }),
      ];
      for (const r of results)
        expect(r).toMatchObject({ ok: false, error: { code: "not_found" } });
    } finally {
      await setRoomsEnabled(ctx.db, ctx.ownerId, { enabled: true });
    }
  });

  it("another owner's room: not found, and nothing changes", async () => {
    const other = await setupLookupRoom(["Cy", "Di"]);
    try {
      const mine = await getRoomReadPreapproval(other.db, ctx.ownerId, {
        roomId: other.roomId,
      });
      expect(mine).toMatchObject({ ok: false, error: { code: "not_found" } });
      const off = await setRoomReadPreapproval(other.db, ctx.ownerId, {
        roomId: other.roomId,
        on: false,
      });
      expect(off).toMatchObject({ ok: false, error: { code: "not_found" } });

      // The owner's #105 review: confirm, remove and the round list too. The other owner's
      // room is on, with a round, so a change would show.
      const theirs = await getRoomReadPreapproval(other.db, other.ownerId, {
        roomId: other.roomId,
      });
      if (!theirs.ok) throw new Error(theirs.error.message);
      const entries = theirs.data.entries.map((e) => ({
        personaId: e.personaId,
        toolId: e.toolId,
      }));
      const on = await confirmRoomReadPreapproval(other.db, other.ownerId, {
        roomId: other.roomId,
        entries,
        listVersion: theirs.data.listVersion,
        confirm: true,
      });
      expect(on.ok).toBe(true);
      const before = await getRoomPreapproval(
        other.db,
        other.ownerId,
        other.roomId,
      );
      const round = await startRound(other.db, other.ownerId, {
        roomId: other.roomId,
        kind: "message",
        message: { id: `u-${randomBytes(4).toString("hex")}`, text: "Hi" },
      });
      if (!round.ok) throw new Error(round.error.message);
      try {
        const confirm = await confirmRoomReadPreapproval(
          other.db,
          ctx.ownerId,
          {
            roomId: other.roomId,
            entries,
            listVersion: theirs.data.listVersion,
            confirm: true,
          },
        );
        expect(confirm).toMatchObject({
          ok: false,
          error: { code: "not_found" },
        });
        const remove = await removeRoomReadPreapprovalEntry(
          other.db,
          ctx.ownerId,
          { roomId: other.roomId, ...entries[0] },
        );
        expect(remove).toMatchObject({
          ok: false,
          error: { code: "not_found" },
        });
        const list = await getRoundReadPreapprovals(other.db, ctx.ownerId, {
          roomId: other.roomId,
          roundId: round.data.roundId,
        });
        expect(list).toMatchObject({
          ok: false,
          error: { code: "not_found" },
        });
        // And my room can't be given their tools.
        const mine = await view();
        const borrowed = await confirmRoomReadPreapproval(ctx.db, ctx.ownerId, {
          roomId: ctx.roomId,
          entries,
          listVersion: mine.listVersion,
          confirm: true,
        });
        expect(borrowed.ok).toBe(false);
        expect(
          await getRoomPreapproval(ctx.db, ctx.ownerId, ctx.roomId),
        ).toMatchObject({ enabled: false });
        expect(
          await getRoomPreapproval(other.db, other.ownerId, other.roomId),
        ).toEqual(before);
      } finally {
        await stopRound(other.db, other.ownerId, {
          roomId: other.roomId,
          roundId: round.data.roundId,
        });
      }
    } finally {
      await other.fake.close();
    }
  });
});
