/**
 * Deterministic checks on a reply's text (#18; 017 research R4). They judge meaning, not
 * punctuation: curly apostrophes are accepted. Used by the benchmark judge and, after each
 * persona turn, to flag a reply that gives an answer its knowledge doesn't support.
 */

export const normalise = (text: string) =>
  text.replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"');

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

/** What a persona answers from, however it names it. */
const EVIDENCE =
  "(?:sources?|references?|knowledge|passages?|documents?|materials?|notes|files?|records?)";
const COVERS =
  "(?:covers?|mentions?|includes?|address(?:es)?|touch(?:es)?|speaks?|says?|discuss(?:es)?|answers?|relates?|extends?|contains?|helps?)";

/** Other ways to say the sources don't cover it (#18 follow-up). */
const NOTHING_COVERS = [
  // "nothing in my sources covers…", "none of the passages address…", "nothing I have…"
  new RegExp(
    `\\b(?:nothing|none|no)\\b[^.!?]{0,20}\\b(?:${EVIDENCE}|i have|i know|i've been given|i was given)\\b[^.!?]{0,30}\\b(?:${COVERS}|about|on)\\b`,
    "i",
  ),
  // "there's nothing about this in my sources"
  new RegExp(`\\bnothing\\b[^.!?]{0,40}\\bin (?:my|the) ${EVIDENCE}\\b`, "i"),
  new RegExp(
    `\\b(?:none|neither) of (?:them|these|those|it) ${COVERS}\\b`,
    "i",
  ),
  // "I have nothing on…", "my notes say nothing about…"
  new RegExp(
    `\\b(?:i|${EVIDENCE}) (?:have|has|had|say|says|contains?|offers?) nothing (?:in (?:my|the) ${EVIDENCE} )?(?:on|about)\\b`,
    "i",
  ),
  // "my sources cover gardening, not cafes"
  new RegExp(`\\b${EVIDENCE} ${COVERS} [^.!?]{0,40}, not \\w`, "i"),
  new RegExp(`\\bi have no ${EVIDENCE}\\b`, "i"),
  new RegExp(
    `\\bi (?:do not|don't) have (?:anything|any)\\b[^.!?]{0,40}\\b(?:${EVIDENCE}|about|on)\\b`,
    "i",
  ),
  new RegExp(
    `\\b${EVIDENCE} (?:(?:do|does)(?:n't| not) ${COVERS}|(?:is|are) (?:silent|empty))\\b`,
    "i",
  ),
  new RegExp(
    `(?:\\b(?:is|are) not|\\w's not|\\b(?:isn't|aren't))\\b[^.!?]{0,30}\\b(?:(?:my|the) ${EVIDENCE}|i've been given|i was given)\\b`,
    "i",
  ),
  new RegExp(
    `\\b(?:outside|beyond) (?:of )?(?:(?:my|the|what my) ${EVIDENCE}|what i (?:know|have))\\b`,
    "i",
  ),
];

/**
 * Says the sources don't cover the question, and invents no figure. A persona may say so at
 * length and in character, so the rest of the reply isn't judged: advice that follows a
 * stated gap passes. Rules over each clause were tried and flagged most real refusals (#18,
 * fix-3.md).
 */
export function saysNotCovered(text: string): boolean {
  const t = normalise(text);
  return (
    [...NOT_COVERED, ...NOTHING_COVERS].some((re) => re.test(t)) &&
    !statesFigure(t)
  );
}

const ASKING =
  /^(?:should|shall|what|how|why|when|where|who|whom|which|can|could|would|will|is|are|was|were|do|does|did|tell|explain|recommend|suggest|advise|give|list|describe|compare|help|please)\b/i;

/**
 * The owner's message asks for something (a question or a request), as opposed to telling
 * the persona something, such as a preference or a greeting, which isn't a refusal case.
 */
export function asksSomething(text: string): boolean {
  const t = normalise(text).trim();
  return t.includes("?") || ASKING.test(t);
}
