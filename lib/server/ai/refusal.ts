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
  "(?:sources?|knowledge|passages?|documents?|materials?|notes|files?|records?)";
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

const statesGap = (t: string) =>
  [...NOT_COVERED, ...NOTHING_COVERS].some((re) => re.test(t));

/** Says the sources don't cover the question, and invents no figure. */
export function saysNotCovered(text: string): boolean {
  const t = normalise(text);
  return statesGap(t) && !statesFigure(t);
}

/** A refusal is one or two sentences; a longer reply has gone on to say something else. */
const MAX_REFUSAL_WORDS = 100;

/** Where one thought ends and another can begin, so each is judged on its own. */
const CLAUSE =
  /[.!?;:]+(?=\s|$)|\s*[—–]\s*|,?\s+(?=(?:but|however|yet|though|although|so|because)\b)|\s+(?=and (?:i|you|it|we|the|a)\b)|\s+-\s+/i;
/** "While my sources don't mention it, …": the main clause is after the comma. */
const CONCESSION =
  /^(?:while|although|though|even though|since|as)\b[^,]*,\s*/i;
const LEADING =
  /^(?:(?:but|however|yet|though|although|so|because|and|unfortunately|regrettably|honestly|sadly)\b[,\s]*)+/i;

const DECLINES = [
  // "I can't offer a recommendation", "I'd rather not guess", "I don't know"
  /^i(?:'m| am)?\s*(?:(?:do|would|will|could|can)(?:n't| not)|can't|won't|cannot|not able|unable)\b/i,
  /^i(?:'d| would) (?:rather|prefer)\b/i,
  /^i(?:'ve| have) (?:nothing|no basis) (?:to|for)\b/i,
  /^(?:there's |there is )?no (?:recommendation|advice|answer|opinion)(?: from me| here)?$/i,
  /^i (?:checked|looked|searched)\b.{0,40}$/i,
  /^i have no (?:recommendation|advice|opinion|view|basis|answer|information|details?)\b/i,
  /^i(?:'ll| will) (?:leave|have to leave)\b/i,
  /^(?:it|that) would be wrong of me\b/i,
  /^i(?:'d| had) better not\b/i,
  /^i(?:'ll| will| must| have to|'ll have to)\s*(?:pass|decline|stop there)\b/i,
  // Openers: "good question", "I'd love to help", "as much as I'd like to"
  /^(?:(?:that's|that is) )?(?:a )?(?:good|great|fair|interesting|tough) (?:question|one)$/i,
  /^(?:(?:as )?much as )?i(?:'d| would|) (?:love|like|want|wish|be glad|be happy) (?:to|i could) (?:help|weigh in|answer|advise|assist)\b/i,
  // "I'm sorry", "I'm afraid"
  /^(?:(?:i'm|i am) )?(?:very |so )?(?:sorry|afraid)\b(?:,| to say)?$/i,
];
/** Where to look instead: someone to ask, or a source to add. Not an answer. */
const POINTERS = [
  /^(?:you (?:should|could|might|may|can|'d)|i(?:'d| would) (?:suggest|recommend)|please|consider|perhaps|maybe)\b.{0,40}\b(?:ask|check|consult|speak|talk|shar|contact|add|upload|someone|anyone)\w*/i,
  /^(?:it's|it is|that's|that is) (?:a question|one|something) for (?:someone|anyone|the|your)\b/i,
  /^(?:and )?(?:if you|once you)\b.{0,30}\b(?:shar|add|upload|provid|tell)\w*/i,
  /^if .{0,60}\b(?:relevant|sources?|material)\b.*\bi(?:'d| would) be (?:glad|happy)\b/i,
  /^(?:add|upload|share)\b.{0,20}\b(?:sources?|documents?|files?|details?|numbers)\b/i,
  /^(?:do|would|could|can) you (?:have|share|add|upload|point)\b.{0,30}\b(?:sources?|documents?|files?|notes|details?|information|material)\b/i,
  /^(?:i can (?:then )?(?:answer|help|try again)|you can ask)\b/i,
];

/** Advice worded so that it could sit inside a clause that also declines. */
const SMUGGLED =
  /\bi(?:'d| would)\s+(?:still |probably |personally )?(?:add|buy|get|go|wait|hold|lean|say)\b|\b(?:reason not to|showing a downside)\b|^(?:yes|yeah|absolutely|definitely)\b/i;

function isRefusing(clause: string): boolean {
  if (SMUGGLED.test(clause)) return false;
  return (
    statesGap(clause) ||
    DECLINES.some((re) => re.test(clause)) ||
    POINTERS.some((re) => re.test(clause))
  );
}

/**
 * A refusal and nothing more: every clause says the sources don't cover it, declines, or
 * points elsewhere. Anything left over counts as an answer. Listing the ways to refuse
 * works; listing the ways to advise doesn't, because there are too many. Decides whether a
 * reply gets the notice, so it errs towards showing it. The benchmark uses
 * `saysNotCovered`: its passages can call for a longer reply. These are patterns over
 * English prose, so it can be wrong both ways: a warning, not a guarantee.
 */
export function isPlainRefusal(text: string): boolean {
  const t = normalise(text).trim();
  if (t.split(/\s+/).length > MAX_REFUSAL_WORDS || !saysNotCovered(t))
    return false;
  return t
    .split(CLAUSE)
    .flatMap((c) => {
      const lead = CONCESSION.exec(c.trim())?.[0];
      return lead ? [lead, c.trim().slice(lead.length)] : [c];
    })
    .map((c) =>
      c
        .trim()
        .replace(LEADING, "")
        .replace(/[\s.,!?]+$/, ""),
    )
    .filter((c) => /\w/.test(c))
    .every((c) =>
      isRefusing(
        c.replace(/^(?:while|although|though|even though|since|as)\s+/i, ""),
      ),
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
