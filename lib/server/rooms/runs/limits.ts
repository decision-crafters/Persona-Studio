/**
 * A room run's limits (003 FR-008, research R7). Every run has a round, time and token
 * limit; time counts only while the run is active (pauses for an approval or typing don't
 * spend it). Pure.
 */
export type RunLimits = { rounds: number; minutes: number; tokens: number };

export const DEFAULT_RUN_LIMITS: RunLimits = {
  rounds: 6,
  minutes: 30,
  tokens: 200_000,
};

export const RUN_LIMIT_BOUNDS: Record<keyof RunLimits, [number, number]> = {
  rounds: [1, 20],
  minutes: [5, 120],
  tokens: [20_000, 1_000_000],
};

const LABEL: Record<keyof RunLimits, string> = {
  rounds: "Rounds",
  minutes: "Minutes",
  tokens: "Tokens",
};

/** Fills missing limits with the defaults and checks each against its bounds. */
export function parseRunLimits(
  raw: unknown,
): { ok: true; limits: RunLimits } | { ok: false; message: string } {
  const input = (raw ?? {}) as Partial<Record<keyof RunLimits, unknown>>;
  if (typeof input !== "object")
    return { ok: false, message: "Limits must be numbers." };
  const limits = { ...DEFAULT_RUN_LIMITS };
  for (const key of Object.keys(RUN_LIMIT_BOUNDS) as (keyof RunLimits)[]) {
    const v = input[key];
    if (v === undefined) continue;
    const [min, max] = RUN_LIMIT_BOUNDS[key];
    if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max)
      return {
        ok: false,
        message: `${LABEL[key]} must be a whole number from ${min.toLocaleString("en")} to ${max.toLocaleString("en")}.`,
      };
    limits[key] = v;
  }
  return { ok: true, limits };
}
