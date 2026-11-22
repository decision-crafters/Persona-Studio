import { planSpeakers, type Slot } from "../speakers";
import type { RunLimits } from "./limits";

/**
 * A room run's control rules (003 FR-004–FR-009, FR-019; research R3, R6, R7). Pure and
 * deterministic: a model never decides who speaks or when a run ends.
 */
export type RunEndReason =
  | "goal_met"
  | "round_limit"
  | "time_limit"
  | "token_limit"
  | "stopped"
  | "expired"
  | "failed"
  | "too_few_members"
  | "rooms_off";

export type RunState = {
  limits: RunLimits;
  roundsDone: number;
  tokensUsed: number;
  /** Time the run has been active; pauses for an approval or typing aren't in it (R7). */
  activeMs: number;
  memberCount: number;
  stopRequested: boolean;
  /** FR-022: Rooms is still on for the owner; turning it off ends the run. */
  roomsOn: boolean;
  /** The facilitator's closing turn called report_goal_met in the last round (R6). */
  goalMet: boolean;
  /** Every turn in the last round failed. */
  lastRoundAllFailed: boolean;
};

/**
 * Whether the run goes on, checked before each round and each turn. The owner's stop
 * comes first, then too few members, the goal, a failed round, then the limits.
 */
export function nextStep(
  s: RunState,
): { continue: true } | { continue: false; reason: RunEndReason } {
  const end = (reason: RunEndReason) => ({ continue: false as const, reason });
  if (s.stopRequested) return end("stopped");
  if (!s.roomsOn) return end("rooms_off");
  if (s.memberCount < 2) return end("too_few_members");
  if (s.goalMet) return end("goal_met");
  if (s.lastRoundAllFailed) return end("failed");
  if (s.roundsDone >= s.limits.rounds) return end("round_limit");
  if (s.tokensUsed >= s.limits.tokens) return end("token_limit");
  if (s.activeMs >= s.limits.minutes * 60_000) return end("time_limit");
  return { continue: true };
}

export type RoundPlan = {
  /** 002's round kind: the first round answers the goal; later ones discuss it. */
  kind: "message" | "discuss";
  /** Independent first (members don't see each other's same-round replies), then in turn. */
  style: "independent" | "in_turn";
  slots: Slot[];
  /** The facilitator's closing slot, the only one offered report_goal_met, or null. */
  goalMetSlot: number | null;
};

/**
 * Round `position` (1-based) of a run: round 1 is an independent round, so members give
 * separate views; later rounds are discuss rounds in member order, each turn seeing the
 * earlier replies. Speakers come from 002's planSpeakers (a facilitator opens and closes).
 */
export function roundPlan(input: {
  position: number;
  members: readonly string[];
  facilitatorId: string | null;
}): RoundPlan {
  const slots = planSpeakers({
    members: input.members,
    facilitatorId: input.facilitatorId,
    addressed: [],
  });
  const last = slots.length - 1;
  return {
    kind: input.position === 1 ? "message" : "discuss",
    style: input.position === 1 ? "independent" : "in_turn",
    slots,
    goalMetSlot: slots[last]?.turn === "close" ? last : null,
  };
}
