/**
 * Fixed, human-readable text for scheduled runs (012 contracts/runs-inbox.md; T040).
 * Shared by the Schedules tab, the Runs inbox and the run banner, so a run reads the same
 * everywhere. Never built from provider or model text.
 */
export type RunStatus =
  | "queued"
  | "running"
  | "awaiting_approval"
  | "completed"
  | "failed"
  | "skipped"
  | "expired"
  | "cancelled";

export type RunReason =
  | "missed"
  | "previous_active"
  | "daily_limit"
  | "rate_limited"
  | "did_not_finish"
  | "needs_sign_in"
  | "provider_not_configured"
  | "model_error"
  | "deadline_passed"
  | "schedule_deleted"
  | "room_busy"
  | "stopped"
  | "rooms_off"
  | "too_few_members";

export const STATUS_LABEL: Record<RunStatus, string> = {
  queued: "Queued",
  running: "Running",
  awaiting_approval: "Waiting for you",
  completed: "Completed",
  failed: "Failed",
  skipped: "Skipped",
  expired: "Expired",
  cancelled: "Cancelled",
};

/** The reason sentence for a run; `detail` is the source name for `needs_sign_in`. */
export function reasonSentence(
  reason: RunReason | null,
  detail?: string | null,
): string | null {
  switch (reason) {
    case "missed":
      return "Skipped: the app wasn't reachable at this time.";
    case "previous_active":
      return "Skipped: the previous run was still going.";
    case "daily_limit":
      return "Skipped: this schedule's daily limit was reached.";
    case "rate_limited":
      return "Skipped: too many scheduled runs this hour.";
    case "did_not_finish":
      return "Failed: the run didn't finish in time.";
    case "needs_sign_in":
      return `Failed: ${detail || "a tool source"} needs you to sign in again.`;
    case "provider_not_configured":
      return "Failed: add a model key in your deployment settings.";
    case "model_error":
      return "Failed: the model couldn't answer.";
    case "deadline_passed":
      return "Expired: no answer before the deadline, nothing ran.";
    case "schedule_deleted":
      return "Cancelled: the schedule was deleted.";
    case "room_busy":
      return "Skipped: the room was busy with another run or round.";
    case "stopped":
      return "Cancelled: you stopped the room's run.";
    case "rooms_off":
      return "Cancelled: Rooms was turned off.";
    case "too_few_members":
      return "Failed: the room had fewer than two members.";
    default:
      return null;
  }
}

export const GOAL_OUTCOME_LABEL = {
  met: "Goal met",
  max_runs: "Stopped: maximum runs reached",
  ended: "Stopped: end date passed",
} as const;

/**
 * The goal outcome on the Schedules tab (contracts/awareness-and-delivery.md "Goal
 * outcome"). A goal is reported met by the run that stops it, so that run is the last one.
 */
export function goalOutcomeLabel(
  outcome: keyof typeof GOAL_OUTCOME_LABEL,
  runsCount: number,
): string {
  return outcome === "met"
    ? `Goal met on run ${runsCount}`
    : GOAL_OUTCOME_LABEL[outcome];
}
