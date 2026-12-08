import { randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  grantSessions,
  sessionReadGrants,
  toolCalls,
} from "@/lib/server/db/schema";
import {
  endGrantSession,
  listSessionGrants,
} from "@/lib/server/grants/service";
import { getRoomConversation, getRoundRow } from "@/lib/server/repos/rooms";
import {
  cardGrantOffer,
  currentSession,
  grantOnDecision,
} from "@/lib/server/repos/session-grants";
import { stopRound } from "@/lib/server/rooms/rounds";
import { setFacilitator, setRoundStyle } from "@/lib/server/rooms/service";
import { markAwaiting } from "@/lib/server/rooms/runs/approvals";
import { decideRunApproval } from "@/lib/server/rooms/runs/decide";
import { startRun } from "@/lib/server/rooms/runs/service";
import {
  beginRoomRun,
  beginRunRound,
  endRun,
  finishRunRound,
  memberTurn,
} from "@/lib/server/rooms/runs/steps";
import type { ApprovalPayload } from "@/lib/server/rooms/runs/workflow";
import { setToolPermission } from "@/lib/server/tool-service";
import { chunksOfStream, roomCtx, type Chunk } from "./rooms-helpers";
import {
  automaticOf,
  cardsOf,
  lookupModel,
  setupLookupRoom,
} from "./rooms-preapproval-helpers";

/**
 * 027 T023 and T028 (US2; FR-003, FR-004, FR-005; research R3, R4): in a room, a grant covers
 * one member's tool in the room's own session, in every round kind and the facilitator's
 * turns; another member still gets cards. A call 022 covers is decided by 022 alone, under
 * its caps, and leaves the grant's count alone. A run is its own session: a room grant
 * doesn't reach it, a grant made on a paused run's card covers the run's later calls, and
 * it ends with the run.
 */
const flag = vi.hoisted(() => ({ on: true }));
vi.mock("@/lib/server/mcp/policy", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/server/mcp/policy")>();
  return {
    ...real,
    get SESSION_READ_GRANT_REVIEWED() {
      return flag.on;
    },
  };
});
// The 022 coverage check, made to throw in one test (it must fail closed: to 022, never a grant).
const cover = vi.hoisted(() => ({ throws: false }));
vi.mock("@/lib/server/repos/room-preapprovals", async (importOriginal) => {
  const real =
    await importOriginal<
      typeof import("@/lib/server/repos/room-preapprovals")
    >();
  return {
    ...real,
    roomCoversTool: async (...a: Parameters<typeof real.roomCoversTool>) => {
      if (cover.throws) throw new Error("coverage check failed");
      return real.roomCoversTool(...a);
    },
  };
});
// A run's turns pick their model on the server; the run test gives them the lookup script.
const runModel = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("@/lib/server/ai/providers", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/lib/server/ai/providers")>();
  return {
    ...real,
    getChatModel: async (id: string) =>
      (runModel.current as Awaited<ReturnType<typeof real.getChatModel>>) ??
      real.getChatModel(id),
  };
});
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.AI_PROVIDER = "mock";
process.env.RATE_LIMIT_CHAT_PER_10_MIN = "500";

type Ctx = Awaited<ReturnType<typeof setupLookupRoom>>;
type Card = Chunk & {
  approvalId: string;
  toolCallId: string;
  approvalDescriptor?: Record<string, unknown>;
};
type Auto = Chunk & { approvalDescriptor?: Record<string, unknown> };

const grantsOf = (ctx: Ctx, name: string) =>
  ctx.db
    .select()
    .from(sessionReadGrants)
    .where(
      and(
        eq(sessionReadGrants.ownerId, ctx.ownerId),
        eq(sessionReadGrants.personaId, ctx.personas[name]),
      ),
    );

const rowsOfRound = (ctx: Ctx, roundId: string) =>
  ctx.db
    .select()
    .from(toolCalls)
    .where(
      and(
        eq(toolCalls.ownerId, ctx.ownerId),
        eq(toolCalls.roomRoundId, roundId),
      ),
    );

describe("session grants in a room (US2)", () => {
  let ctx: Ctx;
  const started: string[] = [];
  beforeAll(async () => {
    ctx = await setupLookupRoom(["Ada", "Bea", "Cy"]);
  });
  afterAll(() => ctx.fake.close());
  afterEach(async () => {
    flag.on = true;
    cover.throws = false;
    for (const roundId of started.splice(0))
      await stopRound(ctx.db, ctx.ownerId, { roomId: ctx.roomId, roundId });
  });

  /** Starts a round and plays every speaker in order; returns each turn's chunks. */
  const play = async (
    model: ReturnType<typeof lookupModel>,
    start: { text?: string; kind?: "message" | "discuss"; who?: string[] },
    decide?: (name: string, cards: Card[]) => Promise<Chunk[] | null>,
  ) => {
    const room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, model);
    const r = await room.start({
      ...(start.kind === "discuss"
        ? { kind: "discuss" as const }
        : { text: start.text ?? "Look it up" }),
      ...(start.who
        ? { addressed: start.who.map((n) => ctx.personas[n]) }
        : {}),
    });
    if (!r.ok) throw new Error(r.error.message);
    started.push(r.data.roundId);
    const round = await getRoundRow(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
      r.data.roundId,
    );
    const name = (id: string) =>
      Object.keys(ctx.personas).find((n) => ctx.personas[n] === id)!;
    const turns: { name: string; turn: string; chunks: Chunk[] }[] = [];
    for (const s of round!.speakers) {
      let cs = await chunksOfStream(
        await room.turn(r.data.roundId, s.personaId, s.turn),
      );
      const cards = cardsOf(cs) as Card[];
      const more =
        cards.length && decide ? await decide(name(s.personaId), cards) : null;
      if (more) cs = [...cs, ...more];
      turns.push({ name: name(s.personaId), turn: s.turn, chunks: cs });
      // A card left waiting holds the later speakers of a sequential round.
      if (cards.length && !more) break;
    }
    return { roundId: r.data.roundId, room, turns };
  };

  it("a grant covers that member in an independent round; the other member gets a card", async () => {
    const room = roomCtx(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
      lookupModel({ Ada: 3, Bea: 1 }),
    );
    const r = await room.start({
      text: "Look it up",
      addressed: [ctx.personas.Ada, ctx.personas.Bea],
    });
    if (!r.ok) throw new Error(r.error.message);
    started.push(r.data.roundId);

    const first = await chunksOfStream(
      await room.turn(r.data.roundId, ctx.personas.Ada),
    );
    const [card] = cardsOf(first) as Card[];
    expect(card.approvalDescriptor).toMatchObject({
      kind: "read",
      grantOffer: { allowance: 25 },
    });
    const resumed = await chunksOfStream(
      await room.turn(r.data.roundId, ctx.personas.Ada, "reply", [
        { approvalId: card.approvalId, approved: true, grant: true },
      ]),
    );
    const auto = automaticOf(resumed) as Auto[];
    expect(auto).toHaveLength(2);
    for (const a of auto)
      expect(a.approvalDescriptor).toMatchObject({ decidedBy: "session" });
    expect(cardsOf(resumed)).toEqual([]);

    const bea = await chunksOfStream(
      await room.turn(r.data.roundId, ctx.personas.Bea),
    );
    expect(cardsOf(bea)).toHaveLength(1);
    expect(automaticOf(bea)).toEqual([]);

    const [ada] = await grantsOf(ctx, "Ada");
    expect(ada).toMatchObject({ grantsMade: 1, allowance: 25, callsUsed: 3 });
    expect(await grantsOf(ctx, "Bea")).toEqual([]);
    const conversation = await getRoomConversation(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
    );
    const [session] = await ctx.db
      .select()
      .from(grantSessions)
      .where(eq(grantSessions.id, ada.sessionId));
    expect(session).toMatchObject({
      conversationId: conversation!.id,
      roomRunId: null,
    });
    // T039: "Allowed in this session" for the room; no idle end while the round runs.
    expect(
      await listSessionGrants(ctx.db, ctx.ownerId, { roomId: ctx.roomId }),
    ).toEqual({
      ok: true,
      data: {
        sessions: [
          {
            id: session.id,
            kind: "own",
            endsAt: null,
            grants: [
              expect.objectContaining({
                personaName: "Ada",
                toolName: "lookup_note",
                callsUsed: 3,
                allowance: 25,
                stopped: false,
              }),
            ],
          },
        ],
      },
    });
    const rows = await rowsOfRound(ctx, r.data.roundId);
    expect(
      rows.filter((x) => x.decidedBy === "session").map((x) => x.status),
    ).toEqual(["completed", "completed"]);
  });

  it("the grant applies in Discuss and in-turn rounds", async () => {
    const discuss = await play(lookupModel({ Ada: 1 }), { kind: "discuss" });
    const ada = discuss.turns.find((t) => t.name === "Ada")!;
    expect(automaticOf(ada.chunks)).toHaveLength(1);
    expect(cardsOf(ada.chunks)).toEqual([]);
    await stopRound(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      roundId: discuss.roundId,
    });

    await setRoundStyle(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      style: "in_turn",
    });
    try {
      const inTurn = await play(lookupModel({ Ada: 1, Bea: 1 }), {
        who: ["Ada", "Bea"],
      });
      const [a, b] = ["Ada", "Bea"].map(
        (n) => inTurn.turns.find((t) => t.name === n)!.chunks,
      );
      expect(automaticOf(a)).toHaveLength(1);
      expect(cardsOf(b)).toHaveLength(1);
    } finally {
      await setRoundStyle(ctx.db, ctx.ownerId, {
        roomId: ctx.roomId,
        style: "independent",
      });
    }
    const [grant] = await grantsOf(ctx, "Ada");
    expect(grant.callsUsed).toBe(5);
  });

  it("a call 022 covers is decided by 022 under its caps; the grant's count doesn't move", async () => {
    await ctx.confirm();
    const [before] = await grantsOf(ctx, "Ada");
    const { roundId, turns } = await play(lookupModel({ Ada: 5 }), {
      who: ["Ada"],
    });
    const [ada] = turns;
    expect(automaticOf(ada.chunks)).toHaveLength(4);
    for (const a of automaticOf(ada.chunks) as Auto[])
      expect(a.approvalDescriptor?.decidedBy).not.toBe("session");
    // The 5th in a reply is past 022's cap: a card, even with a grant for the tool.
    expect(cardsOf(ada.chunks)).toHaveLength(1);
    expect(await ctx.roomRows(roundId)).toHaveLength(4);
    const [after] = await grantsOf(ctx, "Ada");
    expect(after.callsUsed).toBe(before.callsUsed);
  });

  it("a covered call past 022's round cap (the 9th) gets a card even with a grant", async () => {
    const [before] = await grantsOf(ctx, "Ada");
    const room = roomCtx(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
      lookupModel({ Bea: 4, Cy: 4, Ada: 1 }),
    );
    const r = await room.start({
      text: "Look it up",
      addressed: ["Bea", "Cy", "Ada"].map((n) => ctx.personas[n]),
    });
    if (!r.ok) throw new Error(r.error.message);
    started.push(r.data.roundId);
    for (const n of ["Bea", "Cy"]) {
      const cs = await chunksOfStream(
        await room.turn(r.data.roundId, ctx.personas[n]),
      );
      expect(automaticOf(cs)).toHaveLength(4);
    }
    const ada = await chunksOfStream(
      await room.turn(r.data.roundId, ctx.personas.Ada),
    );
    expect(cardsOf(ada)).toHaveLength(1);
    expect(automaticOf(ada)).toEqual([]);
    expect(await ctx.roomRows(r.data.roundId)).toHaveLength(8);
    const [after] = await grantsOf(ctx, "Ada");
    expect(after.callsUsed).toBe(before.callsUsed);
  });

  it("if the coverage check throws, the call goes to 022 (a card here), never to the grant", async () => {
    // Ada's tool off 022's list: the check would say "not covered" and the grant would run it.
    await ctx.confirm(["Bea", "Cy"]);
    try {
      const turn = async () => {
        const { turns } = await play(lookupModel({ Ada: 1 }), {
          who: ["Ada"],
        });
        await stopRound(ctx.db, ctx.ownerId, {
          roomId: ctx.roomId,
          roundId: started.pop()!,
        });
        return turns[0].chunks;
      };
      cover.throws = true;
      const failed = await turn();
      expect(cardsOf(failed)).toHaveLength(1);
      expect(automaticOf(failed)).toEqual([]);
      cover.throws = false;
      const granted = (await turn()) as Auto[];
      expect(automaticOf(granted)).toHaveLength(1);
      expect(
        (automaticOf(granted)[0] as Auto).approvalDescriptor,
      ).toMatchObject({ decidedBy: "session" });
    } finally {
      cover.throws = false;
      await ctx.confirm();
    }
  });

  it("the facilitator's closing turn, which 022 never covers, uses the facilitator's grant", async () => {
    await setFacilitator(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      personaId: ctx.personas.Ada,
    });
    try {
      const [before] = await grantsOf(ctx, "Ada");
      const { turns } = await play(lookupModel({ Ada: 1 }), {});
      const close = turns.find((t) => t.name === "Ada" && t.turn === "close")!;
      const auto = automaticOf(close.chunks) as Auto[];
      expect(auto).toHaveLength(1);
      expect(auto[0].approvalDescriptor).toMatchObject({
        decidedBy: "session",
      });
      const [after] = await grantsOf(ctx, "Ada");
      expect(after.callsUsed).toBe(before.callsUsed + 1);
    } finally {
      await setFacilitator(ctx.db, ctx.ownerId, {
        roomId: ctx.roomId,
        personaId: null,
      });
    }
  });

  it("with the gate off, a room's cards offer no grant and a grant is not made", async () => {
    flag.on = false;
    // Discuss: 022 never covers it, so only the grant could have approved the call.
    const { turns } = await play(
      lookupModel({ Bea: 1 }),
      { kind: "discuss" },
      async (_, cards) => {
        expect(cards[0].approvalDescriptor?.grantOffer).toBeUndefined();
        return null;
      },
    );
    const bea = turns.find((t) => t.name === "Bea")!;
    expect(cardsOf(bea.chunks)).toHaveLength(1);
    expect(await grantsOf(ctx, "Bea")).toEqual([]);
  });
  it("a round's end keeps the room's session; a session already idle isn't renewed by a new round", async () => {
    const conversation = await getRoomConversation(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
    );
    const own = () =>
      ctx.db
        .select()
        .from(grantSessions)
        .where(
          and(
            eq(grantSessions.ownerId, ctx.ownerId),
            eq(grantSessions.conversationId, conversation!.id),
            isNull(grantSessions.roomRunId),
          ),
        );
    const age = (minutes: number) =>
      ctx.db
        .update(grantSessions)
        .set({ lastActivityAt: new Date(Date.now() - minutes * 60_000) })
        .where(
          and(
            eq(grantSessions.conversationId, conversation!.id),
            isNull(grantSessions.endedAt),
          ),
        );
    expect((await own()).filter((x) => !x.endedAt)).toHaveLength(1);

    // A long round: by its end, the last activity is over 30 minutes old.
    const room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, lookupModel({}));
    const r = await room.start({ kind: "discuss" });
    if (!r.ok) throw new Error(r.error.message);
    await age(31);
    await stopRound(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      roundId: r.data.roundId,
    });
    const [kept] = (await own()).filter((x) => !x.endedAt);
    expect(kept).toBeTruthy();
    expect(Date.now() - kept.lastActivityAt.getTime()).toBeLessThan(60_000);

    // Idle for 31 minutes with no round: the next round ends it, never renews it.
    await age(31);
    const next = await room.start({ kind: "discuss" });
    if (!next.ok) throw new Error(next.error.message);
    started.push(next.data.roundId);
    expect((await own()).filter((x) => !x.endedAt)).toEqual([]);
    expect((await own()).find((x) => x.id === kept.id)?.endReason).toBe("idle");
  });
});

describe("session grants in a room run (US2)", () => {
  let ctx: Ctx;
  const noEngine = {
    start: async (runId: string) => ({ runId: `wrun-${runId}` }),
    cancel: async () => {},
  };
  beforeAll(async () => {
    ctx = await setupLookupRoom(["Kit", "Lu"]);
    // Lu holds no lookup, so the run's round turns on Kit's cards alone.
    await setToolPermission(ctx.db, ctx.ownerId, {
      toolId: ctx.toolIds.Lu,
      permission: "off",
    });
  });
  afterEach(() => {
    runModel.current = null;
  });
  afterAll(() => ctx.fake.close());

  it("a room grant doesn't reach a run; a grant on the run's card covers its later calls and ends with it", async () => {
    // A grant in the room's own session first.
    const room = roomCtx(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
      lookupModel({ Kit: 1 }),
    );
    const r = await room.start({
      text: "Look it up",
      addressed: [ctx.personas.Kit],
    });
    if (!r.ok) throw new Error(r.error.message);
    const [roomCard] = cardsOf(
      await chunksOfStream(await room.turn(r.data.roundId, ctx.personas.Kit)),
    );
    await chunksOfStream(
      await room.turn(r.data.roundId, ctx.personas.Kit, "reply", [
        { approvalId: roomCard.approvalId, approved: true, grant: true },
      ]),
    );
    expect(await grantsOf(ctx, "Kit")).toHaveLength(1);
    await stopRound(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      roundId: r.data.roundId,
    });

    // Kit facilitates the run: its opening turn asks first, its closing turn later.
    await setFacilitator(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      personaId: ctx.personas.Kit,
    });
    runModel.current = lookupModel({ Kit: 1 });
    const s = await startRun(
      ctx.db,
      ctx.ownerId,
      {
        roomId: ctx.roomId,
        goal: "Check the note about the lamp",
        limits: { rounds: 1 },
      },
      noEngine,
    );
    if (!s.ok) throw new Error(s.error.message);
    const runId = s.data.runId;
    await beginRoomRun(runId);
    const one = await beginRunRound(runId, 1);
    const slotOf = (turn: string) =>
      one.slots.findIndex(
        (x) => x.personaId === ctx.personas.Kit && x.turn === turn,
      );
    const open = slotOf("open");
    const close = slotOf("close");
    expect(open).toBeGreaterThanOrEqual(0);
    expect(close).toBeGreaterThan(open);
    const paused = await memberTurn(runId, one.roundId, open);
    // A new session: the room's grant doesn't cover the run's call.
    expect(paused.status).toBe("awaiting_approval");
    const pause = await markAwaiting(runId, one.roundId, open, 1);
    if ("ended" in pause) throw new Error("ended");

    let payload: ApprovalPayload | null = null;
    const decided = await decideRunApproval(
      ctx.db,
      ctx.ownerId,
      {
        runId,
        approvals: [
          { approvalId: paused.approvalIds![0], approved: true, grant: true },
        ],
      },
      {
        resume: async (_token, p) => {
          payload = p;
        },
      },
    );
    expect(decided.ok).toBe(true);
    expect(payload!.approvals).toEqual([
      { approvalId: paused.approvalIds![0], approved: true, grant: true },
    ]);
    expect(
      (await memberTurn(runId, one.roundId, open, payload!.approvals)).status,
    ).toBe("done");

    const conversation = await getRoomConversation(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
    );
    const runScope = { conversationId: conversation!.id, roomRunId: runId };
    const runSession = await currentSession(ctx.db, ctx.ownerId, runScope);
    expect(runSession).toBeTruthy();
    const runGrant = async () =>
      (await grantsOf(ctx, "Kit")).find((g) => g.sessionId === runSession!.id);
    expect(await runGrant()).toMatchObject({ allowance: 25, callsUsed: 1 });

    // The rest of the run's round: Kit's closing lookup runs under the run's grant.
    for (let i = open + 1; i < one.slots.length; i++)
      expect((await memberTurn(runId, one.roundId, i)).status).toBe("done");
    expect((await runGrant())?.callsUsed).toBe(2);
    const sessionRows = (await rowsOfRound(ctx, one.roundId)).filter(
      (x) => x.decidedBy === "session",
    );
    expect(sessionRows).toHaveLength(1);
    expect(sessionRows[0].status).toBe("completed");
    await finishRunRound(runId, one.roundId, 1);

    await endRun(runId, "round_limit");
    const [ended] = await ctx.db
      .select()
      .from(grantSessions)
      .where(eq(grantSessions.id, runSession!.id));
    expect(ended.endReason).toBe("run_ended");
    expect(await currentSession(ctx.db, ctx.ownerId, runScope)).toBeNull();

    // A grant decided after its run has ended starts no session for that run.
    const late = await startRun(
      ctx.db,
      ctx.ownerId,
      { roomId: ctx.roomId, goal: "Check the note", limits: { rounds: 1 } },
      noEngine,
    );
    if (!late.ok) throw new Error(late.error.message);
    await endRun(late.data.runId, "stopped");
    expect(
      await grantOnDecision(ctx.db, ctx.ownerId, {
        reviewed: true,
        conversationId: conversation!.id,
        roomRunId: late.data.runId,
        personaId: ctx.personas.Kit,
        toolId: ctx.toolIds.Kit,
        callRowId: "no-such-call",
        args: { title: "Note 0" },
        offered: 25,
      }),
    ).toBe(false);
    expect(
      await ctx.db
        .select()
        .from(grantSessions)
        .where(eq(grantSessions.roomRunId, late.data.runId)),
    ).toEqual([]);
  });

  it("End session on a room's own session and on a run's: the run's later cards offer nothing (owner, #137 and #138)", async () => {
    const conversation = await getRoomConversation(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
    );
    const s = await startRun(
      ctx.db,
      ctx.ownerId,
      { roomId: ctx.roomId, goal: "Check the note", limits: { rounds: 1 } },
      noEngine,
    );
    if (!s.ok) throw new Error(s.error.message);
    // Start clean: the earlier test leaves a grant in the room's own session.
    await endGrantSession(ctx.db, ctx.ownerId, { roomId: ctx.roomId });
    // A run's cards come once it has begun.
    await beginRoomRun(s.data.runId);
    const own = { conversationId: conversation!.id, roomRunId: null };
    const run = { conversationId: conversation!.id, roomRunId: s.data.runId };
    let n = 0;
    const offer = (scope: typeof own | typeof run) =>
      cardGrantOffer(ctx.db, ctx.ownerId, {
        ...scope,
        reviewed: true,
        personaId: ctx.personas.Kit,
        toolId: ctx.toolIds.Kit,
        args: { title: `End ${++n}` },
      });
    const grant = (scope: typeof own | typeof run) =>
      grantOnDecision(ctx.db, ctx.ownerId, {
        ...scope,
        reviewed: true,
        personaId: ctx.personas.Kit,
        toolId: ctx.toolIds.Kit,
        callRowId: "no-such-call",
        args: { title: `End ${++n}` },
        offered: 25,
      });
    try {
      // Grants in both sessions.
      for (const scope of [own, run]) {
        expect(await offer(scope)).toEqual({ grantOffer: { allowance: 25 } });
        expect(await grant(scope)).toBe(true);
      }
      expect(await currentSession(ctx.db, ctx.ownerId, own)).toBeTruthy();
      expect(await currentSession(ctx.db, ctx.ownerId, run)).toBeTruthy();

      // One End session ends both.
      expect(
        await endGrantSession(ctx.db, ctx.ownerId, { roomId: ctx.roomId }),
      ).toEqual({ ok: true, data: { ended: 2 } });
      expect(await currentSession(ctx.db, ctx.ownerId, own)).toBeNull();
      expect(await currentSession(ctx.db, ctx.ownerId, run)).toBeNull();

      // The run's later cards offer nothing, and a grant on one is refused.
      expect(await offer(run)).toEqual({ grantOffer: null });
      expect(await grant(run)).toBe(false);
      // The room's own session starts again on the next grant.
      expect(await offer(own)).toEqual({ grantOffer: { allowance: 25 } });
      expect(await grant(own)).toBe(true);
      expect(
        await endGrantSession(ctx.db, ctx.ownerId, { roomId: ctx.roomId }),
      ).toEqual({ ok: true, data: { ended: 1 } });
    } finally {
      await endRun(s.data.runId, "stopped");
    }
    // A run that has ended offers nothing either.
    expect(await offer(run)).toEqual({ grantOffer: null });
  });
});
