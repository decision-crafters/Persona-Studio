import { normalizeUrl } from "./url";

/**
 * A run's optional source finder (007 US5, FR-014, research R14): a service's own research
 * tool (`tavily_research`, `firecrawl_agent`) called once with the question. Only the page
 * addresses in its answer are used, as untrusted suggestions the persona still reads and
 * verifies; the report text is discarded. Pure helpers; the step is in steps.ts.
 */

/** Research agents (not search, not page readers). */
const FINDER = /(^|[_-])(research|agent|deep)([_-]|$)/;
const STATUS = /(^|[_-])(status|result|results)([_-]|$)/;

export function isFinderTool(name: string): boolean {
  const n = name.toLowerCase();
  return FINDER.test(n) && !STATUS.test(n);
}

export function isFinderStatusTool(name: string): boolean {
  return STATUS.test(name.toLowerCase());
}

/**
 * Addresses that are private, loopback, link-local or internal by their text. Hosts that
 * only resolve to such addresses are still refused when a page is read (the 009 guard).
 */
function plainlyPrivate(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    h === "localhost" ||
    /\.(local|internal|localhost|lan|home|corp)$/.test(h)
  )
    return true;
  if (h.includes(":")) return true; // IPv6 literals: suggestions are public host names
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

function textsOf(result: unknown): string[] {
  const content =
    (result as { content?: { type: string; text?: string }[] })?.content ?? [];
  return content.map((c) => c.text ?? "");
}

/** Every string in a JSON value, depth-first. */
function strings(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) for (const x of v) strings(x, out);
  else if (v && typeof v === "object")
    for (const x of Object.values(v)) strings(x, out);
  return out;
}

/**
 * The https page addresses in a finder's answer, normalized and deduplicated, without
 * private or internal ones, at most `max` (the run's page limit).
 */
export function extractSuggestedUrls(result: unknown, max: number): string[] {
  const found: string[] = [];
  for (const t of textsOf(result)) {
    let pieces = [t];
    try {
      pieces = strings(JSON.parse(t));
    } catch {
      // plain text or Markdown
    }
    for (const p of pieces)
      for (const m of p.match(/https?:\/\/[^\s"'<>()\]]+/g) ?? [])
        found.push(m.replace(/[.,;:!?]+$/, ""));
  }
  const out: string[] = [];
  for (const raw of found) {
    const url = normalizeUrl(raw);
    if (!url || !url.startsWith("https://")) continue;
    if (plainlyPrivate(new URL(url).hostname)) continue;
    if (!out.includes(url)) out.push(url);
    if (out.length >= max) break;
  }
  return out;
}

/** The job id an async finder returns when it hasn't finished, or null. */
export function finderJobId(result: unknown): string | null {
  for (const t of textsOf(result)) {
    try {
      const o = JSON.parse(t) as Record<string, unknown>;
      const id = o.jobId ?? o.job_id ?? o.id;
      const status = String(o.status ?? "").toLowerCase();
      if (typeof id === "string" && id && !/complete|done|success/.test(status))
        return id;
    } catch {
      // not JSON
    }
  }
  return null;
}

/** Whether an async finder's status answer says it has finished. */
export function finderDone(result: unknown): boolean {
  for (const t of textsOf(result)) {
    try {
      const o = JSON.parse(t) as Record<string, unknown>;
      const status = String(o.status ?? "").toLowerCase();
      if (/complete|done|success|failed|error|cancel/.test(status)) return true;
      if (status) return false;
    } catch {
      return true; // a plain-text answer is the result
    }
  }
  return true;
}

/** The finder's input: the question (and scope note) in its first string field. */
export function finderInput(
  schema: unknown,
  question: string,
  scopeNote: string | null,
): Record<string, string> {
  const s = schema as
    | { properties?: Record<string, { type?: string }>; required?: string[] }
    | undefined;
  const props = s?.properties ?? {};
  const names = [...(s?.required ?? []), ...Object.keys(props)].filter(
    (n) => props[n]?.type === "string",
  );
  const field =
    names.find((n) => /query|question|prompt|input|topic|q$/i.test(n)) ??
    names[0] ??
    "query";
  return { [field]: scopeNote ? `${question}\n\n${scopeNote}` : question };
}
