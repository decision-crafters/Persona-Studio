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
const EXCERPT_MAX = 160;

function words(text: string): Set<string> {
  return new Set(
    (text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).filter(
      (w) => !STOP.has(w),
    ),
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
  if (best.score < MIN_SHARE) return { originKind: "model" };
  if (best.kind === "message")
    return { originKind: "message", originExcerpt: excerpt(p, best.text) };
  return {
    originKind: best.kind,
    originLabel: best.label,
    originExcerpt: excerpt(p, best.text),
  };
}
