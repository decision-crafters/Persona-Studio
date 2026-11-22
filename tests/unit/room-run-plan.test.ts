import { describe, expect, it } from "vitest";
import {
  nextStep,
  roundPlan,
  type RunState,
} from "@/lib/server/rooms/runs/plan";

/**
 * 003 T002 (FR-004–FR-009, FR-019; research R3, R6, R7): what a run's next round looks
 * like, and whether the run goes on. Pure; a model never decides who speaks or when a run
 * ends.
 */
const A = "persona-a";
const B = "persona-b";
const F = "persona-f";

const state = (over: Partial<RunState> = {}): RunState => ({
  limits: { rounds: 6, minutes: 30, tokens: 200_000 },
  roundsDone: 0,
  tokensUsed: 0,
  activeMs: 0,
  memberCount: 3,
  stopRequested: false,
  roomsOn: true,
  goalMet: false,
  lastRoundAllFailed: false,
  ...over,
});

describe("nextStep", () => {
  it("goes on while within every limit", () => {
    expect(nextStep(state())).toEqual({ continue: true });
  });

  it.each([
    [{ stopRequested: true }, "stopped"],
    [{ roomsOn: false }, "rooms_off"],
    [{ memberCount: 1 }, "too_few_members"],
    [{ goalMet: true }, "goal_met"],
    [{ lastRoundAllFailed: true }, "failed"],
    [{ roundsDone: 6 }, "round_limit"],
    [{ tokensUsed: 200_000 }, "token_limit"],
    [{ activeMs: 30 * 60_000 }, "time_limit"],
  ] as const)("ends on %o as %s", (over, reason) => {
    expect(nextStep(state(over))).toEqual({ continue: false, reason });
  });

  it("puts the owner's stop first, then members, then the goal, then failures, then limits", () => {
    expect(
      nextStep(
        state({
          stopRequested: true,
          memberCount: 1,
          goalMet: true,
          roundsDone: 6,
        }),
      ),
    ).toEqual({ continue: false, reason: "stopped" });
    expect(
      nextStep(state({ memberCount: 1, goalMet: true, roundsDone: 6 })),
    ).toEqual({ continue: false, reason: "too_few_members" });
    expect(nextStep(state({ goalMet: true, roundsDone: 6 }))).toEqual({
      continue: false,
      reason: "goal_met",
    });
  });

  it("counts only active time: time paused for an approval or typing isn't in activeMs (R7)", () => {
    // A run that waited a day for approval has spent only its active minutes.
    expect(nextStep(state({ activeMs: 29 * 60_000 }))).toEqual({
      continue: true,
    });
  });
});

describe("roundPlan", () => {
  it("round 1 is an independent round: replies run side by side after the opening", () => {
    const p = roundPlan({ position: 1, members: [F, A, B], facilitatorId: F });
    expect(p).toMatchObject({ kind: "message", style: "independent" });
    expect(p.slots).toEqual([
      { personaId: F, turn: "open" },
      { personaId: A, turn: "reply" },
      { personaId: B, turn: "reply" },
      { personaId: F, turn: "close" },
    ]);
  });

  it("later rounds are discuss rounds in member order, each seeing the earlier replies", () => {
    const p = roundPlan({ position: 2, members: [A, B], facilitatorId: null });
    expect(p).toMatchObject({ kind: "discuss", style: "in_turn" });
    expect(p.slots.map((s) => s.personaId)).toEqual([A, B]);
  });

  it("only the facilitator's closing slot is offered report_goal_met", () => {
    const withF = roundPlan({
      position: 3,
      members: [A, F, B],
      facilitatorId: F,
    });
    expect(withF.goalMetSlot).toBe(withF.slots.length - 1);
    expect(withF.slots[withF.goalMetSlot!]).toEqual({
      personaId: F,
      turn: "close",
    });
    expect(
      roundPlan({ position: 1, members: [A, B], facilitatorId: null })
        .goalMetSlot,
    ).toBeNull();
    // A facilitator who isn't a member doesn't speak, so nobody is offered it.
    expect(
      roundPlan({ position: 1, members: [A, B], facilitatorId: F }).goalMetSlot,
    ).toBeNull();
  });
});
