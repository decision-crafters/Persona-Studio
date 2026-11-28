/**
 * Shared wording helpers (015 US5, FR-014; research R10): the plural rule (`lib/plural`,
 * from #191) and one pair of date formatters, so the studio never shows "1 sources" or a
 * raw ISO date.
 *
 * Dates use the viewer's locale and time zone unless told otherwise. Components that
 * render on the server as well should keep using `LocalTime`, which avoids a hydration
 * mismatch; these helpers are for client-only views (lists loaded after mount, dialogs).
 */

export { plural } from "./plural";

type DateOptions = { locale?: string; timeZone?: string };

function toDate(value: string | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** A readable date: "25 Nov 2026" (in en-GB; the order follows the locale). */
export function formatDate(
  value: string | Date | null | undefined,
  { locale, timeZone }: DateOptions = {},
): string {
  const d = toDate(value);
  if (!d) return "";
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  }).format(d);
}

/** A readable date and time: "Wed 25 Nov, 14:05"; `year` adds the year. */
export function formatDateTime(
  value: string | Date | null | undefined,
  { locale, timeZone, year = false }: DateOptions & { year?: boolean } = {},
): string {
  const d = toDate(value);
  if (!d) return "";
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(year ? { year: "numeric" as const } : {}),
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(d);
}
