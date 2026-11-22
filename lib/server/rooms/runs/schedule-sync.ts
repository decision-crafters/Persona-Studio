import type { Db } from "../../db/client";
import * as repo from "../../repos/room-runs";
import {
  finishRun,
  getRunById,
  setRoomRunAwaiting,
  type RunReason,
} from "../../repos/schedules";
import { deliverRunEvent } from "../../schedules/delivery";
import { recordRunOutcome } from "../../schedules/outcome";
import type { RunEndReason } from "./plan";

/**
 * A scheduled room run's 012 row follows its room run (003 US4, T029; FR-017): waiting
 * for approval, back to running, and its end, which counts toward the schedule's failure
 * streak and sends the schedule's webhook as a persona run does. Each update is
 * conditional, so calling it twice (or after 012's own tick) changes nothing.
 */

/** A scheduled room run's lease: its time limit plus a margin for its last turn. */
export const roomRunLeaseUntil = (minutes: number, now = new Date()) =>
  new Date(now.getTime() + (minutes + 15) * 60_000);

const END_STATUS: Record<
  RunEndReason,
  {
    status: "completed" | "failed" | "expired" | "cancelled";
    reason?: RunReason;
  }
> = {
  goal_met: { status: "completed" },
  round_limit: { status: "completed" },
  time_limit: { status: "completed" },
  token_limit: { status: "completed" },
  stopped: { status: "cancelled", reason: "stopped" },
  expired: { status: "expired", reason: "deadline_passed" },
  failed: { status: "failed", reason: "model_error" },
  too_few_members: { status: "failed", reason: "too_few_members" },
  rooms_off: { status: "cancelled", reason: "rooms_off" },
};

async function scheduled(db: Db, ownerId: string, runId: string) {
  const row = await repo.getRoomRun(db, ownerId, runId);
  if (!row?.roomRun.scheduledRunId) return null;
  return { row, scheduledRunId: row.roomRun.scheduledRunId };
}

/** After a room run ends: end its scheduled run, once. */
export async function syncScheduledRun(db: Db, ownerId: string, runId: string) {
  const found = await scheduled(db, ownerId, runId);
  if (!found?.row.roomRun.endReason) return;
  const end = END_STATUS[found.row.roomRun.endReason];
  const now = new Date();
  if (
    await finishRun(db, ownerId, found.scheduledRunId, now, {
      status: end.status,
      ...(end.reason ? { reason: end.reason } : {}),
    })
  ) {
    const run = await getRunById(db, found.scheduledRunId);
    await recordRunOutcome(
      db,
      ownerId,
      run?.scheduleId ?? null,
      end.status,
      now,
    );
    await deliverRunEvent(db, found.scheduledRunId);
  }
}

/** While a room run waits for the owner (deadline) or after it resumes (null). */
export async function syncScheduledAwaiting(
  db: Db,
  ownerId: string,
  runId: string,
  deadline: Date | null,
) {
  const found = await scheduled(db, ownerId, runId);
  if (!found) return;
  const changed = await setRoomRunAwaiting(
    db,
    ownerId,
    found.scheduledRunId,
    deadline
      ? { deadline }
      : { leaseUntil: roomRunLeaseUntil(found.row.roomRun.limits.minutes) },
  );
  if (changed && deadline) await deliverRunEvent(db, found.scheduledRunId);
}
