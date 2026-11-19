/**
 * Verbatim quote check for take_note (007 T025, research R7). A quote is accepted only if
 * it appears in the captured page text, ignoring differences in whitespace (runs of spaces,
 * tabs and line breaks count as one space). The offset points into the original snapshot.
 */
export const QUOTE_MAX = 1200;
export const NOTE_MAX = 500;

export type QuoteCheck =
  | { ok: true; offset: number }
  | { ok: false; reason: "empty" | "too_long" | "not_found" };

/** The text with whitespace collapsed, and for each kept character its original index. */
function collapse(text: string): { s: string; index: number[] } {
  let s = "";
  const index: number[] = [];
  let inSpace = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (/\s/.test(c)) {
      if (!inSpace && s.length) {
        s += " ";
        index.push(i);
      }
      inSpace = true;
    } else {
      s += c;
      index.push(i);
      inSpace = false;
    }
  }
  return { s: s.trimEnd(), index };
}

export function verifyQuote(snapshot: string, quote: string): QuoteCheck {
  const q = collapse(quote).s;
  if (!q) return { ok: false, reason: "empty" };
  if (quote.trim().length > QUOTE_MAX) return { ok: false, reason: "too_long" };
  const page = collapse(snapshot);
  const at = page.s.indexOf(q);
  if (at < 0) return { ok: false, reason: "not_found" };
  return { ok: true, offset: page.index[at] };
}

export function checkNote(note: string | null | undefined): boolean {
  return !note || note.length <= NOTE_MAX;
}
