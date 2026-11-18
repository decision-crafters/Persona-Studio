/**
 * Who speaks in a room round, and when a speaker's turn may start (002 FR-005, FR-005a,
 * FR-005b, FR-014; research R2, R5). Deterministic: a model never decides who speaks.
 */
export type TurnKind = "open" | "reply" | "close";
export type Slot = { personaId: string; turn: TurnKind };

/**
 * The round's speakers, fixed when it starts:
 * - every member (in member order), or only the members the owner named;
 * - a facilitator (when it is a member) opens and closes and doesn't also reply, even
 *   when not named; naming only the facilitator gives it a single reply.
 */
export function planSpeakers(input: {
  members: readonly string[];
  facilitatorId: string | null;
  addressed: readonly string[];
}): Slot[] {
  const { members, addressed } = input;
  const facilitator =
    input.facilitatorId && members.includes(input.facilitatorId)
      ? input.facilitatorId
      : null;
  const pool = addressed.length
    ? members.filter((m) => addressed.includes(m))
    : members;
  const replies: Slot[] = pool
    .filter((m) => m !== facilitator)
    .map((personaId) => ({ personaId, turn: "reply" }));
  if (!facilitator) return replies;
  if (!replies.length) return [{ personaId: facilitator, turn: "reply" }];
  return [
    { personaId: facilitator, turn: "open" },
    ...replies,
    { personaId: facilitator, turn: "close" },
  ];
}

/**
 * Whether slot `k` may start, given which slots have finished (a finished turn has a
 * saved reply with no approval still pending).
 * - Sequential rounds (in turn, discuss): every earlier slot has finished.
 * - Independent rounds: replies wait only for the facilitator's opening; the closing
 *   waits for every other slot.
 */
export function slotReady(input: {
  sequential: boolean;
  slots: readonly Slot[];
  k: number;
  finished: readonly boolean[];
}): boolean {
  const { sequential, slots, k, finished } = input;
  const before = (i: number) => finished.slice(0, i).every(Boolean);
  if (sequential) return before(k);
  const slot = slots[k];
  if (!slot) return false;
  if (slot.turn === "open") return true;
  if (slot.turn === "close") return before(k);
  return slots[0]?.turn === "open" ? !!finished[0] : true;
}
