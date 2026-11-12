import { describe, expect, test } from "vitest";
import type { ScheduleCadence } from "@/lib/server/db/schema";
import {
  graceWindowMs,
  isValidCadence,
  isValidTimeZone,
  nextOccurrence,
  occurrencesBetween,
  resolveDue,
} from "@/lib/server/schedules/cadence";

/**
 * 012 PR2 (T006; FR-003, FR-004, FR-014; threat-model SR4): when a schedule runs, in its
 * own time zone, across daylight-saving changes, and what happens to missed times.
 */
const at = (iso: string) => new Date(iso);
const iso = (d: Date | null) => d?.toISOString() ?? null;
const ANCHOR = at("2026-11-12T00:00:00.000Z");

describe("next occurrence", () => {
  test("daily at a local time", () => {
    const c = { kind: "daily", at: "08:00" } as const;
    // November: London is on GMT, so 08:00 local is 08:00 UTC.
    expect(
      iso(
        nextOccurrence(c, "Europe/London", at("2026-11-12T07:00:00Z"), ANCHOR),
      ),
    ).toBe("2026-11-12T08:00:00.000Z");
    // Strictly after: at exactly 08:00 the next one is tomorrow.
    expect(
      iso(
        nextOccurrence(c, "Europe/London", at("2026-11-12T08:00:00Z"), ANCHOR),
      ),
    ).toBe("2026-11-13T08:00:00.000Z");
  });

  test("weekdays skip the weekend", () => {
    const c = { kind: "weekdays", at: "08:00" } as const;
    // Friday 13 November 2026, after 08:00 → Monday 16 November.
    expect(
      iso(
        nextOccurrence(c, "Europe/London", at("2026-11-13T09:00:00Z"), ANCHOR),
      ),
    ).toBe("2026-11-16T08:00:00.000Z");
  });

  test("weekly on chosen days (0 = Sunday)", () => {
    const c: ScheduleCadence = { kind: "weekly", days: [1, 3], at: "18:30" };
    // Monday 16 November 18:31 in New York (EST, UTC−5) → Wednesday 18 November 18:30.
    expect(
      iso(
        nextOccurrence(
          c,
          "America/New_York",
          at("2026-11-16T23:31:00Z"),
          ANCHOR,
        ),
      ),
    ).toBe("2026-11-18T23:30:00.000Z");
  });

  test("every N hours, anchored at the schedule's creation", () => {
    const c = { kind: "every_hours", hours: 6 } as const;
    expect(
      iso(nextOccurrence(c, "UTC", at("2026-11-12T07:00:00Z"), ANCHOR)),
    ).toBe("2026-11-12T12:00:00.000Z");
    // The first run is one interval after creation, not at creation.
    expect(iso(nextOccurrence(c, "UTC", ANCHOR, ANCHOR))).toBe(
      "2026-11-12T06:00:00.000Z",
    );
  });

  test("once: the instant if it is still ahead, otherwise none", () => {
    const c = { kind: "once", at: "2026-11-20T09:15" } as const;
    expect(
      iso(
        nextOccurrence(c, "Europe/London", at("2026-11-12T00:00:00Z"), ANCHOR),
      ),
    ).toBe("2026-11-20T09:15:00.000Z");
    expect(
      nextOccurrence(c, "Europe/London", at("2026-11-20T09:15:00Z"), ANCHOR),
    ).toBeNull();
  });

  test("half-hour and far-ahead zones", () => {
    const c = { kind: "daily", at: "09:00" } as const;
    // Kolkata is UTC+5:30.
    expect(
      iso(
        nextOccurrence(c, "Asia/Kolkata", at("2026-11-12T00:00:00Z"), ANCHOR),
      ),
    ).toBe("2026-11-12T03:30:00.000Z");
    // Kiritimati is UTC+14: at 00:00 UTC on the 12th it is already 14:00 on the 12th.
    expect(
      iso(
        nextOccurrence(
          { kind: "daily", at: "08:00" },
          "Pacific/Kiritimati",
          at("2026-11-12T00:00:00Z"),
          ANCHOR,
        ),
      ),
    ).toBe("2026-11-12T18:00:00.000Z");
  });
});

describe("daylight saving", () => {
  test("spring gap, London: 01:30 doesn't exist on 28 March 2027, so it runs at 02:00 BST", () => {
    const c = { kind: "daily", at: "01:30" } as const;
    expect(
      iso(
        nextOccurrence(c, "Europe/London", at("2027-03-27T12:00:00Z"), ANCHOR),
      ),
    ).toBe("2027-03-28T01:00:00.000Z");
  });

  test("spring gap, New York: 02:30 doesn't exist on 14 March 2027, so it runs at 03:00 EDT", () => {
    const c = { kind: "daily", at: "02:30" } as const;
    expect(
      iso(
        nextOccurrence(
          c,
          "America/New_York",
          at("2027-03-13T12:00:00Z"),
          ANCHOR,
        ),
      ),
    ).toBe("2027-03-14T07:00:00.000Z");
  });

  test("autumn overlap, London: 01:30 happens twice on 25 October 2026 and runs once, at the first", () => {
    const c = { kind: "daily", at: "01:30" } as const;
    const first = nextOccurrence(
      c,
      "Europe/London",
      at("2026-10-24T12:00:00Z"),
      ANCHOR,
    );
    expect(iso(first)).toBe("2026-10-25T00:30:00.000Z");
    // The second 01:30 (01:30 UTC, GMT) is skipped: the next run is the following day.
    expect(iso(nextOccurrence(c, "Europe/London", first!, ANCHOR))).toBe(
      "2026-10-26T01:30:00.000Z",
    );
  });

  test("autumn overlap, New York: 01:30 on 1 November 2026 runs once", () => {
    const c = { kind: "daily", at: "01:30" } as const;
    const first = nextOccurrence(
      c,
      "America/New_York",
      at("2026-10-31T12:00:00Z"),
      ANCHOR,
    );
    expect(iso(first)).toBe("2026-11-01T05:30:00.000Z");
    expect(iso(nextOccurrence(c, "America/New_York", first!, ANCHOR))).toBe(
      "2026-11-02T06:30:00.000Z",
    );
  });
});

describe("validation", () => {
  test("time zones", () => {
    expect(isValidTimeZone("Europe/London")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
  });

  test("cadences", () => {
    expect(isValidCadence({ kind: "daily", at: "08:00" })).toBe(true);
    expect(isValidCadence({ kind: "daily", at: "24:00" })).toBe(false);
    expect(isValidCadence({ kind: "daily", at: "8:00" })).toBe(false);
    expect(isValidCadence({ kind: "weekly", days: [], at: "08:00" })).toBe(
      false,
    );
    expect(isValidCadence({ kind: "weekly", days: [7], at: "08:00" })).toBe(
      false,
    );
    expect(isValidCadence({ kind: "every_hours", hours: 0 })).toBe(false);
    expect(isValidCadence({ kind: "every_hours", hours: 25 })).toBe(false);
    expect(isValidCadence({ kind: "once", at: "2026-11-20T09:15" })).toBe(true);
    expect(isValidCadence({ kind: "once", at: "2026-13-20T09:15" })).toBe(
      false,
    );
    expect(isValidCadence({ kind: "hourly" })).toBe(false);
  });
});

describe("missed times (FR-014, SR4)", () => {
  test("grace window: at least 35 minutes, or half the shortest interval", () => {
    expect(graceWindowMs({ kind: "every_hours", hours: 1 })).toBe(35 * 60_000);
    expect(graceWindowMs({ kind: "daily", at: "08:00" })).toBe(12 * 3_600_000);
    expect(graceWindowMs({ kind: "weekly", days: [1], at: "08:00" })).toBe(
      84 * 3_600_000,
    );
    // Monday and Wednesday: the shortest gap is 2 days.
    expect(graceWindowMs({ kind: "weekly", days: [1, 3], at: "08:00" })).toBe(
      24 * 3_600_000,
    );
    expect(graceWindowMs({ kind: "once", at: "2026-11-20T09:15" })).toBe(
      Number.POSITIVE_INFINITY,
    );
  });

  test("occurrences between two instants", () => {
    const c = { kind: "every_hours", hours: 1 } as const;
    const list = occurrencesBetween(
      c,
      "UTC",
      ANCHOR,
      at("2026-11-12T05:00:00Z"),
      ANCHOR,
    );
    expect(list.map(iso)).toEqual([
      "2026-11-12T01:00:00.000Z",
      "2026-11-12T02:00:00.000Z",
      "2026-11-12T03:00:00.000Z",
      "2026-11-12T04:00:00.000Z",
      "2026-11-12T05:00:00.000Z",
    ]);
  });

  test("on time: runs the due time and moves to the next one", () => {
    const r = resolveDue(
      { kind: "daily", at: "08:00" },
      "UTC",
      at("2026-11-12T08:00:00Z"),
      at("2026-11-12T08:10:00Z"),
      ANCHOR,
    );
    expect(iso(r.run)).toBe("2026-11-12T08:00:00.000Z");
    expect(r.missed).toEqual([]);
    expect(iso(r.next)).toBe("2026-11-13T08:00:00.000Z");
  });

  test("34 minutes late on an hourly schedule still runs (free-plan scheduling delay)", () => {
    const r = resolveDue(
      { kind: "every_hours", hours: 1 },
      "UTC",
      at("2026-11-12T08:00:00Z"),
      at("2026-11-12T08:34:00Z"),
      ANCHOR,
    );
    expect(iso(r.run)).toBe("2026-11-12T08:00:00.000Z");
    expect(r.missed).toEqual([]);
  });

  test("after an outage only the newest time in the grace window runs; older ones are missed", () => {
    const r = resolveDue(
      { kind: "every_hours", hours: 1 },
      "UTC",
      at("2026-11-12T01:00:00Z"),
      at("2026-11-12T06:05:00Z"),
      ANCHOR,
    );
    expect(iso(r.run)).toBe("2026-11-12T06:00:00.000Z");
    expect(r.missed.map(iso)).toEqual([
      "2026-11-12T01:00:00.000Z",
      "2026-11-12T02:00:00.000Z",
      "2026-11-12T03:00:00.000Z",
      "2026-11-12T04:00:00.000Z",
      "2026-11-12T05:00:00.000Z",
    ]);
    expect(iso(r.next)).toBe("2026-11-12T07:00:00.000Z");
  });

  test("too late for the grace window: nothing runs, the time is missed", () => {
    const r = resolveDue(
      { kind: "daily", at: "08:00" },
      "UTC",
      at("2026-11-12T08:00:00Z"),
      at("2026-11-12T21:00:00Z"),
      ANCHOR,
    );
    expect(r.run).toBeNull();
    expect(r.missed.map(iso)).toEqual(["2026-11-12T08:00:00.000Z"]);
    expect(iso(r.next)).toBe("2026-11-13T08:00:00.000Z");
  });

  test("a long outage records at most the 24 most recent missed times", () => {
    const r = resolveDue(
      { kind: "every_hours", hours: 1 },
      "UTC",
      at("2026-11-12T01:00:00Z"),
      at("2026-11-15T00:05:00Z"),
      ANCHOR,
    );
    expect(iso(r.run)).toBe("2026-11-15T00:00:00.000Z");
    expect(r.missed).toHaveLength(24);
    expect(iso(r.missed.at(-1)!)).toBe("2026-11-14T23:00:00.000Z");
  });

  test("a once schedule never expires: it runs late and then has no next time", () => {
    const r = resolveDue(
      { kind: "once", at: "2026-11-12T09:00" },
      "UTC",
      at("2026-11-12T09:00:00Z"),
      at("2026-11-15T09:00:00Z"),
      ANCHOR,
    );
    expect(iso(r.run)).toBe("2026-11-12T09:00:00.000Z");
    expect(r.missed).toEqual([]);
    expect(r.next).toBeNull();
  });

  test("not yet due: nothing to do", () => {
    const r = resolveDue(
      { kind: "daily", at: "08:00" },
      "UTC",
      at("2026-11-12T08:00:00Z"),
      at("2026-11-12T07:59:00Z"),
      ANCHOR,
    );
    expect(r.run).toBeNull();
    expect(r.missed).toEqual([]);
    expect(iso(r.next)).toBe("2026-11-12T08:00:00.000Z");
  });
});
