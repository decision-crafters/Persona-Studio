/**
 * Release-blocking check for the 009 threat model (spec US1, FR-002–FR-004, SC-001).
 *
 *   pnpm threat-model:status            # 009 is done when no row is open
 *   pnpm threat-model:status --release  # the release also needs deferred rows closed
 *
 * Reads only the tables under "## Rows" in specs/009-security-hardening/threat-model.md.
 * Exit code 0 when nothing blocks, 1 otherwise.
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export type RowState =
  "open" | "closed" | "accepted" | "accepted-pending" | "deferred" | "unknown";

export type Row = {
  id: string;
  risk: string;
  status: string;
  state: RowState;
  /** For a conditional acceptance: the named rows that aren't closed yet. */
  waitingOn: string[];
};

/** One or two capital letters and a number: 009's O1, 010's T1, 012's SR1. */
const ROW_ID = /^[A-Z]{1,2}\d+$/;
/** A first cell that is meant as a row id (capital first, digit last) but may not match. */
const ROW_LIKE = /^[A-Z][A-Za-z0-9-]*\d$/;

function rowsSection(markdown: string): string {
  const start = markdown.search(/^## Rows\s*$/m);
  if (start < 0) return "";
  const rest = markdown.slice(start + 1);
  const end = rest.search(/^## /m);
  return end < 0 ? rest : rest.slice(0, end);
}

function baseState(status: string): RowState {
  const s = status.toLowerCase().trim();
  if (s.startsWith("open")) return "open";
  if (s === "closed") return "closed";
  if (s.startsWith("deferred")) return "deferred";
  if (s === "accepted") return "accepted";
  if (s.startsWith("accepted once")) return "accepted-pending";
  return "unknown";
}

/** Row ids named in a condition such as "accepted once P1–P3 and I2 are closed". */
function conditionIds(status: string): string[] {
  const ids: string[] = [];
  for (const m of status.matchAll(
    /\b([A-Z]{1,2})(\d+)(?:\s*[–-]\s*(?:\1)?(\d+))?/g,
  )) {
    const [, letter, from, to] = m;
    const last = to ? Number(to) : Number(from);
    for (let n = Number(from); n <= last; n++) ids.push(`${letter}${n}`);
  }
  return ids;
}

export function evaluateThreatModel(
  markdown: string,
  opts: { release?: boolean } = {},
) {
  const rows: Row[] = [];
  for (const line of rowsSection(markdown).split("\n")) {
    if (!line.startsWith("|")) continue;
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim());
    if (cells.length < 6 || !ROW_LIKE.test(cells[0])) continue;
    const status = cells[cells.length - 1];
    rows.push({
      id: cells[0],
      risk: cells[1],
      status,
      // An id the check can't read blocks rather than being skipped silently.
      state: ROW_ID.test(cells[0]) ? baseState(status) : "unknown",
      waitingOn: [],
    });
  }
  const closed = new Set(
    rows.filter((r) => r.state === "closed").map((r) => r.id),
  );
  // Conditions may mention PRs (PR5) or questions (Q14); only this table's prefixes name rows.
  const prefixes = new Set(rows.map((r) => r.id.replace(/\d+$/, "")));
  for (const r of rows) {
    if (r.state !== "accepted-pending") continue;
    r.waitingOn = conditionIds(r.status).filter(
      (id) => prefixes.has(id.replace(/\d+$/, "")) && !closed.has(id),
    );
    if (r.waitingOn.length === 0) r.state = "accepted";
  }
  const open = rows.filter((r) => r.state === "open");
  const blocking = rows.filter(
    (r) =>
      r.state === "open" ||
      r.state === "unknown" ||
      r.state === "accepted-pending" ||
      (opts.release && r.state === "deferred"),
  );
  return { rows, open, blocking, exitCode: blocking.length ? 1 : 0 };
}

function main() {
  const release = process.argv.includes("--release");
  const file = "specs/009-security-hardening/threat-model.md";
  const result = evaluateThreatModel(readFileSync(file, "utf8"), { release });
  const count = (s: RowState) =>
    result.rows.filter((r) => r.state === s).length;
  process.stdout.write(
    `threat-model ${release ? "(release)" : "(009)"}: rows=${result.rows.length} ` +
      `closed=${count("closed")} accepted=${count("accepted")} ` +
      `open=${count("open")} pending-acceptance=${count("accepted-pending")} ` +
      `deferred=${count("deferred")}\n`,
  );
  for (const r of result.blocking) {
    const why =
      r.state === "accepted-pending"
        ? `accepted once ${r.waitingOn.join(", ")} closed`
        : r.state;
    process.stdout.write(`  blocking ${r.id}: ${why} — ${r.risk}\n`);
  }
  process.exitCode = result.exitCode;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
