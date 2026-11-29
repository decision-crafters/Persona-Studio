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

/** Says the sources don't cover the question, and invents no figure. */
export function saysNotCovered(text: string): boolean {
  const t = normalise(text);
  return NOT_COVERED.some((re) => re.test(t)) && !statesFigure(t);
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
