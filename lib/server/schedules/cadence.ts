import type { ScheduleCadence } from "../db/schema";

/**
 * When a schedule runs (012 research R5, R9; FR-003, FR-004, FR-014).
 *
 * Cadence times are local to the schedule's IANA zone, computed with `Intl` (no
 * dependency). Daylight saving:
 * - a local time inside a spring gap runs at the first valid minute after the gap;
 * - a local time that happens twice in an autumn overlap runs once, at the first.
 * Missed times don't burst: only the newest time inside the grace window runs.
 *
 * Pure functions, no I/O, so the tick and the tests can share them.
 */
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** Covers a 15-minute tick plus up to 15 minutes of scheduler delay, with margin. */
export const MIN_GRACE_MS = 35 * MINUTE;
/** At most this many missed times are recorded per schedule per tick. */
export const MAX_MISSED = 24;

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const LOCAL_DATETIME = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidTimeZone(tz: string): boolean {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function isValidCadence(c: unknown): c is ScheduleCadence {
  if (!c || typeof c !== "object") return false;
  const v = c as Record<string, unknown>;
  switch (v.kind) {
    case "every_hours":
      return (
        Number.isInteger(v.hours) &&
        (v.hours as number) >= 1 &&
        (v.hours as number) <= 24
      );
    case "daily":
    case "weekdays":
      return typeof v.at === "string" && HHMM.test(v.at);
    case "weekly":
      return (
        typeof v.at === "string" &&
        HHMM.test(v.at) &&
        Array.isArray(v.days) &&
        v.days.length > 0 &&
        v.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      );
    case "once": {
      if (typeof v.at !== "string") return false;
      const m = LOCAL_DATETIME.exec(v.at);
      if (!m) return false;
      const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
      const probe = new Date(Date.UTC(y, mo - 1, d));
      return (
        probe.getUTCFullYear() === y &&
        probe.getUTCMonth() === mo - 1 &&
        probe.getUTCDate() === d
      );
    }
    default:
      return false;
  }
}

type Local = { y: number; mo: number; d: number; h: number; mi: number };

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
    formatters.set(tz, f);
  }
  return f;
}

/** The local wall-clock time of an instant in a zone (to the minute). */
function localParts(t: number, tz: string): Local {
  const p: Record<string, number> = {};
  for (const part of formatter(tz).formatToParts(new Date(t)))
    if (part.type !== "literal") p[part.type] = Number(part.value);
  return { y: p.year, mo: p.month, d: p.day, h: p.hour, mi: p.minute };
}

/** The zone's offset from UTC at an instant, in ms (local = UTC + offset). */
function offsetAt(t: number, tz: string): number {
  const l = localParts(t, tz);
  const asUtc = Date.UTC(l.y, l.mo - 1, l.d, l.h, l.mi);
  return asUtc - Math.floor(t / MINUTE) * MINUTE;
}

const sameLocal = (a: Local, b: Local) =>
  a.y === b.y && a.mo === b.mo && a.d === b.d && a.h === b.h && a.mi === b.mi;

/**
 * The instant a local wall-clock time happens in a zone. In an overlap, the first
 * instant; in a gap, the first valid minute after it.
 */
export function localToInstant(local: Local, tz: string): number {
  const asUtc = Date.UTC(local.y, local.mo - 1, local.d, local.h, local.mi);
  const offsets = new Set([
    offsetAt(asUtc - 14 * HOUR, tz),
    offsetAt(asUtc, tz),
    offsetAt(asUtc + 14 * HOUR, tz),
  ]);
  const candidates = [...offsets].map((o) => asUtc - o).sort((a, b) => a - b);
  const valid = candidates.filter((t) => sameLocal(localParts(t, tz), local));
  if (valid.length) return valid[0];
  // A gap: the time doesn't exist. Find the transition between the two candidates and
  // return the first minute on its far side.
  let lo = candidates[0];
  let hi = candidates[candidates.length - 1];
  const after = offsetAt(hi, tz);
  while (hi - lo > MINUTE) {
    const mid = lo + Math.floor((hi - lo) / 2 / MINUTE) * MINUTE;
    if (offsetAt(mid, tz) === after) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** Calendar arithmetic on a local date, without time zones. */
function addDays(l: Local, n: number): Local {
  const d = new Date(Date.UTC(l.y, l.mo - 1, l.d + n));
  return {
    y: d.getUTCFullYear(),
    mo: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    h: 0,
    mi: 0,
  };
}
const weekday = (l: Local) =>
  new Date(Date.UTC(l.y, l.mo - 1, l.d)).getUTCDay();

function atTime(day: Local, at: string): Local {
  const [h, mi] = at.split(":").map(Number);
  return { ...day, h, mi };
}

/**
 * The first occurrence strictly after `after`, or null when there is none (a past
 * "once"). `anchor` is the schedule's creation time, used by "every N hours".
 */
export function nextOccurrence(
  cadence: ScheduleCadence,
  tz: string,
  after: Date,
  anchor: Date,
): Date | null {
  const t = after.getTime();
  switch (cadence.kind) {
    case "every_hours": {
      const step = cadence.hours * HOUR;
      const k = Math.max(1, Math.floor((t - anchor.getTime()) / step) + 1);
      return new Date(anchor.getTime() + k * step);
    }
    case "once": {
      const m = LOCAL_DATETIME.exec(cadence.at)!;
      const instant = localToInstant(
        { y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5] },
        tz,
      );
      return instant > t ? new Date(instant) : null;
    }
    default: {
      const allowed =
        cadence.kind === "daily"
          ? null
          : cadence.kind === "weekdays"
            ? new Set([1, 2, 3, 4, 5])
            : new Set(cadence.days);
      // Start the day before, in case the zone's date is behind UTC's.
      const start = addDays(localParts(t, tz), -1);
      for (let i = 0; i <= 9; i++) {
        const day = addDays(start, i);
        if (allowed && !allowed.has(weekday(day))) continue;
        const instant = localToInstant(atTime(day, cadence.at), tz);
        if (instant > t) return new Date(instant);
      }
      return null;
    }
  }
}

/** Occurrences in (from, to], oldest first, up to `limit`. */
export function occurrencesBetween(
  cadence: ScheduleCadence,
  tz: string,
  from: Date,
  to: Date,
  anchor: Date,
  limit = 1000,
): Date[] {
  const out: Date[] = [];
  let cursor = from;
  while (out.length < limit) {
    const next = nextOccurrence(cadence, tz, cursor, anchor);
    if (!next || next > to) break;
    out.push(next);
    cursor = next;
  }
  return out;
}

/** How late a scheduled time may still run: at least 35 minutes, or half its interval. */
export function graceWindowMs(cadence: ScheduleCadence): number {
  switch (cadence.kind) {
    case "once":
      return Number.POSITIVE_INFINITY;
    case "every_hours":
      return Math.max(MIN_GRACE_MS, (cadence.hours * HOUR) / 2);
    case "daily":
    case "weekdays":
      return Math.max(MIN_GRACE_MS, DAY / 2);
    case "weekly": {
      const days = [...new Set(cadence.days)].sort((a, b) => a - b);
      let shortest = 7;
      for (let i = 0; i < days.length; i++) {
        const gap = (days[(i + 1) % days.length] - days[i] + 7) % 7 || 7;
        shortest = Math.min(shortest, gap);
      }
      return Math.max(MIN_GRACE_MS, (shortest * DAY) / 2);
    }
  }
}

/**
 * What a tick does with a schedule whose `next_run_at` is `due` (R5):
 * - `run`: the newest occurrence at or before `now` that is still inside the grace
 *   window, or null;
 * - `missed`: older occurrences (and a newest one that is too late), oldest first, at
 *   most the 24 most recent;
 * - `next`: the first occurrence after `now`, which becomes the new `next_run_at`.
 */
export function resolveDue(
  cadence: ScheduleCadence,
  tz: string,
  due: Date,
  now: Date,
  anchor: Date,
): { run: Date | null; missed: Date[]; next: Date | null } {
  if (due > now) return { run: null, missed: [], next: due };
  // Every occurrence from `due` up to now (due itself is the first).
  const list = [
    due,
    ...occurrencesBetween(cadence, tz, due, now, anchor, 10_000),
  ];
  const newest = list[list.length - 1];
  const inGrace = now.getTime() - newest.getTime() <= graceWindowMs(cadence);
  const run = inGrace ? newest : null;
  const missed = (inGrace ? list.slice(0, -1) : list).slice(-MAX_MISSED);
  return { run, missed, next: nextOccurrence(cadence, tz, now, anchor) };
}

/** The instant the local day containing `at` began, in a zone (for daily caps, R7). */
export function startOfLocalDay(at: Date, tz: string): Date {
  const l = localParts(at.getTime(), tz);
  return new Date(localToInstant({ ...l, h: 0, mi: 0 }, tz));
}

/** A short local date for titles, such as "12 Nov 2026". */
export function localDateLabel(at: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(at);
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** A cadence in words, with its zone, e.g. "weekly on Mon, Fri at 09:00 (Europe/London)". */
export function describeCadence(cadence: ScheduleCadence, tz: string): string {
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

/** A run's local time, e.g. "Thu 12 Nov 2026, 08:00", in the schedule's zone. */
export function localTimeLabel(at: Date, tz: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.weekday} ${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute}`;
}
