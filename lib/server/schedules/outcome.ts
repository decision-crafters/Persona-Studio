import "server-only";
import { and, eq, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "../db/client";
import { personaSchedules } from "../db/schema";

/**
 * The failure streak (012 FR-016, threat-model SR4): a completed run resets it; a failed
 * or expired run adds one, and the third in a row pauses the schedule, with the reason.
 * Skipped and cancelled runs leave it alone. One conditional update, so concurrent
 * outcomes can't lose a count.
 */
export const PAUSE_AFTER_FAILURES = 3;

export async function recordRunOutcome(
  db: Db,
  ownerId: string,
  scheduleId: string | null,
  outcome: "completed" | "failed" | "expired" | "cancelled" | "skipped",
  now: Date = new Date(),
): Promise<void> {
  if (!scheduleId || outcome === "cancelled" || outcome === "skipped") return;
  const own = and(
    eq(personaSchedules.ownerId, ownerId),
    eq(personaSchedules.id, scheduleId),
  );
  if (outcome === "completed") {
    await db
      .update(personaSchedules)
      .set({ consecutiveFailures: 0 })
      .where(own);
  } else await addFailure(db, own);
  await stopFinishedGoal(db, own, now);
}

/**
 * Goal mode (012 FR-042, threat-model SR14): after a run ends, a goal schedule that has used
 * its maximum runs, or whose end date has passed, is disabled with that reason. One
 * conditional update; a goal already met keeps "met".
 */
export async function stopFinishedGoal(
  db: Db,
  own: SQL | undefined,
  now: Date,
): Promise<void> {
  const used = sql`${personaSchedules.runsCount} >= ${personaSchedules.maxRuns}`;
  await db
    .update(personaSchedules)
    .set({
      enabled: false,
      nextRunAt: null,
      goalOutcome: sql`case when ${used} then 'max_runs'::schedule_goal_outcome else 'ended'::schedule_goal_outcome end`,
      updatedAt: now,
    })
    .where(
      and(
        own,
        eq(personaSchedules.mode, "goal"),
        isNull(personaSchedules.goalOutcome),
        or(used, lte(personaSchedules.endsAt, now)),
      ),
    );
}

async function addFailure(db: Db, own: SQL | undefined) {
  const failures = sql`${personaSchedules.consecutiveFailures} + 1`;
  await db
    .update(personaSchedules)
    .set({
      consecutiveFailures: failures,
      enabled: sql`case when ${failures} >= ${PAUSE_AFTER_FAILURES} then false else ${personaSchedules.enabled} end`,
      pausedReason: sql`case when ${failures} >= ${PAUSE_AFTER_FAILURES} then 'failures'::schedule_paused_reason else ${personaSchedules.pausedReason} end`,
      updatedAt: new Date(),
    })
    .where(own);
}
