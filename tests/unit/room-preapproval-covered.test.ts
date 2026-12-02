import { describe, expect, test } from "vitest";
import {
  coveredTurn,
  type CoverableRound,
} from "@/lib/server/rooms/preapproval-rules";

/**
 * 022 T006 (FR-003, FR-015, research R3): only turns of an independent message round the
 * owner started, still running, and only turns that can't see another member's reply from
 * this round. With a facilitator opening, only its opening; never a closing. Decided from the
 * round as stored when it started, never from the room now.
 */
const members = [
  { personaId: "a", turn: "reply" as const },
  { personaId: "b", turn: "reply" as const },
];
const round = (over: Partial<CoverableRound> = {}): CoverableRound => ({
  kind: "message",
  style: "independent",
  runId: null,
  status: "running",
  speakers: members,
  ...over,
});

describe("coveredTurn", () => {
  test("no facilitator: every member's reply is covered", () => {
    expect(coveredTurn(round(), "reply")).toBe(true);
  });

  test("a facilitator opened: only its opening is covered", () => {
    const r = round({
      speakers: [
        { personaId: "f", turn: "open" },
        ...members,
        { personaId: "f", turn: "close" },
      ],
    });
    expect(coveredTurn(r, "open")).toBe(true);
    expect(coveredTurn(r, "reply")).toBe(false);
    expect(coveredTurn(r, "close")).toBe(false);
  });

  test("a closing is never covered, even with no opening", () => {
    const r = round({
      speakers: [...members, { personaId: "f", turn: "close" }],
    });
    expect(coveredTurn(r, "close")).toBe(false);
    expect(coveredTurn(r, "reply")).toBe(true);
  });

  test("Discuss, in-turn, a run's rounds and finished rounds aren't covered", () => {
    expect(coveredTurn(round({ kind: "discuss" }), "reply")).toBe(false);
    expect(coveredTurn(round({ style: "in_turn" }), "reply")).toBe(false);
    expect(coveredTurn(round({ runId: "run-1" }), "reply")).toBe(false);
    expect(coveredTurn(round({ status: "complete" }), "reply")).toBe(false);
    expect(coveredTurn(round({ status: "stopped" }), "reply")).toBe(false);
  });
});
