/**
 * 021 (contracts/uptake.md): the header a room reply may open with, saying which earlier
 * reply it takes up. Pure, and shared by the server and the page.
 *
 * Only a line with a turn id (t- and 16 hexadecimal digits) opens a header, so ordinary
 * prose ("Correction: the bridge opened in 1912 [1].") is never removed and never loses a
 * citation (FR-007). Around that anchor a line is read as models write it (after the
 * third trial, 2026-12-01): a bullet, a bold key, the id in brackets or backticks, a
 * colon after it, any quotes or none. Quoted text must end at its closing quote, and
 * unquoted text may hold no citation mark, so a sentence after an id is still prose.
 */
const ID = "t-[0-9a-f]{16}";
/** The id, perhaps in brackets or backticks, then perhaps a colon or a dash. */
const ID_TOKEN = `[<\`\\[(]?(${ID})(?![0-9a-f])[>\`\\])]?\\s*[:\\-–—]?`;
const RESPONDS_TO = new RegExp(`^responds_to:\\s*${ID_TOKEN}\\s*(.*)$`, "i");
const CORRECTION = new RegExp(`^correction:\\s*${ID_TOKEN}\\s*(.*)$`, "i");
const MOVE = /^move:\s*\**\s*([a-z-]{1,40})\s*\**$/i;
const RESTATEMENT = /^restatement:\s*(\S.*)$/i;

/** A line without its bullet or number, and with a bold or italic key made plain. */
function plain(line: string): string {
  const l = line.trim().replace(/^(?:[-*•+]|\d{1,2}[.)])\s+/, "");
  const key = /^(\*\*|__|\*|_)([a-z_ ]{1,20}?)(:?)\1(:?)\s*/i.exec(l);
  const out =
    key && (key[3] || key[4]) ? `${key[2]}: ${l.slice(key[0].length)}` : l;
  return out.replace(/^responds to:/i, "responds_to:");
}

/** The text after an id: quoted to its end, or plain with no citation mark; else null. */
function textOf(rest: string): string | null {
  const r = rest.trim();
  if (!r) return "";
  if (/^["“'‘]/.test(r)) {
    const quoted = /^["“'‘]([\s\S]*)["”'’][.,;]?$/.exec(r);
    return quoted ? quoted[1].trim() : null;
  }
  return /[[【［]/.test(r) ? null : r;
}

export const MOVES = [
  "agree-and-extend",
  "challenge",
  "concede",
  "clarify",
  "answer",
] as const;
export type Move = (typeof MOVES)[number];

export const UPTAKE_NOTES = [
  "missing",
  "incomplete",
  "unknown-turn",
  "own-turn",
  "not-in-sequence",
  "quote-not-found",
  "unknown-move",
  "restatement-repeats-quote",
  "too-long",
  "unsupported-move",
  "stray-header",
  "repeated-header",
  "no-reply-text",
  "correction-not-yours",
  "correction-not-shown",
  "correction-unreadable",
] as const;
export type UptakeNote = (typeof UPTAKE_NOTES)[number];

export type UptakeHeader = {
  respondsTo?: { turn: string; quote: string };
  move?: string;
  restatement?: string;
  corrections: { turn: string; text: string }[];
  /** The removed lines, as written. */
  raw: string;
};

export type SplitReply = {
  /** The reply's text parts with their headers removed; everything else unchanged. */
  parts: string[];
  /** The first header, unless one was already read. */
  header: UptakeHeader | null;
  /** A later header was removed and not read. */
  repeated: boolean;
  /** An exact-shape line is inside a part: kept, not read, and not for citations. */
  stray: boolean;
};

/** The header lines for a recorded uptake, as its author wrote them. */
export const formatHeader = (u: {
  turn: string;
  quote: string;
  move: string;
  restatement: string;
}) =>
  `responds_to: ${u.turn} "${u.quote}"\nmove: ${u.move}\nrestatement: ${u.restatement}`;

/** Adds one line to the header being read; false when the line isn't part of it. */
function take(header: UptakeHeader, raw: string): boolean {
  const line = plain(raw);
  const responds = header.respondsTo ? null : RESPONDS_TO.exec(line);
  const quote = responds && textOf(responds[2]);
  if (responds && quote !== null) {
    header.respondsTo = { turn: responds[1].toLowerCase(), quote };
    return true;
  }
  const correction = CORRECTION.exec(line);
  const text = correction && textOf(correction[2]);
  if (correction && text !== null) {
    header.corrections.push({ turn: correction[1].toLowerCase(), text });
    return true;
  }
  if (!header.respondsTo) return false;
  const move = header.move === undefined ? MOVE.exec(line) : null;
  if (move) {
    header.move = move[1].toLowerCase();
    return true;
  }
  const restatement =
    header.restatement === undefined ? RESTATEMENT.exec(line) : null;
  if (restatement) {
    header.restatement = restatement[1];
    return true;
  }
  return false;
}

/** Whether a last line looks like a header line the reply was cut off in. */
function isCutOff(line: string, inHeader: boolean): boolean {
  const l = line.toLowerCase();
  if (/^responds_(t(o(:\s*(t(-.*)?)?)?)?)?$/.test(l)) return true;
  if (/^correction:\s*t-/.test(l)) return true;
  return (
    inHeader &&
    !!l &&
    ["responds_to:", "correction:", "move:", "restatement:"].some((key) =>
      key.startsWith(l),
    )
  );
}

function splitPart(text: string, cutOff: boolean) {
  const lines = text.split("\n");
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  const start = i;
  const header: UptakeHeader = { corrections: [], raw: "" };
  // A header in a code block: the fence opens it, and closes it if it is there.
  const fenced =
    FENCE.test(lines[i] ?? "") &&
    take({ corrections: [], raw: "" }, lines[i + 1] ?? "");
  if (fenced) i++;
  while (i < lines.length && take(header, lines[i].trim())) i++;
  if (fenced && FENCE.test(lines[i] ?? "")) i++;
  let end = i;
  if (cutOff && i === lines.length - 1 && isCutOff(lines[i].trim(), i > start))
    end = lines.length;
  if (end === start) return { rest: text, header: null, stray: hasStray(text) };
  header.raw = lines.slice(start, end).join("\n");
  if (fenced && i === start + 1)
    return { rest: text, header: null, stray: hasStray(text) };
  while (end < lines.length && !lines[end].trim()) end++;
  const rest = lines.slice(end).join("\n");
  return { rest, header: i > start ? header : null, stray: hasStray(rest) };
}

const FENCE = /^\s*```[\w-]*\s*$/;

const isStray = (line: string) => {
  const probe: UptakeHeader = { corrections: [], raw: "" };
  return (
    take(probe, line) && (!!probe.respondsTo || probe.corrections.length > 0)
  );
};
const hasStray = (text: string) => text.split("\n").some(isStray);

/** The text to read citations from: without exact-shape header lines. */
export function withoutStrayHeaders(text: string): string {
  return text
    .split("\n")
    .filter((line) => !isStray(line))
    .join("\n");
}

/**
 * Splits the headers off a reply's text parts, which are never joined: a reply has
 * several when it uses tools. `alreadyRead`: this reply's header was read before an
 * approval. `cutOff`: the reply was stopped or failed, so its last line may be partial.
 */
export function splitHeaders(
  parts: readonly string[],
  opts: { alreadyRead?: boolean; cutOff?: boolean } = {},
): SplitReply {
  let read = !!opts.alreadyRead;
  const out: SplitReply = {
    parts: [],
    header: null,
    repeated: false,
    stray: false,
  };
  parts.forEach((text, i) => {
    const last = i === parts.length - 1;
    const split = splitPart(text, !!opts.cutOff && last);
    out.parts.push(split.rest);
    if (split.stray) out.stray = true;
    if (!split.header) return;
    if (read) out.repeated = true;
    else out.header = split.header;
    read = true;
  });
  return out;
}

/**
 * A reply's parts as the page shows them while it streams (021 D3): the saved text has no
 * header, but the streamed copy does.
 */
export function hideHeaders<P extends { type: string }>(
  parts: readonly P[],
  streaming: boolean,
): P[] {
  const text = (p: P) => (p as P & { text?: string }).text ?? "";
  const bodies = splitHeaders(
    parts.filter((p) => p.type === "text").map(text),
    { cutOff: streaming },
  ).parts;
  let i = 0;
  return parts.map((p) =>
    p.type === "text" ? { ...p, text: bodies[i++] } : p,
  );
}
