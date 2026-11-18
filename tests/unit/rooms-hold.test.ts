import { describe, expect, it } from "vitest";
import { holdReason, pickJudgedFrom } from "@/lib/server/rooms/outcome-rules";

/**
 * 002 T036 (FR-019, research R2): a draft outcome is held (HOLD) when the members
 * disagree or the drafter isn't confident, and agreement is judged from the members'
 * independent replies when the room has any (later discussion tends to erase
 * disagreement without resolving it).
 */
describe("holdReason", () => {
  it("holds a disagreement, an unclear agreement, or low confidence", () => {
    expect(holdReason({ agreement: "agree", confidence: "high" })).toBeNull();
    expect(holdReason({ agreement: "agree", confidence: "medium" })).toBeNull();
    expect(holdReason({ agreement: "disagree", confidence: "high" })).toMatch(
      /disagree/i,
    );
    expect(holdReason({ agreement: "unclear", confidence: "high" })).toMatch(
      /unclear/i,
    );
    expect(holdReason({ agreement: "agree", confidence: "low" })).toMatch(
      /confiden/i,
    );
  });
});

const round = (
  id: string,
  kind: "message" | "discuss",
  style: "independent" | "in_turn",
) => ({ id, kind, style });
const reply = (id: string, roundId: string) => ({
  id,
  role: "assistant" as const,
  roomRoundId: roundId,
});

describe("pickJudgedFrom", () => {
  it("uses the latest independent round's replies, not a later discussion", () => {
    const rounds = [
      round("r1", "message", "independent"),
      round("r2", "discuss", "in_turn"),
    ];
    const rows = [
      reply("a1", "r1"),
      reply("b1", "r1"),
      reply("a2", "r2"),
      reply("b2", "r2"),
    ];
    expect(pickJudgedFrom(rounds, rows)).toEqual({
      ids: ["a1", "b1"],
      independent: true,
    });
  });

  it("falls back to the latest round with replies when none was independent", () => {
    const rounds = [
      round("r1", "message", "in_turn"),
      round("r2", "message", "in_turn"),
      round("r3", "message", "in_turn"),
    ];
    const rows = [reply("a1", "r1"), reply("a2", "r2")];
    expect(pickJudgedFrom(rounds, rows)).toEqual({
      ids: ["a2"],
      independent: false,
    });
  });

  it("skips an independent round with no replies", () => {
    const rounds = [
      round("r1", "message", "independent"),
      round("r2", "message", "independent"),
    ];
    const rows = [reply("a1", "r1")];
    expect(pickJudgedFrom(rounds, rows).ids).toEqual(["a1"]);
  });

  it("is empty when the room has no replies", () => {
    expect(pickJudgedFrom([round("r1", "message", "independent")], [])).toEqual(
      {
        ids: [],
        independent: false,
      },
    );
  });
});
