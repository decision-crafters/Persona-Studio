/**
 * The room page's lock once every turn of a round has ended on the page (#15). The
 * server completes the round after the last reply is saved, a moment later; until fresh
 * page data shows the round closed, the room stays locked ("Finishing the round…") and
 * Stop stays available. After FINISH_STUCK_MS it says so, and still doesn't unlock.
 */
export const FINISH_STUCK_MS = 90_000;
/** How often the page asks the server again while it still holds the round. */
export const FINISH_POLL_MS = 2_000;

export type FinishingStep = "wait" | "release" | "stuck";

export function finishingStep(input: {
  /** The round the page has seen every turn of end. */
  finishingRoundId: string;
  /** The server's running round, from the latest page data. */
  serverRoundId: string | null;
  /** Whether that page data arrived after the turns ended. */
  fresh: boolean;
  elapsedMs: number;
}): FinishingStep {
  if (input.fresh && input.serverRoundId !== input.finishingRoundId)
    return "release";
  return input.elapsedMs > FINISH_STUCK_MS ? "stuck" : "wait";
}
