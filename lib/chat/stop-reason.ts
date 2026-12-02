/**
 * #83: why a room reply stopped before it finished. The owner's Stop ends a room's round
 * but never a reply, so a stopped room reply hit its time limit, or its request went away
 * (the page closed or lost its connection). A time limit aborts with a TimeoutError, also
 * through a combined signal; anything else is the request.
 */
export const STOP_REASONS = ["time_limit", "disconnected"] as const;
export type StopReason = (typeof STOP_REASONS)[number];

export function stopReasonOf(signal: AbortSignal): StopReason | undefined {
  if (!signal.aborted) return undefined;
  const reason = signal.reason as { name?: unknown } | undefined;
  return reason?.name === "TimeoutError" ? "time_limit" : "disconnected";
}

/** What a stopped reply says. With no reason recorded (direct chat, older replies), as before. */
export function stopText(
  reason: StopReason | undefined,
  wroteText: boolean,
): string {
  const before = wroteText ? "" : " before any text was written";
  if (reason === "time_limit")
    return `Stopped after about 5 minutes, the longest a reply may take${wroteText ? "" : ","}${before}. Try a shorter request or a faster model.`;
  if (reason === "disconnected")
    return `Stopped: the page closed or lost its connection${before}.`;
  return "Response stopped.";
}
