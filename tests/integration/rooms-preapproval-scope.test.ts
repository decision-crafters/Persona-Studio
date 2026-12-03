import { randomBytes } from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { eq } from "drizzle-orm";
import { loadChatTools } from "@/lib/server/chat/tools";
import { tools, toolSources } from "@/lib/server/db/schema";
import { runRoomTurn } from "@/lib/server/rooms/turn";
import { createConversation } from "@/lib/server/repos/conversations";
import { setFacilitator, setRoundStyle } from "@/lib/server/rooms/service";
import { stopRound } from "@/lib/server/rooms/rounds";
import { chunksOfStream, roomCtx } from "./rooms-helpers";
import {
  automaticOf,
  cardsOf,
  lookupModel,
  setupLookupRoom,
} from "./rooms-preapproval-helpers";

/**
 * 022 T017 (SC-002; FR-003, FR-015, research R3): the same confirmed tool waits for a card
 * everywhere outside a covered turn: Discuss, an in-turn round, a facilitator's closing,
 * members' replies after a facilitator's opening, a chat, another room; another member's
 * tool, or one not on the list, waits too. With no list nothing differs. A room run's turn,
 * scheduled or not, is never covered; a persona's scheduled run has no room context, like a
 * chat. A drifted tool or a disabled server on the list isn't offered at all.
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

describe("where a room's pre-approval applies (SC-002)", () => {
  let ctx: Awaited<ReturnType<typeof setupLookupRoom>>;
  beforeAll(async () => {
    ctx = await setupLookupRoom(["Keeper", "Gardener", "Host"]);
    // Keeper's and Host's lookups are on the list; Gardener's isn't.
    await ctx.confirm(["Keeper", "Host"]);
  });
  afterAll(() => ctx.fake.close());
  // A round left waiting on a card would hold the room for the next test.
  const started: string[] = [];
  afterEach(async () => {
    for (const roundId of started.splice(0))
      await stopRound(ctx.db, ctx.ownerId, { roomId: ctx.roomId, roundId });
  });

  const model = () => lookupModel({ Keeper: 1, Gardener: 1, Host: 1 });

  it("an independent round: Keeper's runs, Gardener's (not on the list) waits", async () => {
    const room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, model());
    const r = await room.start({
      text: "Look it up",
      addressed: [ctx.personas.Keeper, ctx.personas.Gardener],
    });
    if (!r.ok) throw new Error(r.error.message);
    started.push(r.data.roundId);
    const keeper = await chunksOfStream(
      await room.turn(r.data.roundId, ctx.personas.Keeper),
    );
    const gardener = await chunksOfStream(
      await room.turn(r.data.roundId, ctx.personas.Gardener),
    );
    expect(automaticOf(keeper)).toHaveLength(1);
    expect(cardsOf(keeper)).toEqual([]);
    expect(cardsOf(gardener)).toHaveLength(1);
    expect(automaticOf(gardener)).toEqual([]);
  });

  it("an in-turn round and Discuss: a card", async () => {
    await setRoundStyle(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      style: "in_turn",
    });
    try {
      const room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, model());
      const r = await room.start({
        text: "Look it up",
        addressed: [ctx.personas.Keeper],
      });
      if (!r.ok) throw new Error(r.error.message);
      started.push(r.data.roundId);
      const cs = await chunksOfStream(
        await room.turn(r.data.roundId, ctx.personas.Keeper),
      );
      expect(cardsOf(cs)).toHaveLength(1);
      expect(automaticOf(cs)).toEqual([]);
    } finally {
      for (const roundId of started.splice(0))
        await stopRound(ctx.db, ctx.ownerId, { roomId: ctx.roomId, roundId });
      await setRoundStyle(ctx.db, ctx.ownerId, {
        roomId: ctx.roomId,
        style: "independent",
      });
    }
    const room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, model());
    const d = await room.start({ kind: "discuss" });
    if (!d.ok) throw new Error(d.error.message);
    started.push(d.data.roundId);
    const cs = await chunksOfStream(
      await room.turn(d.data.roundId, ctx.personas.Keeper),
    );
    expect(cardsOf(cs)).toHaveLength(1);
    expect(automaticOf(cs)).toEqual([]);
  });

  it("with a facilitator: its opening is covered; members' replies and its closing are not", async () => {
    const set = await setFacilitator(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      personaId: ctx.personas.Host,
    });
    if (!set.ok) throw new Error(set.error.message);
    try {
      const room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, model());
      const r = await room.start({ text: "Look it up" });
      if (!r.ok) throw new Error(r.error.message);
      started.push(r.data.roundId);
      const open = await chunksOfStream(
        await room.turn(r.data.roundId, ctx.personas.Host, "open"),
      );
      expect(automaticOf(open)).toHaveLength(1);
      expect(cardsOf(open)).toEqual([]);
      const reply = await chunksOfStream(
        await room.turn(r.data.roundId, ctx.personas.Keeper, "reply"),
      );
      expect(cardsOf(reply)).toHaveLength(1);
      expect(automaticOf(reply)).toEqual([]);
      // Gardener answers without a lookup, so the round reaches its closing.
      const quiet = roomCtx(
        ctx.db,
        ctx.ownerId,
        ctx.roomId,
        lookupModel({ Host: 1 }),
      );
      await chunksOfStream(
        await quiet.turn(r.data.roundId, ctx.personas.Gardener, "reply"),
      );
      await chunksOfStream(
        await quiet.turn(r.data.roundId, ctx.personas.Keeper, "reply", [
          { approvalId: cardsOf(reply)[0].approvalId, approved: false },
        ]),
      );
      const close = await chunksOfStream(
        await quiet.turn(r.data.roundId, ctx.personas.Host, "close"),
      );
      expect(cardsOf(close)).toHaveLength(1);
      expect(automaticOf(close)).toEqual([]);
    } finally {
      await setFacilitator(ctx.db, ctx.ownerId, {
        roomId: ctx.roomId,
        personaId: null,
      });
    }
  });

  it("a room run's turn is never covered: a card (#104 review)", async () => {
    // The 003 engine calls runRoomTurn with runTurn; a scheduled room run is one too.
    // `coveredTurn` also refuses any round that belongs to a run (unit tests).
    const room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, model());
    const r = await room.start({
      text: "Look it up",
      addressed: [ctx.personas.Keeper],
    });
    if (!r.ok) throw new Error(r.error.message);
    started.push(r.data.roundId);
    const cs = await chunksOfStream(
      await runRoomTurn(
        {
          db: ctx.db,
          ownerId: ctx.ownerId,
          model: model(),
          embed: async () => null,
        },
        {
          roomId: ctx.roomId,
          roundId: r.data.roundId,
          personaId: ctx.personas.Keeper,
          turn: "reply",
        },
        { signal: new AbortController().signal, runTurn: true },
      ),
    );
    expect(cardsOf(cs)).toHaveLength(1);
    expect(automaticOf(cs)).toEqual([]);
    expect(await ctx.roomRows(r.data.roundId)).toEqual([]);
  });

  for (const [what, change, undo] of [
    [
      "a drifted tool",
      () =>
        ctx.db
          .update(tools)
          .set({ drifted: true })
          .where(eq(tools.id, ctx.toolIds.Keeper)),
      () =>
        ctx.db
          .update(tools)
          .set({ drifted: false })
          .where(eq(tools.id, ctx.toolIds.Keeper)),
    ],
    [
      "a disabled server",
      async () => {
        const [t] = await ctx.db
          .select({ s: tools.toolSourceId })
          .from(tools)
          .where(eq(tools.id, ctx.toolIds.Keeper));
        await ctx.db
          .update(toolSources)
          .set({ enabled: false })
          .where(eq(toolSources.id, t.s));
      },
      async () => {
        const [t] = await ctx.db
          .select({ s: tools.toolSourceId })
          .from(tools)
          .where(eq(tools.id, ctx.toolIds.Keeper));
        await ctx.db
          .update(toolSources)
          .set({ enabled: true })
          .where(eq(toolSources.id, t.s));
      },
    ],
  ] as const)
    it(`${what} on the list, in a covered turn: not offered, nothing runs (#104 review)`, async () => {
      await change();
      try {
        const room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, model());
        const r = await room.start({
          text: "Look it up",
          addressed: [ctx.personas.Keeper],
        });
        if (!r.ok) throw new Error(r.error.message);
        started.push(r.data.roundId);
        const before = ctx.lookups();
        const cs = await chunksOfStream(
          await room.turn(r.data.roundId, ctx.personas.Keeper),
        );
        expect(automaticOf(cs)).toEqual([]);
        expect(ctx.lookups()).toBe(before);
        expect(await ctx.roomRows(r.data.roundId)).toEqual([]);
      } finally {
        await undo();
      }
    });

  it("another room with the same members and no list: a card", async () => {
    const other = await setupLookupRoom(["Keeper", "Gardener"]);
    try {
      const room = roomCtx(
        other.db,
        other.ownerId,
        other.roomId,
        lookupModel({ Keeper: 1 }),
      );
      const r = await room.start({
        text: "Look it up",
        addressed: [other.personas.Keeper],
      });
      if (!r.ok) throw new Error(r.error.message);
      started.push(r.data.roundId);
      const cs = await chunksOfStream(
        await room.turn(r.data.roundId, other.personas.Keeper),
      );
      expect(cardsOf(cs)).toHaveLength(1);
      expect(await other.roomRows(r.data.roundId)).toEqual([]);
    } finally {
      await other.fake.close();
    }
  });

  it("a chat with the same persona: a card (no room context)", async () => {
    const conversation = await createConversation(
      ctx.db,
      ctx.ownerId,
      ctx.personas.Keeper,
    );
    const chat = await loadChatTools(ctx.db, ctx.ownerId, {
      personaId: ctx.personas.Keeper,
      personaName: "Keeper",
      conversationId: conversation.id,
      messageId: "m-chat",
    });
    try {
      const name = [...chat.entries.keys()].find((n) =>
        n.endsWith("__lookup_note"),
      )!;
      expect(
        await chat.toolApproval({
          toolCall: {
            toolName: name,
            toolCallId: "c1",
            input: { title: "Lamp" },
          },
        }),
      ).toEqual({ type: "user-approval" });
    } finally {
      await chat.close();
    }
  });
});
