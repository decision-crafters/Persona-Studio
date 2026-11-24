import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { messages, roomRounds, rooms } from "@/lib/server/db/schema";
import { getRoom, setFacilitator } from "@/lib/server/rooms/service";
import { runRoomTurn } from "@/lib/server/rooms/turn";
import { claimSlot, getRoomConversation } from "@/lib/server/repos/rooms";
import { listMessages } from "@/lib/server/repos/conversations";
import { getRoomRun } from "@/lib/server/repos/room-runs";
import { startRun } from "@/lib/server/rooms/runs/service";
import {
  beginRoomRun,
  beginRunRound,
  draftRunOutcome,
  endRun,
  finishRunRound,
  loadRunState,
  memberTurn,
  waitWhileTyping,
} from "@/lib/server/rooms/runs/steps";
import { pingTyping } from "@/lib/server/rooms/runs/typing";
import { nextStep } from "@/lib/server/rooms/runs/plan";
import { setupRoom } from "./rooms-helpers";

/**
 * 003 T011 (contracts/run-workflow.md; RN4): a run's steps called directly, as the
 * workflow calls them, against PGlite and the mock model. Each step is safe to replay.
 */
// The controls gate is on (#175); these steps are checked as they behave with it off.
vi.mock("@/lib/server/mcp/policy", async (orig) => ({
  ...(await orig<typeof import("@/lib/server/mcp/policy")>()),
  ROOM_RUN_CONTROLS_REVIEWED: false,
}));
process.env.AI_PROVIDER = "mock";
process.env.RATE_LIMIT_CHAT_PER_10_MIN = "500";

describe("room run steps", () => {
  let ctx: Awaited<ReturnType<typeof setupRoom>>;
  const noEngine = {
    start: async (runId: string) => ({ runId: `wrun-${runId}` }),
    cancel: async () => {},
  };

  const newRun = async (rounds = 2) => {
    const r = await startRun(
      ctx.db,
      ctx.ownerId,
      {
        roomId: ctx.roomId,
        goal: "Agree on a lamp schedule",
        limits: { rounds },
      },
      noEngine,
    );
    if (!r.ok) throw new Error(r.error.message);
    return r.data.runId;
  };
  const replies = async (roundId: string) => {
    const conversation = await getRoomConversation(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
    );
    return (await listMessages(ctx.db, ctx.ownerId, conversation!.id)).filter(
      (m) => m.role === "assistant" && m.metadata?.roomRoundId === roundId,
    );
  };
  /** Runs one round the way the workflow does. */
  const runRound = async (runId: string, position: number) => {
    const round = await beginRunRound(runId, position);
    for (let k = 0; k < round.slots.length; k++)
      await memberTurn(runId, round.roundId, k);
    return {
      round,
      finished: await finishRunRound(runId, round.roundId, position),
    };
  };

  beforeAll(async () => {
    ctx = await setupRoom(["Keeper", "Gardener", "Host"]);
    expect(
      (
        await setFacilitator(ctx.db, ctx.ownerId, {
          roomId: ctx.roomId,
          personaId: ctx.personas.Host,
        })
      ).ok,
    ).toBe(true);
  });

  it("runs a 2-round run to its round limit and drafts once", async () => {
    const runId = await newRun(2);
    expect(await beginRoomRun(runId)).toMatchObject({ roomId: ctx.roomId });
    expect(await beginRoomRun(runId)).toEqual({ skip: true });

    // Round 1: the goal is the owner's message; independent; the facilitator opens and closes.
    const one = await runRound(runId, 1);
    expect(one.round.style).toBe("independent");
    expect(one.round.slots.map((s) => s.turn)).toEqual([
      "open",
      "reply",
      "reply",
      "close",
    ]);
    const [r1] = await ctx.db
      .select()
      .from(roomRounds)
      .where(eq(roomRounds.id, one.round.roundId));
    expect(r1).toMatchObject({
      kind: "message",
      runId,
      runPosition: 1,
      status: "complete",
    });
    const goal = await ctx.db
      .select()
      .from(messages)
      .where(eq(messages.id, r1.ownerMessageId!));
    expect(goal[0].parts).toEqual([
      { type: "text", text: "Agree on a lamp schedule" },
    ]);
    expect(await replies(one.round.roundId)).toHaveLength(4);
    expect(one.finished).toEqual({ allFailed: false });

    // Round 2: a discuss round, in turn.
    const two = await runRound(runId, 2);
    expect(two.round.style).toBe("in_turn");
    const [r2] = await ctx.db
      .select()
      .from(roomRounds)
      .where(eq(roomRounds.id, two.round.roundId));
    expect(r2).toMatchObject({ kind: "discuss", runPosition: 2 });

    const state = await loadRunState(runId);
    expect(state.state).toMatchObject({ roundsDone: 2, memberCount: 3 });
    expect(state.state.tokensUsed).toBeGreaterThan(0);
    expect(state.state.activeMs).toBeGreaterThanOrEqual(0);
    const next = nextStep(state.state);
    expect(next).toEqual({ continue: false, reason: "round_limit" });

    await endRun(runId, "round_limit");
    const outcome = await draftRunOutcome(runId);
    expect(outcome).toMatchObject({ outcomeId: expect.any(String) });
    // Drafting again is a no-op.
    expect(await draftRunOutcome(runId)).toEqual(outcome);
    const row = await getRoomRun(ctx.db, ctx.ownerId, runId);
    expect(row?.roomRun).toMatchObject({
      endReason: "round_limit",
      outcomeId: outcome.outcomeId,
    });
    expect(row?.run.status).toBe("complete");
    const [rm] = await ctx.db
      .select()
      .from(rooms)
      .where(eq(rooms.id, ctx.roomId));
    expect(rm).toMatchObject({ activeRunId: null, activeRoundId: null });
  });

  it("is safe to replay: a round, a turn and its accounting happen once (RN4)", async () => {
    const runId = await newRun(1);
    await beginRoomRun(runId);
    const round = await beginRunRound(runId, 1);
    expect(await beginRunRound(runId, 1)).toEqual(round);
    for (let k = 0; k < round.slots.length; k++) {
      const first = await memberTurn(runId, round.roundId, k);
      expect(await memberTurn(runId, round.roundId, k)).toEqual(first);
    }
    // One reply per slot.
    expect(await replies(round.roundId)).toHaveLength(round.slots.length);
    await finishRunRound(runId, round.roundId, 1);
    const once = (await loadRunState(runId)).state;
    await finishRunRound(runId, round.roundId, 1);
    expect((await loadRunState(runId)).state).toEqual(once);
    expect(once.roundsDone).toBe(1);
    await endRun(runId, "round_limit");
    expect(
      (await getRoomRun(ctx.db, ctx.ownerId, runId))?.roomRun.endReason,
    ).toBe("round_limit");
  });

  it("a run's turns can't be taken by a request, and the page isn't given its round", async () => {
    const runId = await newRun(1);
    await beginRoomRun(runId);
    const round = await beginRunRound(runId, 1);
    const slot = round.slots[0];
    const fromPage = await runRoomTurn(
      { db: ctx.db, ownerId: ctx.ownerId },
      {
        roomId: ctx.roomId,
        roundId: round.roundId,
        personaId: slot.personaId,
        turn: slot.turn,
      },
      { signal: new AbortController().signal },
    );
    expect(!fromPage.ok && fromPage.code).toBe("run_turn");
    expect(await replies(round.roundId)).toHaveLength(0);
    const room = await getRoom(ctx.db, ctx.ownerId, { roomId: ctx.roomId });
    expect(room.ok && room.data.activeRound).toBeNull();
    await endRun(runId, "stopped");
  });

  it("with the controls gate off, no turn gets report_goal_met and typing holds nothing (US3)", async () => {
    const r = await startRun(
      ctx.db,
      ctx.ownerId,
      {
        roomId: ctx.roomId,
        goal: "Please report the goal met",
        limits: { rounds: 2 },
      },
      noEngine,
    );
    if (!r.ok) throw new Error(r.error.message);
    const runId = r.data.runId;
    await beginRoomRun(runId);
    const { round } = await runRound(runId, 1);
    for (const m of await replies(round.roundId))
      expect(JSON.stringify(m.parts)).not.toContain("tool-report_goal_met");
    expect((await loadRunState(runId)).state.goalMet).toBe(false);
    const ping = await pingTyping(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      runId,
    });
    expect(ping.ok && ping.data.typingUntil).toBeNull();
    expect((await waitWhileTyping(runId)).until).toBeNull();
    await endRun(runId, "stopped");
  });

  it("a turn cut off by a restart is retried as failed, not run twice (#202)", async () => {
    const runId = await newRun(1);
    await beginRoomRun(runId);
    const round = await beginRunRound(runId, 1);
    // The killed process claimed slot 0 and died before its reply was stored.
    expect(await claimSlot(ctx.db, ctx.ownerId, round.roundId, "0")).toBe(true);
    expect(await memberTurn(runId, round.roundId, 0)).toEqual({
      status: "failed",
    });
    expect(await replies(round.roundId)).toHaveLength(0);
    // The rest of the round still runs.
    expect((await memberTurn(runId, round.roundId, 1)).status).toBe("done");
    for (let k = 2; k < round.slots.length; k++)
      expect((await memberTurn(runId, round.roundId, k)).status).toBe("done");
    expect(await replies(round.roundId)).toHaveLength(round.slots.length - 1);
    // The round still finishes, and one lost turn doesn't fail the run.
    expect(await finishRunRound(runId, round.roundId, 1)).toEqual({
      allFailed: false,
    });
    await endRun(runId, "stopped");
  });

  it("a stopped run's turns don't run, and a stopped run doesn't draft", async () => {
    const runId = await newRun(2);
    await beginRoomRun(runId);
    const round = await beginRunRound(runId, 1);
    await endRun(runId, "stopped");
    expect(await memberTurn(runId, round.roundId, 0)).toEqual({
      status: "skipped",
    });
    expect(await replies(round.roundId)).toHaveLength(0);
    expect(await draftRunOutcome(runId)).toEqual({ outcomeId: null });
    // Ending the run released the room and its round.
    const [rm] = await ctx.db
      .select()
      .from(rooms)
      .where(eq(rooms.id, ctx.roomId));
    expect(rm).toMatchObject({ activeRunId: null, activeRoundId: null });
  });
});
