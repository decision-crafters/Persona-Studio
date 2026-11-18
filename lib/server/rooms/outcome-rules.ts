/**
 * The rules behind HOLD (002 FR-019; research R2). Pure, so they are unit-tested apart.
 *
 * - A draft is held when the members disagree, when their agreement is unclear, or when
 *   the drafter reports low confidence; the owner must record a resolution to accept it.
 * - Agreement is judged from the latest independent round's replies when the room has
 *   one: discussion tends to erase disagreement without resolving it (research R1), so
 *   the independent answers are the honest signal.
 */
export type Agreement = "agree" | "disagree" | "unclear";
export type Confidence = "high" | "medium" | "low";

export function holdReason(input: {
  agreement: Agreement;
  confidence: Confidence;
}): string | null {
  if (input.agreement === "disagree")
    return "The members disagree on the conclusion.";
  if (input.agreement === "unclear")
    return "It's unclear whether the members agree.";
  if (input.confidence === "low")
    return "The drafter isn't confident in this conclusion.";
  return null;
}

type RoundInfo = {
  id: string;
  kind: "message" | "discuss";
  style: "independent" | "in_turn";
};
type ReplyInfo = { id: string; role: string; roomRoundId?: string | null };

/** The member replies agreement is judged from (rounds oldest first). */
export function pickJudgedFrom(
  rounds: readonly RoundInfo[],
  rows: readonly ReplyInfo[],
): { ids: string[]; independent: boolean } {
  const repliesOf = (roundId: string) =>
    rows
      .filter((r) => r.role === "assistant" && r.roomRoundId === roundId)
      .map((r) => r.id);
  for (const round of [...rounds].reverse())
    if (round.kind === "message" && round.style === "independent") {
      const ids = repliesOf(round.id);
      if (ids.length) return { ids, independent: true };
    }
  for (const round of [...rounds].reverse()) {
    const ids = repliesOf(round.id);
    if (ids.length) return { ids, independent: false };
  }
  return { ids: [], independent: false };
}
