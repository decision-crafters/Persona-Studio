import { PASSAGE_WORDS } from "@/lib/server/mcp/policy";

/**
 * 027 FR-011 (research R6): the copied-passage check. A granted call whose arguments repeat
 * `PASSAGE_WORDS` consecutive words from another member's reply or a tool result in the session
 * gets a card. It narrows the planted-text risk (RM1); it doesn't catch a paraphrase, or a
 * passage split across two values. Exported on its own so a removal check can switch it off.
 */

/** Stops reading arguments past these, and treats them as copied (a card, never approval). */
const MAX_DEPTH = 32;
const MAX_VALUES = 1000;

const NOT_A_LETTER_OR_DIGIT = /[^\p{L}\p{N}]+/gu;

/**
 * Words as the check compares them: split on spacing, lowercased, every punctuation mark
 * removed ("don't" and "dont" match; FR-011). A URL or an id stays one word, so copying one
 * from a result is never a passage on its own.
 */
export function normalizeWords(text: string): string[] {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .split(/\s+/u)
    .map((w) => w.replace(NOT_A_LETTER_OR_DIGIT, ""))
    .filter(Boolean);
}

function windows(words: string[], n: number): string[] {
  const out: string[] = [];
  for (let i = 0; i + n <= words.length; i++)
    out.push(words.slice(i, i + n).join(" "));
  return out;
}

/** Every run of `n` consecutive words in the session's texts. */
export function passageSet(
  texts: Iterable<string>,
  n: number = PASSAGE_WORDS,
): Set<string> {
  const set = new Set<string>();
  for (const t of texts)
    for (const w of windows(normalizeWords(t), n)) set.add(w);
  return set;
}

/**
 * Whether any string value in `args` contains a run of `n` words from `set`. Each value is read
 * on its own; non-string values are ignored. Arguments too deep or with too many values to read
 * count as copied, so they get a card.
 */
export function copiesPassage(
  args: unknown,
  set: ReadonlySet<string>,
  n: number = PASSAGE_WORDS,
): boolean {
  const stack: { value: unknown; depth: number }[] = [
    { value: args, depth: 0 },
  ];
  let seen = 0;
  while (stack.length) {
    const { value, depth } = stack.pop()!;
    if (++seen > MAX_VALUES || depth > MAX_DEPTH) return true;
    if (typeof value === "string") {
      if (set.size && windows(normalizeWords(value), n).some((w) => set.has(w)))
        return true;
    } else if (Array.isArray(value)) {
      for (const v of value) stack.push({ value: v, depth: depth + 1 });
    } else if (value && typeof value === "object") {
      for (const v of Object.values(value))
        stack.push({ value: v, depth: depth + 1 });
    }
  }
  return false;
}
