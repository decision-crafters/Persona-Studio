import "server-only";
import { and, eq, sql } from "drizzle-orm";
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
    return;
  }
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
