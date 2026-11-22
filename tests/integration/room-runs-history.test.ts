import { beforeAll, describe, expect, it } from "vitest";
import {
  listRunRounds,
  listRuns,
  startRun,
  stopRun,
} from "@/lib/server/rooms/runs/service";
import {
  beginRoomRun,
  beginRunRound,
  draftRunOutcome,
  endRun,
  finishRunRound,
  memberTurn,
} from "@/lib/server/rooms/runs/steps";
import { setupRoom } from "./rooms-helpers";
import { seedUser } from "./helpers";

/**
 * 003 T031 (US5, FR-018): a room's run history. Two runs that end differently are both
 * listed, newest first, with their goal, how they started, when, their rounds, how they
 * ended and the draft each led to; each run's rounds can be found in the room's history.
 */
process.env.AI_PROVIDER = "mock";
process.env.RATE_LIMIT_CHAT_PER_10_MIN = "500";

const noEngine = {
  start: async (runId: string) => ({ runId: `wrun-${runId}` }),
  cancel: async () => {},
};

describe("room run history", () => {
  let ctx: Awaited<ReturnType<typeof setupRoom>>;
  let finished: string;
  let stopped: string;
  let finishedRounds: string[];

  const runRound = async (runId: string, position: number) => {
    const round = await beginRunRound(runId, position);
    for (let k = 0; k < round.slots.length; k++)
      await memberTurn(runId, round.roundId, k);
    await finishRunRound(runId, round.roundId, position);
    return round.roundId;
  };

  beforeAll(async () => {
    ctx = await setupRoom(["Keeper", "Gardener"]);
    const a = await startRun(
      ctx.db,
      ctx.ownerId,
      {
        roomId: ctx.roomId,
        goal: "Agree on a lamp schedule",
        limits: { rounds: 2 },
      },
      noEngine,
    );
    if (!a.ok) throw new Error(a.error.message);
    finished = a.data.runId;
    await beginRoomRun(finished);
    finishedRounds = [await runRound(finished, 1), await runRound(finished, 2)];
    await endRun(finished, "round_limit");
    await draftRunOutcome(finished);

    const b = await startRun(
      ctx.db,
      ctx.ownerId,
      { roomId: ctx.roomId, goal: "Plan the winter hours" },
      noEngine,
    );
    if (!b.ok) throw new Error(b.error.message);
    stopped = b.data.runId;
    await beginRoomRun(stopped);
    await runRound(stopped, 1);
    await stopRun(ctx.db, ctx.ownerId, { runId: stopped }, noEngine);
  });

  it("lists both runs, newest first, with their goal, start, rounds, end and draft", async () => {
    const r = await listRuns(ctx.db, ctx.ownerId, { roomId: ctx.roomId });
    if (!r.ok) throw new Error(r.error.message);
    expect(r.data.runs.map((x) => x.id)).toEqual([stopped, finished]);
    expect(r.data.runs[0]).toMatchObject({
      goal: "Plan the winter hours",
      startKind: "manual",
      status: "ended",
      endReason: "stopped",
      roundsDone: 1,
      outcomeId: null,
    });
    expect(r.data.runs[1]).toMatchObject({
      goal: "Agree on a lamp schedule",
      startKind: "manual",
      status: "ended",
      endReason: "round_limit",
      roundsDone: 2,
      outcomeId: expect.any(String),
    });
    for (const run of r.data.runs) {
      expect(run.startedAt).toEqual(expect.any(String));
      expect(run.endedAt).toEqual(expect.any(String));
    }
  });

  it("pages older runs with `before`", async () => {
    const r = await listRuns(ctx.db, ctx.ownerId, { roomId: ctx.roomId });
    if (!r.ok) throw new Error(r.error.message);
    const older = await listRuns(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      before: r.data.runs[0].createdAt,
    });
    expect(older.ok && older.data.runs.map((x) => x.id)).toEqual([finished]);
  });

  it("marks each run's rounds with their position, for the owner only", async () => {
    const marks = await listRunRounds(ctx.db, ctx.ownerId, ctx.roomId);
    expect(finishedRounds.map((id) => marks[id])).toEqual([
      { runId: finished, position: 1 },
      { runId: finished, position: 2 },
    ]);
    expect(Object.values(marks).filter((m) => m.runId === stopped)).toEqual([
      { runId: stopped, position: 1 },
    ]);
    expect(await listRunRounds(ctx.db, await seedUser(), ctx.roomId)).toEqual(
      {},
    );
  });
});
