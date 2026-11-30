import type { PersonaMessageMetadata } from "./types";

const CLOSERS = new Set([..."\"'”’)]*_`"]);

/** A line that only asks: it ends with a question, and nothing in it ends a statement. */
function asks(line: string): boolean {
  let end = line.length;
  while (end > 0 && CLOSERS.has(line[end - 1])) end--;
  let start = end;
  while (start > 0 && "?!".includes(line[start - 1])) start--;
  if (!line.slice(start, end).includes("?")) return false;
  const body = line.slice(0, start).replace(/^(?:[-*+>]|\d+[.)])\s+/, "");
  return !/[!;…]|\.(?!\d)/.test(body);
}

/**
 * Whether every sentence of a reply is a question (021 FR-019). Plain punctuation, so it
 * errs towards "no": an abbreviation or a lead-in line is enough to say it isn't.
 */
export function asksOnly(text: string): boolean {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.length > 0 && lines.every(asks);
}

/**
 * #18: a finished reply that answered a question its persona's knowledge doesn't cover,
 * instead of saying so. The page marks it above the text, as well as in the footer.
 * 021 FR-019: not above a recorded, supported clarify or challenge that only asks; the
 * footer still says it isn't grounded.
 */
export function showsUncoveredNotice(
  meta: Pick<
    PersonaMessageMetadata,
    "grounded" | "status" | "refusal" | "uptake"
  >,
  text = "",
): boolean {
  if (meta.status !== "complete" || meta.grounded || meta.refusal !== false)
    return false;
  const { uptake } = meta;
  const asking =
    !!uptake?.supported &&
    (uptake.move === "clarify" || uptake.move === "challenge") &&
    asksOnly(text);
  return !asking;
}
