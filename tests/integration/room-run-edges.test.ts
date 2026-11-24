import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  knowledgeSources,
  memoryItems,
  personaSchedules,
  personas,
  roomOutcomes,
  toolSources,
  tools,
} from "@/lib/server/db/schema";
import { setRoomsEnabled } from "@/lib/server/settings-service";
import { deletePersona } from "@/lib/server/persona-delete";
import { getRoomConversation } from "@/lib/server/repos/rooms";
import { listMessages } from "@/lib/server/repos/conversations";
import { getRoomRun } from "@/lib/server/repos/room-runs";
import { draftOutcome } from "@/lib/server/rooms/outcomes";
import { startRun, toRoomRunDTO } from "@/lib/server/rooms/runs/service";
import { nextStep } from "@/lib/server/rooms/runs/plan";
import {
  beginRoomRun,
  beginRunRound,
  draftRunOutcome,
  endRun,
  finishRunRound,
  loadRunState,
  memberTurn,
} from "@/lib/server/rooms/runs/steps";
import { setFacilitator } from "@/lib/server/rooms/service";
import { setupRoom } from "./rooms-helpers";

/**
 * 003 T033, T034 (edge cases; FR-013, FR-014, FR-020, FR-022; threat row RN8): what
 * happens to a run when a member's model fails, when every turn fails, when a member is
 * deleted or Rooms is turned off mid-run, when a draft is already waiting; and that a
 * whole run changes nothing outside the room (proposals stay proposals).
 */
process.env.AI_PROVIDER = "mock";
process.env.RATE_LIMIT_CHAT_PER_10_MIN = "500";

const noEngine = {
  start: async (runId: string) => ({ runId: `wrun-${runId}` }),
  cancel: async () => {},
};

type Ctx = Awaited<ReturnType<typeof setupRoom>>;

async function newRun(ctx: Ctx, goal = "Agree on a lamp schedule", rounds = 3) {
  const r = await startRun(
    ctx.db,
    ctx.ownerId,
    { roomId: ctx.roomId, goal, limits: { rounds } },
    noEngine,
  );
  if (!r.ok) throw new Error(r.error.message);
  await beginRoomRun(r.data.runId);
  return r.data.runId;
}
async function runRound(runId: string, position: number) {
  const round = await beginRunRound(runId, position);
  const turns: string[] = [];
  for (let k = 0; k < round.slots.length; k++)
    turns.push((await memberTurn(runId, round.roundId, k)).status);
  return {
    round,
    turns,
    finished: await finishRunRound(runId, round.roundId, position),
  };
}

describe("room run edge cases", () => {
  let ctx: Ctx;
  beforeEach(async () => {
    ctx = await setupRoom(["Keeper", "Gardener"]);
  });

  it("a member's failing model fails only its own turn; the run goes on", async () => {
    const mixed = await setupRoom(["Keeper", "Breaker MOCK_FAIL_TURN"]);
    const runId = await newRun(mixed);
    const { turns, finished } = await runRound(runId, 1);
    expect(turns.sort()).toEqual(["done", "failed"]);
    expect(finished.allFailed).toBe(false);
    expect(nextStep((await loadRunState(runId)).state)).toEqual({
      continue: true,
    });
    await endRun(runId, "stopped");
  });

  it("a round where every turn fails ends the run as failed, with no draft", async () => {
    const broken = await setupRoom([
      "One MOCK_FAIL_TURN",
      "Two MOCK_FAIL_TURN",
    ]);
    const runId = await newRun(broken);
    const { finished } = await runRound(runId, 1);
    expect(finished.allFailed).toBe(true);
    const step = nextStep((await loadRunState(runId)).state);
    expect(step).toEqual({ continue: false, reason: "failed" });
    if (!step.continue) await endRun(runId, step.reason);
    expect(await draftRunOutcome(runId)).toEqual({ outcomeId: null });
    expect(
      (await getRoomRun(broken.db, broken.ownerId, runId))?.run.status,
    ).toBe("failed");
  });

  it("a member deleted mid-run leaves too few members: the run ends", async () => {
    const runId = await newRun(ctx);
    await runRound(runId, 1);
    await deletePersona(ctx.db, ctx.ownerId, ctx.personas.Gardener);
    const step = nextStep((await loadRunState(runId)).state);
    expect(step).toEqual({ continue: false, reason: "too_few_members" });
    if (!step.continue) await endRun(runId, step.reason);
    expect(
      (await getRoomRun(ctx.db, ctx.ownerId, runId))?.roomRun.endReason,
    ).toBe("too_few_members");
  });

  it("turning Rooms off mid-run ends it before another turn (FR-022)", async () => {
    const runId = await newRun(ctx);
    await runRound(runId, 1);
    await setRoomsEnabled(ctx.db, ctx.ownerId, { enabled: false });
    const step = nextStep((await loadRunState(runId)).state);
    expect(step).toEqual({ continue: false, reason: "rooms_off" });
    if (!step.continue) await endRun(runId, step.reason);
    expect(await getRoomRun(ctx.db, ctx.ownerId, runId)).toMatchObject({
      run: { status: "stopped" },
      roomRun: { endReason: "rooms_off", outcomeId: null },
    });
  });

  it("a run's draft replaces a draft already waiting, as in 002", async () => {
    // An owner round first, so there is something to draft from.
    const runId0 = await newRun(ctx, "Agree on a lamp schedule", 1);
    await runRound(runId0, 1);
    await endRun(runId0, "stopped");
    const manual = await draftOutcome(
      { db: ctx.db, ownerId: ctx.ownerId },
      { roomId: ctx.roomId, drafterPersonaId: ctx.personas.Keeper },
    );
    if (!manual.ok) throw new Error(manual.error.message);
    const runId = await newRun(ctx, "Agree on a lamp schedule", 1);
    await runRound(runId, 1);
    await endRun(runId, "round_limit");
    const { outcomeId } = await draftRunOutcome(runId);
    const drafts = await ctx.db
      .select()
      .from(roomOutcomes)
      .where(
        and(
          eq(roomOutcomes.roomId, ctx.roomId),
          eq(roomOutcomes.status, "draft"),
        ),
      );
    expect(drafts.map((d) => d.id)).toEqual([outcomeId]);
    expect(outcomeId).not.toBe(manual.data.outcomeId);
  });

  it("a whole run changes nothing outside the room; proposals stay proposals (RN8, FR-020)", async () => {
    const snapshot = async () => {
      const own = ctx.ownerId;
      const [p, k, ts, t, s, m] = await Promise.all([
        ctx.db.select().from(personas).where(eq(personas.ownerId, own)),
        ctx.db
          .select()
          .from(knowledgeSources)
          .where(eq(knowledgeSources.ownerId, own)),
        ctx.db.select().from(toolSources).where(eq(toolSources.ownerId, own)),
        ctx.db.select().from(tools).where(eq(tools.ownerId, own)),
        ctx.db
          .select()
          .from(personaSchedules)
          .where(eq(personaSchedules.ownerId, own)),
        ctx.db
          .select()
          .from(memoryItems)
          .where(
            and(
              eq(memoryItems.ownerId, own),
              eq(memoryItems.status, "accepted"),
            ),
          ),
      ]);
      return JSON.stringify({ p, k, ts, t, s, m });
    };
    const before = await snapshot();
    const runId = await newRun(
      ctx,
      "Agree on a lamp schedule; I prefer mornings for lamp checks.",
      2,
    );
    await runRound(runId, 1);
    await runRound(runId, 2);
    await endRun(runId, "round_limit");
    await draftRunOutcome(runId);
    expect(await snapshot()).toBe(before);
    // Members proposed remembering the preference; those wait for the owner.
    const proposed = await ctx.db
      .select()
      .from(memoryItems)
      .where(
        and(
          eq(memoryItems.ownerId, ctx.ownerId),
          eq(memoryItems.status, "proposed"),
        ),
      );
    expect(proposed.length).toBeGreaterThan(0);
    const c = await getRoomConversation(ctx.db, ctx.ownerId, ctx.roomId);
    expect(
      JSON.stringify(await listMessages(ctx.db, ctx.ownerId, c!.id)),
    ).toContain("data-memory-proposal");
  });

  it("a run whose outcome draft fails says so, and the failure is logged (#204)", async () => {
    const failing = await setupRoom(["Breaker MOCK_FAIL_DRAFT", "Keeper"]);
    await setFacilitator(failing.db, failing.ownerId, {
      roomId: failing.roomId,
      personaId: failing.personas["Breaker MOCK_FAIL_DRAFT"],
    });
    const runId = await newRun(failing, "Agree on a lamp schedule", 1);
    await runRound(runId, 1);
    await endRun(runId, "round_limit");
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await draftRunOutcome(runId)).toEqual({ outcomeId: null });
      expect(logged).toHaveBeenCalledWith(
        expect.stringContaining("[room-outcome]"),
      );
    } finally {
      logged.mockRestore();
    }
    const row = await getRoomRun(failing.db, failing.ownerId, runId);
    expect(toRoomRunDTO(row!)).toMatchObject({
      endReason: "round_limit",
      outcomeId: null,
      outcomeDraftFailed: true,
    });
  });
});
