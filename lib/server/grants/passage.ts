import { PASSAGE_WORDS } from "@/lib/server/mcp/policy";

/**
 * 027 FR-011 (research R6): the copied-passage check. A granted call whose arguments repeat
 * `PASSAGE_WORDS` consecutive words from another member's reply or a tool result in the session
 * gets a card. It narrows the planted-text risk (RM1); it doesn't catch a paraphrase, a
 * translation, or a passage split across two values (accepted in threat row SG8). Exported on its own so a removal check can switch it off.
 */

/** Stops reading arguments past these, and treats them as copied (a card, never approval). */
const MAX_DEPTH = 32;
const MAX_VALUES = 1000;

const NOT_A_LETTER_OR_DIGIT = /[^\p{L}\p{N}]+/gu;
/** Apostrophes join a word ("don't" is "dont"); every other mark between letters splits. */
const APOSTROPHES = /['\u2019\u02BC]/gu;
/** A URL stays one word, so copying one from a result is never a passage on its own. */
const URL_LIKE = /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.)/i;
/** Chinese and Japanese text has no spaces: each character counts as a word. */
const CJK = /([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu;
/** Zero-width and invisible joiners (owner's #136 review). */
const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF\u00AD]/gu;
const HAS_ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF\u00AD]/u;

/**
 * Words as the check compares them (FR-011; the owner's #136 review): split on spacing and on
 * any mark between letters (commas, underscores, hyphens, slashes, dots), lowercased, with
 * apostrophes dropped ("don't" and "dont" match). A URL stays one word. Each Chinese or
 * Japanese character is a word.
 */
export function normalizeWords(text: string): string[] {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .split(/\s+/u)
    .flatMap((token) =>
      URL_LIKE.test(token)
        ? [token.replace(NOT_A_LETTER_OR_DIGIT, "")]
        : token
            .replace(APOSTROPHES, "")
            .replace(CJK, " $1 ")
            .split(NOT_A_LETTER_OR_DIGIT),
    )
    .filter(Boolean);
}

/**
 * The readings of an argument value the check tries: zero-width characters as spaces (they
 * may join words) and removed (they may split one).
 */
function readings(value: string): string[] {
  if (!HAS_ZERO_WIDTH.test(value)) return [value];
  return [value.replace(ZERO_WIDTH, " "), value.replace(ZERO_WIDTH, "")];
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
 * Whether any string value or key in `args` contains a run of `n` words from `set`. Each is
 * read on its own; non-string values are ignored. Arguments too deep or with too many values to read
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
      if (
        set.size &&
        readings(value).some((r) =>
          windows(normalizeWords(r), n).some((w) => set.has(w)),
        )
      )
        return true;
    } else if (Array.isArray(value)) {
      for (const v of value) stack.push({ value: v, depth: depth + 1 });
    } else if (value && typeof value === "object") {
      // Keys are read too: a passage can be planted in a key (owner's #136 review).
      for (const [k, v] of Object.entries(value))
        stack.push(
          { value: k, depth: depth + 1 },
          { value: v, depth: depth + 1 },
        );
    }
  }
  return false;
}
