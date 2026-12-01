/**
 * The audit exceptions in `pnpm-workspace.yaml` and when each ends (009 L6-A1). An entry's
 * end is the "Until YYYY-MM-DD" in the comment just above it, or above its block for the
 * first. `tests/unit/audit-exceptions.test.ts` runs it in CI.
 */
export type AuditException = { id: string; until: string | null };

/** Longer than this isn't a time-boxed exception. */
const MAX_DAYS = 90;
const DAY_MS = 86_400_000;

export function auditExceptions(workspace: string): AuditException[] {
  const out: AuditException[] = [];
  let inside = false;
  let comment = "";
  for (const line of workspace.split("\n")) {
    const text = line.trim();
    if (text.startsWith("#")) {
      comment += ` ${text.slice(1)}`;
      continue;
    }
    if (!text) {
      comment = "";
      continue;
    }
    // A top-level key starts or ends the block; its comment stays for the first entry.
    if (/^\S/.test(line)) inside = line.startsWith("auditConfig:");
    for (const id of inside
      ? (text.match(/\b(?:GHSA(?:-\w{4}){3}|CVE-\d{4}-\d+)\b/g) ?? [])
      : []) {
      const until = /\bUntil (\d{4}-\d{2}-\d{2})\b/.exec(comment)?.[1] ?? null;
      out.push({ id, until });
      comment = "";
    }
    if (!inside) comment = "";
  }
  return out;
}

/** The exceptions that have ended, or never said when they would. */
export function expiredExceptions(
  workspace: string,
  now: Date,
): AuditException[] {
  return auditExceptions(workspace).filter(({ until }) => {
    const start = until ? Date.parse(`${until}T00:00:00Z`) : NaN;
    if (Number.isNaN(start)) return true;
    const end = start + DAY_MS;
    return now.getTime() >= end || end - now.getTime() > MAX_DAYS * DAY_MS;
  });
}
