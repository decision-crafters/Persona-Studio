"use client";
import { useSyncExternalStore } from "react";

/**
 * 001 T113: a time in the viewer's own time zone. The server doesn't know the zone, so
 * it renders UTC; once hydrated, the browser shows local time (no mismatch, no effect).
 * The exact UTC time stays in the `title` and `dateTime`.
 */
const subscribe = () => () => {};

export function LocalTime({
  iso,
  withDate = false,
}: {
  iso: string;
  withDate?: boolean;
}) {
  const client = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const utc = `${d
    .toISOString()
    .slice(withDate ? 0 : 11, 16)
    .replace("T", " ")} UTC`;
  const text = client
    ? new Intl.DateTimeFormat(undefined, {
        ...(withDate ? { dateStyle: "medium" as const } : {}),
        timeStyle: "short",
      }).format(d)
    : utc;
  return (
    <time dateTime={d.toISOString()} title={utc}>
      {text}
    </time>
  );
}
