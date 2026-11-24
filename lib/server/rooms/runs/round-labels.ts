/**
 * 003 US5 (#203): where a run's round labels go in the room. A round is labelled once, at
 * its first message, even when the owner's message lands in the middle of the round.
 */
export function firstOfRunRounds(
  roundIds: readonly (string | undefined)[],
  isRunRound: (roundId: string) => boolean,
): Set<number> {
  const seen = new Set<string>();
  const first = new Set<number>();
  roundIds.forEach((id, i) => {
    if (!id || !isRunRound(id) || seen.has(id)) return;
    seen.add(id);
    first.add(i);
  });
  return first;
}

/** "round N of M": M is the run's round limit, during the run and after it (#203). */
export function runRoundOf(position: number, roundLimit: number | undefined) {
  return roundLimit ? `${position} of ${roundLimit}` : `${position}`;
}
