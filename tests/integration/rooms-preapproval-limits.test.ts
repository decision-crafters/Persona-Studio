import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { roomReadPreapprovalTools } from "@/lib/server/db/schema";
import {
  getRoomPreapproval,
  listRoomToolRows,
  reserveRoomCall,
  turnOffRoomPreapproval,
} from "@/lib/server/repos/room-preapprovals";
import { getRoomConversation } from "@/lib/server/repos/rooms";
import { roomPreapprovalList } from "@/lib/server/rooms/preapproval-rules";
import { stopRound } from "@/lib/server/rooms/rounds";
import { chunksOfStream, roomCtx } from "./rooms-helpers";
import {
  automaticOf,
  cardsOf,
  lookupModel,
  setupLookupRoom,
} from "./rooms-preapproval-helpers";

/**
 * 022 T021 (US2; FR-004, FR-006, FR-007, FR-009; research R2, R6; the owner's A1 answer and
 * #93 review): limits and changes put the card back by themselves. The 9th call in a round
 * and the 5th in a reply get a card; a reply resumed after a card keeps its count and, while
 * its round runs, makes the rest of its 4; once the round has ended, a card. Long arguments,
 * a changed tool or server, a failed call, the owner's tool limit and a retried call each
 * behave as stated.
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

describe("a room's caps and edges (US2)", () => {
  let ctx: Awaited<ReturnType<typeof setupLookupRoom>>;
  const started: string[] = [];
  beforeAll(async () => {
    ctx = await setupLookupRoom(["Ada", "Bea", "Cy"]);
    await ctx.confirm();
  });
  afterAll(() => ctx.fake.close());
  afterEach(async () => {
    for (const roundId of started.splice(0))
      await stopRound(ctx.db, ctx.ownerId, { roomId: ctx.roomId, roundId });
  });

  const start = async (
    model: ReturnType<typeof lookupModel>,
    who: string[],
  ) => {
    const room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, model);
    const r = await room.start({
      text: "Look it up",
      addressed: who.map((n) => ctx.personas[n]),
    });
    if (!r.ok) throw new Error(r.error.message);
    started.push(r.data.roundId);
    return { room, roundId: r.data.roundId };
  };

  it("the 9th call in a round gets a card", async () => {
    const { room, roundId } = await start(
      lookupModel({ Ada: 4, Bea: 4, Cy: 1 }),
      ["Ada", "Bea", "Cy"],
    );
    for (const n of ["Ada", "Bea"]) {
      const cs = await chunksOfStream(
        await room.turn(roundId, ctx.personas[n]),
      );
      expect(automaticOf(cs)).toHaveLength(4);
      expect(cardsOf(cs)).toEqual([]);
    }
    const cy = await chunksOfStream(await room.turn(roundId, ctx.personas.Cy));
    expect(cardsOf(cy)).toHaveLength(1);
    expect(automaticOf(cy)).toEqual([]);
    expect(await ctx.roomRows(roundId)).toHaveLength(8);
  });

  it("the 5th call in a reply gets a card", async () => {
    const { room, roundId } = await start(lookupModel({ Ada: 5 }), ["Ada"]);
    const cs = await chunksOfStream(await room.turn(roundId, ctx.personas.Ada));
    expect(automaticOf(cs)).toHaveLength(4);
    expect(cardsOf(cs)).toHaveLength(1);
    expect(await ctx.roomRows(roundId)).toHaveLength(4);
  });

  it("a reply resumed after a card keeps its count and, while its round runs, makes the rest of its 4", async () => {
    // Call 2 is too long, so it gets a card; the reply resumes once the owner approves it.
    const model = lookupModel({ Ada: 6 }, (_, i) => ({
      title: i === 2 ? "x".repeat(250) : `Note ${i}`,
    }));
    const { room, roundId } = await start(model, ["Ada"]);
    const first = await chunksOfStream(
      await room.turn(roundId, ctx.personas.Ada),
    );
    expect(automaticOf(first)).toHaveLength(2);
    const [card] = cardsOf(first);
    expect(card).toBeTruthy();

    const resumed = await chunksOfStream(
      await room.turn(roundId, ctx.personas.Ada, "reply", [
        { approvalId: card.approvalId, approved: true },
      ]),
    );
    // Calls 3 and 4 run without a card (2 + 2 = 4); call 5 is past the reply's 4.
    expect(automaticOf(resumed)).toHaveLength(2);
    expect(cardsOf(resumed)).toHaveLength(1);
    const rows = await ctx.roomRows(roundId);
    expect(rows).toHaveLength(4);
    expect(new Set(rows.map((r) => r.messageId)).size).toBe(1);
  });

  it("once the round has ended, a call gets a card", async () => {
    const { roundId } = await start(lookupModel({ Ada: 1 }), ["Ada"]);
    const conversation = await getRoomConversation(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
    );
    const call = (toolCallId: string) =>
      reserveRoomCall(ctx.db, ctx.ownerId, {
        roomId: ctx.roomId,
        roundId,
        conversationId: conversation!.id,
        messageId: "m-ended",
        personaId: ctx.personas.Ada,
        toolId: ctx.toolIds.Ada,
        toolCallId,
        args: { title: "Lamp" },
      });
    expect(await call("before-stop")).toBe(true);
    await stopRound(ctx.db, ctx.ownerId, { roomId: ctx.roomId, roundId });
    expect(await call("after-stop")).toBe(false);
  });

  it("with the switch turned off mid-round, the next call gets a card; turned on again, it runs", async () => {
    const { roundId } = await start(lookupModel({ Ada: 1 }), ["Ada"]);
    const conversation = await getRoomConversation(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
    );
    const call = (toolCallId: string) =>
      reserveRoomCall(ctx.db, ctx.ownerId, {
        roomId: ctx.roomId,
        roundId,
        conversationId: conversation!.id,
        messageId: "m-off",
        personaId: ctx.personas.Ada,
        toolId: ctx.toolIds.Ada,
        toolCallId,
        args: { title: "Lamp" },
      });
    expect(await call("while-on")).toBe(true);
    await turnOffRoomPreapproval(ctx.db, ctx.ownerId, ctx.roomId);
    try {
      expect(await call("while-off")).toBe(false);
    } finally {
      await ctx.confirm();
    }
    expect(await call("on-again")).toBe(true);
  });

  it("a retried request or a second tab: the same call is reserved once and counted once", async () => {
    const { roundId } = await start(lookupModel({ Ada: 1 }), ["Ada"]);
    const conversation = await getRoomConversation(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
    );
    const input = {
      roomId: ctx.roomId,
      roundId,
      conversationId: conversation!.id,
      messageId: "m-retry",
      personaId: ctx.personas.Ada,
      toolId: ctx.toolIds.Ada,
      toolCallId: "same-call",
      args: { title: "Lamp" },
    };
    const both = await Promise.all([
      reserveRoomCall(ctx.db, ctx.ownerId, input),
      reserveRoomCall(ctx.db, ctx.ownerId, input),
    ]);
    expect(both).toEqual([true, true]);
    expect(await ctx.roomRows(roundId)).toHaveLength(1);
    // Different arguments under the same call id are not this call.
    expect(
      await reserveRoomCall(ctx.db, ctx.ownerId, {
        ...input,
        args: { title: "Other" },
      }),
    ).toBe(false);
  });

  it("arguments over 200 characters get a card, not trimmed", async () => {
    const { room, roundId } = await start(
      lookupModel({ Ada: 1 }, () => ({ title: "y".repeat(201) })),
      ["Ada"],
    );
    const before = ctx.lookups();
    const cs = await chunksOfStream(await room.turn(roundId, ctx.personas.Ada));
    expect(cardsOf(cs)).toHaveLength(1);
    expect(ctx.lookups()).toBe(before);
    expect(await ctx.roomRows(roundId)).toEqual([]);
  });

  it("a failed call counts", async () => {
    const { room, roundId } = await start(
      lookupModel({ Ada: 1 }, () => ({ title: "Broken note" })),
      ["Ada"],
    );
    await chunksOfStream(await room.turn(roundId, ctx.personas.Ada));
    const rows = await ctx.roomRows(roundId);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("failed");
  });

  it("a changed tool or server: a card, and the room says Needs review", async () => {
    const entry = and(
      eq(roomReadPreapprovalTools.ownerId, ctx.ownerId),
      eq(roomReadPreapprovalTools.roomId, ctx.roomId),
      eq(roomReadPreapprovalTools.personaId, ctx.personas.Ada),
    );
    for (const change of [
      { fingerprint: "an-older-definition" },
      { serverUrl: "https://moved.example.test/mcp" },
    ]) {
      const [kept] = await ctx.db
        .select()
        .from(roomReadPreapprovalTools)
        .where(entry);
      await ctx.db.update(roomReadPreapprovalTools).set(change).where(entry);
      try {
        const { room, roundId } = await start(lookupModel({ Ada: 1 }), ["Ada"]);
        const cs = await chunksOfStream(
          await room.turn(roundId, ctx.personas.Ada),
        );
        expect(cardsOf(cs)).toHaveLength(1);
        expect(await ctx.roomRows(roundId)).toEqual([]);
        const stored = await getRoomPreapproval(
          ctx.db,
          ctx.ownerId,
          ctx.roomId,
        );
        expect(
          roomPreapprovalList(
            await listRoomToolRows(ctx.db, ctx.ownerId, ctx.roomId),
            stored.entries,
            stored.confirmedAt,
          ).needsReview,
        ).toBe(true);
      } finally {
        await ctx.db
          .update(roomReadPreapprovalTools)
          .set({ fingerprint: kept.fingerprint, serverUrl: kept.serverUrl })
          .where(entry);
        for (const roundId of started.splice(0))
          await stopRound(ctx.db, ctx.ownerId, { roomId: ctx.roomId, roundId });
      }
    }
  });
});

describe("the owner's tool limit (009 U4)", () => {
  const saved = process.env.RATE_LIMIT_TOOL_EXECUTIONS_PER_HOUR;
  afterEach(() => {
    if (saved === undefined)
      delete process.env.RATE_LIMIT_TOOL_EXECUTIONS_PER_HOUR;
    else process.env.RATE_LIMIT_TOOL_EXECUTIONS_PER_HOUR = saved;
  });

  it("past it, a reserved call fails as today and isn't retried", async () => {
    const ctx = await setupLookupRoom(["Ada", "Bea"]);
    try {
      await ctx.confirm();
      process.env.RATE_LIMIT_TOOL_EXECUTIONS_PER_HOUR = "1";
      const room = roomCtx(
        ctx.db,
        ctx.ownerId,
        ctx.roomId,
        lookupModel({ Ada: 2 }),
      );
      const r = await room.start({
        text: "Look it up",
        addressed: [ctx.personas.Ada],
      });
      if (!r.ok) throw new Error(r.error.message);
      const before = ctx.lookups();
      await chunksOfStream(await room.turn(r.data.roundId, ctx.personas.Ada));
      expect(ctx.lookups() - before).toBe(1);
      const rows = await ctx.roomRows(r.data.roundId);
      expect(rows.map((x) => x.status).sort()).toEqual(["completed", "failed"]);
      expect(rows.find((x) => x.status === "failed")?.error).toMatch(
        /tool calls/,
      );
      await stopRound(ctx.db, ctx.ownerId, {
        roomId: ctx.roomId,
        roundId: r.data.roundId,
      });
    } finally {
      await ctx.fake.close();
    }
  });
});
