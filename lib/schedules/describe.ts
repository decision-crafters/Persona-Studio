/**
 * A schedule's cadence in words (012 FR-036; contracts/runs-inbox.md). Pure, so the
 * Schedules tab and the server's `<scheduled_run>` block use the same wording.
 */
export type CadenceInput =
  | { kind: "every_hours"; hours: number }
  | { kind: "daily"; at: string }
  | { kind: "weekdays"; at: string }
  | { kind: "weekly"; days: number[]; at: string }
  | { kind: "once"; at: string };

export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** e.g. "weekly on Mon, Fri at 09:00 (Europe/London)". */
export function describeCadence(cadence: CadenceInput, tz: string): string {
  const words = (() => {
    switch (cadence.kind) {
      case "every_hours":
        return cadence.hours === 1
          ? "every hour"
          : `every ${cadence.hours} hours`;
      case "daily":
        return `daily at ${cadence.at}`;
      case "weekdays":
        return `weekdays at ${cadence.at}`;
      case "weekly":
        return `weekly on ${[...new Set(cadence.days)]
          .sort((a, b) => a - b)
          .map((d) => DAY_NAMES[d])
          .join(", ")} at ${cadence.at}`;
      case "once": {
        const [date, time] = cadence.at.split("T");
        return `once on ${date} at ${time}`;
      }
    }
  })();
  return `${words} (${tz})`;
}
