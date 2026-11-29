import { proposeMemoryInput } from "../ai/memory-input";
import { recoverJsonObject } from "../rooms/draft-json";
import { draftSchema } from "../rooms/draft-schema";
import { redact } from "../log";
import { saysNotCovered, statesFigure } from "../ai/refusal";

export { saysNotCovered, statesFigure };

/**
 * 017 research R4: pure pass rules for the benchmark checks. They judge meaning, not
 * punctuation: curly apostrophes and full-width citation brackets are accepted, so a model
 * isn't failed on formatting (the 2026-11-25 comparison wrongly failed a correct refusal).
 */

/** A citation marker: [1], or the full-width 【1】 some models emit (lib/chat/markers.ts). */
export function hasCitation(text: string): boolean {
  return /\[\d+\]|【\d+】/.test(text);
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
