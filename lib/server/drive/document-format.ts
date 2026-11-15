/**
 * Formatting for documents created in Drive (006 US5, contracts/drive-tools.md). Pure,
 * so the rules about what a document may contain are tested on their own.
 */
export type SourceEntry = {
  /** The citation marker: "1", "2", … or "T1" for a tool result. */
  n: string;
  sourceTitle: string;
  location: string;
  /** A web or Drive link; anything that isn't https is dropped. */
  link?: string;
};

function markerOrder(n: string): [number, number] {
  const tool = /^T(\d+)$/.exec(n);
  if (tool) return [1, Number(tool[1])];
  const num = Number(n);
  return [0, Number.isFinite(num) ? num : Number.MAX_SAFE_INTEGER];
}

/**
 * The "## Sources" section (FR-022): each cited source in marker order, deduplicated by
 * source and location, with its link when it has one. No ids, tokens or internal paths:
 * only titles, locations and https links reach the document.
 */
export function buildSourcesSection(entries: SourceEntry[]): string {
  const sorted = [...entries].sort((a, b) => {
    const [ga, na] = markerOrder(a.n);
    const [gb, nb] = markerOrder(b.n);
    return ga - gb || na - nb;
  });
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const e of sorted) {
    const key = `${e.sourceTitle}\u0000${e.location}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const link = e.link?.startsWith("https://") ? e.link : undefined;
    lines.push(
      `${lines.length + 1}. ${[e.sourceTitle, link, e.location].filter(Boolean).join(" — ")}`,
    );
  }
  return lines.length ? ["## Sources", "", ...lines].join("\n") : "";
}

function splitRow(line: string): string[] {
  const inner = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return inner.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
}

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * The first Markdown table in `md` as CSV (RFC 4180: CRLF rows, quoted cells when
 * needed), or null when there is no table with a header and a separator row (FR-025).
 */
export function markdownTableToCsv(md: string): string | null {
  const lines = md.split(/\r?\n/);
  for (let i = 0; i < lines.length - 1; i++) {
    const header = lines[i];
    const separator = lines[i + 1];
    if (!/^\s*\|.*\|\s*$/.test(header)) continue;
    if (!/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(separator))
      continue;
    const rows = [splitRow(header)];
    for (let j = i + 2; j < lines.length; j++) {
      if (!/^\s*\|.*\|\s*$/.test(lines[j])) break;
      rows.push(splitRow(lines[j]));
    }
    return rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
  }
  return null;
}

/** A starting title from the content: its first heading or line, at most 200 characters. */
export function defaultDocumentTitle(
  content: string,
  fallback: string,
): string {
  const first = content
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/^#+\s*/, "")
        .replace(/\[(?:T?\d+)\]/g, "")
        .trim(),
    )
    .find((l) => l.length > 0);
  const title = (first ?? fallback).slice(0, 200).trim();
  return title || fallback;
}
