import "server-only";
import { endOverdueRound } from "../rooms/overdue";
import type { Db } from "../db/client";
import { logError } from "../log";
import { consumeRateLimit } from "../rate-limit";
import {
  activeRunFor,
  advanceNextRun,
  claimOccurrence,
  countRunsSince,
  finishRun,
  listDueSchedules,
  listExpiredLeasesAll,
  listPastDeadlineAll,
  listQueuedRuns,
  pauseSchedule,
  skipRun,
  type ScheduleRow,
  endGoal,
  goalExhausted,
  withScheduleRunLock,
} from "../repos/schedules";
import { resolveDue, startOfLocalDay } from "./cadence";
import { now as clockNow } from "./clock";
import { expireRun } from "./expire";
import { deliverRunEvent, retryDeliveries } from "./delivery";
import { recordRunOutcome } from "./outcome";
import { getRoomRow } from "../repos/rooms";
import { roomsEnabled } from "../rooms/service";

/**
 * One scheduler tick (012 contracts/tick.md; R4–R8; FR-012 to FR-017, FR-023).
 *
 * Every step is safe to repeat, so duplicate or overlapping ticks are harmless (SR2):
 * 1. crashed runs (lease passed) fail as "did not finish" (SR3);
 * 2. unanswered approvals past their deadline expire (SR9);
 * 3. each due schedule: missed times are recorded, the newest time in its grace window
 *    is claimed unless a run is still active, the daily cap is reached or the
 *    scheduled-run allowance is used up; then `next_run_at` moves on, only from the
 *    value this tick read (R4);
 * 4. up to `DISPATCH_PER_TICK` queued runs are started (a lost dispatch is retried here).
 * The failure streak and automatic pause are applied as runs end (`recordRunOutcome`).
 */
export const DISPATCH_PER_TICK = 3;

export type TickSummary = {
  ok: true;
  claimed: number;
  skipped: number;
  expired: number;
  failed: number;
  paused: number;
  dispatched: number;
  deliveriesRetried: number;
  /** 006: Drive checks run this tick. */
  driveChecks: number;
};

export async function runTick(
  db: Db,
  opts: {
    now?: () => Date;
    dispatch?: (runId: string) => Promise<void>;
  } = {},
): Promise<TickSummary> {
  const clock = opts.now ?? clockNow;
  const dispatch =
    opts.dispatch ?? (await import("../queue")).enqueueScheduledRun;
  const summary: TickSummary = {
    ok: true,
    claimed: 0,
    skipped: 0,
    expired: 0,
    failed: 0,
    paused: 0,
    dispatched: 0,
    deliveriesRetried: 0,
    driveChecks: 0,
  };
  const now = clock();

  // 1. Crashed or hung runs.
  for (const run of await listExpiredLeasesAll(db, now)) {
    const done = await finishRun(db, run.ownerId, run.id, now, {
      status: "failed",
      reason: "did_not_finish",
    });
    if (done) {
      summary.failed++;
      await recordRunOutcome(db, run.ownerId, run.scheduleId, "failed", now);
      await deliverRunEvent(db, run.id);
    }
  }

  // 2. Approvals nobody answered in time.
  for (const run of await listPastDeadlineAll(db, now))
    if (await expireRun(db, run, now)) summary.expired++;

  // 3. Due schedules.
  for (const schedule of await listDueSchedules(db, now)) {
    try {
      await claimDue(db, schedule, now, summary);
    } catch (e) {
      logError("schedules.tick", e, { scheduleId: schedule.id });
    }
  }

  // 4. Start queued runs.
  for (const run of await listQueuedRuns(db, DISPATCH_PER_TICK)) {
    try {
      await dispatch(run.id);
      summary.dispatched++;
    } catch (e) {
      logError("schedules.dispatch", e, { runId: run.id });
    }
  }

  // 5. Webhook deliveries that failed last time (FR-034: the next 3 ticks).
  try {
    summary.deliveriesRetried = await retryDeliveries(db, now);
  } catch (e) {
    logError("schedules.delivery", e);
  }

  // 6. 006: Drive checks that are due (at most two personas a tick, each with a lease).
  try {
    const { runDueDriveChecks } = await import("../drive/check");
    summary.driveChecks = await runDueDriveChecks(db, { now: () => now });
  } catch (e) {
    logError("drive.tick", e);
  }
  return summary;
}

async function claimDue(
  db: Db,
  s: ScheduleRow,
  now: Date,
  summary: TickSummary,
) {
  if (!s.nextRunAt) return;
  const ownerId = s.ownerId;
  // 003 US4: a room schedule whose room is gone, or that comes due while Rooms is off,
  // pauses with that reason and starts nothing (FR-016).
  let roomBusy = false;
  if (s.targetKind === "room") {
    if (!(await roomsEnabled(db, ownerId)))
      return pauseSchedule(db, ownerId, s.id, "rooms_off");
    if (s.roomId) await endOverdueRound(db, ownerId, s.roomId);
    const room = s.roomId ? await getRoomRow(db, ownerId, s.roomId) : null;
    if (!room) return pauseSchedule(db, ownerId, s.id, "target_missing");
    roomBusy = !!(room.activeRunId || room.activeRoundId);
  } else if (!s.personaId) return;
  // FR-042: a goal whose end date has passed stops here, with no catch-up run.
  if (s.mode === "goal" && s.endsAt && s.endsAt <= now) {
    await endGoal(db, ownerId, s.id);
    return;
  }
  // A goal that has used its maximum never starts another run (Grok review, defect 3).
  if (goalExhausted(s)) {
    await endGoal(db, ownerId, s.id, "max_runs");
    return;
  }
  const due = resolveDue(s.cadence, s.timeZone, s.nextRunAt, now, s.createdAt);
  const base = {
    scheduleId: s.id,
    scheduleName: s.name,
    personaId: s.personaId,
    roomId: s.roomId,
  };
  for (const missed of due.missed) {
    const row = await claimOccurrence(db, ownerId, {
      ...base,
      occurrence: missed.toISOString(),
      scheduledFor: missed,
      status: "skipped",
      reason: "missed",
    });
    if (row) summary.skipped++;
  }
  if (due.run) {
    const runAt = due.run;
    const occurrence = runAt.toISOString();
    // #43: checked and claimed under the run lock Run now takes too.
    const { row, reason } = await withScheduleRunLock(
      db,
      ownerId,
      s.id,
      async (tx) => {
        let reason: "previous_active" | "daily_limit" | "room_busy" | null =
          null;
        if (await activeRunFor(tx, ownerId, s.id)) reason = "previous_active";
        else if (roomBusy) reason = "room_busy";
        else if (
          s.maxRunsPerDay !== null &&
          (await countRunsSince(
            tx,
            ownerId,
            s.id,
            startOfLocalDay(runAt, s.timeZone),
          )) >= s.maxRunsPerDay
        )
          reason = "daily_limit";
        const row = await claimOccurrence(tx, ownerId, {
          ...base,
          occurrence,
          scheduledFor: runAt,
          ...(reason ? { status: "skipped" as const, reason } : {}),
        });
        return { row, reason };
      },
    );
    if (row && reason) summary.skipped++;
    if (row && !reason) {
      // Charged only once the time is ours, so a racing tick can't spend it twice.
      const allowed = await consumeRateLimit(db, ownerId, "scheduled_run", {
        now,
      });
      if (allowed.ok) summary.claimed++;
      else if (await skipRun(db, ownerId, row.id, "rate_limited", now))
        summary.skipped++;
    }
  }
  await advanceNextRun(db, ownerId, s.id, s.nextRunAt, due.next);
}
