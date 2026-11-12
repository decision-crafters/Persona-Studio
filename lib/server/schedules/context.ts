import "server-only";
import type { Db } from "../db/client";
import type { ScheduledRunBlock } from "../ai/instructions";
import {
  getSchedule,
  previousStartedRun,
  runForConversation,
  type RunRow,
} from "../repos/schedules";
import { describeCadence, localTimeLabel } from "./cadence";

/**
 * What a scheduled run is told about itself (012 FR-036, FR-038; T069). Found only through
 * the run that owns the conversation, while it is going or waiting, so a normal chat (or a
 * finished run's conversation) gets nothing. The previous notes are
 * the last run of the same schedule that actually started.
 */
export type ScheduledRunContext = { run: RunRow; block: ScheduledRunBlock };

export async function scheduledRunContext(
  db: Db,
  ownerId: string,
  conversationId: string,
): Promise<ScheduledRunContext | null> {
  const run = await runForConversation(db, ownerId, conversationId);
  // Only while the run is going or waiting for the owner: once it has finished, its
  // conversation is a normal chat (no block, no notes tool; Grok review).
  if (!run || (run.status !== "running" && run.status !== "awaiting_approval"))
    return null;
  const schedule = run.scheduleId
    ? await getSchedule(db, ownerId, run.scheduleId)
    : null;
  const tz = schedule?.timeZone ?? "UTC";
  const previous = run.scheduleId
    ? await previousStartedRun(db, ownerId, run.scheduleId, run.runNumber)
    : null;
  return {
    run,
    block: {
      scheduleName: schedule?.name ?? run.scheduleName,
      cadence: schedule
        ? describeCadence(schedule.cadence, tz)
        : "schedule deleted",
      runNumber: run.runNumber,
      maxRuns: schedule?.mode === "goal" ? schedule.maxRuns : null,
      goalText: schedule?.mode === "goal" ? schedule.goalText : null,
      previous: previous
        ? {
            at: localTimeLabel(previous.scheduledFor, tz),
            status: previous.status.replace(/_/g, " "),
            summary: previous.summary,
            nextNote: previous.nextNote,
          }
        : null,
    },
  };
}
