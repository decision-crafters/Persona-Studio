/**
 * The schedules' clock (012 T002). Production reads the real time; tests set a fixed or
 * advancing one, so the tick, leases and deadlines can be tested without waiting.
 */
let override: (() => Date) | null = null;

export function now(): Date {
  return override ? override() : new Date();
}

/** Tests only: pass null to go back to the real clock. */
export function setClockForTests(fn: (() => Date) | null) {
  override = fn;
}
