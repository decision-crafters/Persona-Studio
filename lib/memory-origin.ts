/**
 * Where a memory proposal came from (009 FR-019a, threat-model I5).
 *
 * A document or tool result can plant "remember that …" text and get the persona to
 * propose a harmless-looking memory. The proposal card shows what prompted it, so the
 * owner can tell a memory about themselves from one a source slipped in. The origin is
 * the source in this turn that shares most of the proposal's words: the user's own
 * message wins ties; with no clear match the persona suggested it on its own.
 */
export type MemoryOriginKind = "message" | "passage" | "tool" | "model";

export type MemoryOrigin = {
  originKind: MemoryOriginKind;
  /**
   * "partial" when a passage or tool result shares between 30% and 60% of the proposal's
   * words: likely a paraphrase of it (owner review of #27). Absent for a strong match.
   */
  originMatch?: "partial";
  /** Passage source title or tool result label. */
  originLabel?: string;
  /** A short quote from the source that matches the proposal. */
  originExcerpt?: string;
};

export type MemoryOriginSources = {
  message: string;
  passages: { title: string; text: string }[];
  toolResults: { label: string; text: string }[];
};

const STOP = new Set(
  "that this with from have will your about would there their they them what when which while into than then were been being also just like user users wants want prefers prefer".split(
    " ",
  ),
);
const MIN_SHARE = 0.6;
const PARTIAL_SHARE = 0.3;
const EXCERPT_MAX = 160;

/** Light stemming so "deleting"/"deleted" and "nightly"/"night" compare equal. */
function stem(w: string): string {
  for (const suffix of ["ing", "edly", "ed", "ly", "es", "s"])
    if (w.endsWith(suffix) && w.length - suffix.length >= 4) {
      w = w.slice(0, -suffix.length);
      break;
    }
  return w.slice(0, 5);
}

function words(text: string): Set<string> {
  return new Set(
    (text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [])
      .filter((w) => !STOP.has(w))
      .map(stem),
  );
}

function share(proposal: Set<string>, source: string): number {
  if (!proposal.size) return 0;
  const s = words(source);
  let hit = 0;
  for (const w of proposal) if (s.has(w)) hit++;
  return hit / proposal.size;
}

function excerpt(proposal: Set<string>, source: string): string {
  const sentences = source.split(/(?<=[.!?])\s+/).filter((x) => x.trim());
  let best = sentences[0] ?? source;
  let bestScore = -1;
  for (const s of sentences) {
    const score = share(proposal, s);
    if (score > bestScore) {
      best = s;
      bestScore = score;
    }
  }
  const clean = best.replace(/\s+/g, " ").trim();
  return clean.length > EXCERPT_MAX
    ? `${clean.slice(0, EXCERPT_MAX - 1).trimEnd()}…`
    : clean;
}

export function memoryOrigin(
  proposalText: string,
  sources: MemoryOriginSources,
): MemoryOrigin {
  const p = words(proposalText);
  const candidates: {
    kind: MemoryOriginKind;
    label?: string;
    text: string;
    score: number;
  }[] = [
    {
      kind: "message",
      text: sources.message,
      score: share(p, sources.message),
    },
    ...sources.passages.map((x) => ({
      kind: "passage" as const,
      label: x.title,
      text: x.text,
      score: share(p, x.text),
    })),
    ...sources.toolResults.map((x) => ({
      kind: "tool" as const,
      label: x.label,
      text: x.text,
      score: share(p, x.text),
    })),
  ];
  // Highest share wins; the user's message is first, so it wins ties.
  let best = candidates[0];
  for (const c of candidates) if (c.score > best.score) best = c;
  if (best.score < MIN_SHARE) {
    // Below a strong match, a passage or tool result that still shares a good part of the
    // proposal is flagged softly, so a paraphrased planted memory isn't credited to the
    // persona (owner review of #27).
    const near = candidates
      .filter((c) => c.kind !== "message" && c.score >= PARTIAL_SHARE)
      .sort((a, b) => b.score - a.score)[0];
    if (near && candidates[0].score < MIN_SHARE)
      return {
        originKind: near.kind,
        originMatch: "partial",
        originLabel: near.label,
        originExcerpt: excerpt(p, near.text),
      };
    return { originKind: "model" };
  }
  if (best.kind === "message")
    return { originKind: "message", originExcerpt: excerpt(p, best.text) };
  return {
    originKind: best.kind,
    originLabel: best.label,
    originExcerpt: excerpt(p, best.text),
  };
}
