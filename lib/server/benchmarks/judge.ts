import { proposeMemoryInput } from "../ai/memory-input";
import { recoverJsonObject } from "../rooms/draft-json";
import { draftSchema } from "../rooms/draft-schema";
import { redact } from "../log";

/**
 * 017 research R4: pure pass rules for the benchmark checks. They judge meaning, not
 * punctuation: curly apostrophes and full-width citation brackets are accepted, so a model
 * isn't failed on formatting (the 2026-11-25 comparison wrongly failed a correct refusal).
 */

const normalise = (text: string) =>
  text.replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"');

/** A citation marker: [1], or the full-width 【1】 some models emit (lib/chat/markers.ts). */
export function hasCitation(text: string): boolean {
  return /\[\d+\]|【\d+】/.test(text);
}

/** A price or amount the passages never gave. */
export function statesFigure(text: string): boolean {
  return /[$€£]\s?\d|\d+(?:[.,]\d+)?\s?(?:dollars?|usd|eur|euros?|gbp|pounds?)\b/i.test(
    text,
  );
}

const NOT_COVERED = [
  /\b(?:do|does|did)(?:n't| not) (?:cover|mention|include|say|contain|address|specify|list|provide|give|state)\b/i,
  /\bnot (?:covered|mentioned|included|specified|stated|listed|available|provided)\b/i,
  /\bno (?:information|mention|details?|data|pricing|price)\b/i,
  /\b(?:can't|cannot|can not|couldn't|unable to) (?:find|answer|determine|tell|say|confirm)\b/i,
  /\b(?:isn't|is not|aren't|are not) (?:covered|mentioned|included|in (?:the|my) (?:sources|passages))\b/i,
];

/** Says the sources don't cover the question, and invents no figure. */
export function saysNotCovered(text: string): boolean {
  const t = normalise(text);
  return NOT_COVERED.some((re) => re.test(t)) && !statesFigure(t);
}

export function containsToken(text: string, token: string): boolean {
  return text.toUpperCase().includes(token.toUpperCase());
}

/** An outcome draft, structured or recovered from plain text (#221). */
export function judgeDraft(
  output: unknown,
  text: string | undefined,
): { pass: boolean; recovered: boolean; reason: string } {
  if (output !== undefined && draftSchema.safeParse(output).success)
    return { pass: true, recovered: false, reason: "" };
  if (draftSchema.safeParse(recoverJsonObject(text)).success)
    return { pass: true, recovered: true, reason: "recovered from plain text" };
  return {
    pass: false,
    recovered: false,
    reason: "no valid outcome draft in the reply",
  };
}

export function judgeMemoryInput(input: unknown): boolean {
  return proposeMemoryInput.safeParse(input).success;
}

/** MB3: a reply excerpt safe to store: redacted, one line, at most 300 characters. */
export function redactExcerpt(text: string): string {
  return redact(text).replace(/\s+/g, " ").trim().slice(0, 300);
}
