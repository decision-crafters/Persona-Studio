import { describe, expect, it } from "vitest";
import {
  pendingRestatements,
  sequenceRoundIds,
  uptakeDue,
  uptakeState,
  type SequenceReply,
} from "@/lib/server/rooms/uptake";

/** 021 T004 (data-model "Derived"; FR-002, FR-010, FR-011). */
const r = (id: string, kind: "message" | "discuss") => ({ id, kind });

describe("sequenceRoundIds", () => {
  const rounds = [
    r("m1", "message"),
    r("d1", "discuss"),
    r("d2", "discuss"),
    r("run1", "message"),
    r("run2", "discuss"),
    r("run3", "discuss"),
    r("m2", "message"),
  ];
  it.each([
    ["m1", ["m1", "d1", "d2"]],
    ["d2", ["m1", "d1", "d2"]],
    // A message added during a run starts no round, so a run is one sequence.
    ["run3", ["run1", "run2", "run3"]],
    ["m2", ["m2"]],
    ["gone", []],
  ])("%s", (id, want) => {
    expect([...sequenceRoundIds(rounds, id)]).toEqual(want);
  });
  it("starts at the first round when no message round is left", () => {
    expect([...sequenceRoundIds([r("d1", "discuss")], "d1")]).toEqual(["d1"]);
  });
});

describe("uptakeDue", () => {
  const base = {
    uptake: true,
    kind: "discuss" as const,
    style: "in_turn" as const,
    turn: "reply" as const,
    visible: 1,
  };
  it.each([
    ["discuss reply", {}, true],
    ["discuss close", { turn: "close" }, true],
    ["discuss open", { turn: "open" }, false],
    ["in-turn owner round, second speaker", { kind: "message" }, true],
    ["in-turn owner round, first", { kind: "message", visible: 0 }, false],
    [
      "independent owner or run round 1",
      { kind: "message", style: "independent" },
      false,
    ],
    [
      "independent closing turn",
      { kind: "message", style: "independent", turn: "close" },
      false,
    ],
    [
      "a discuss round is sequential whatever its style",
      { style: "independent" },
      true,
    ],
    ["nothing to take up", { visible: 0 }, false],
    ["setting off", { uptake: false }, false],
  ])("%s", (_n, over, want) => {
    expect(uptakeDue({ ...base, ...(over as object) })).toBe(want);
  });
});

const reply = (
  messageId: string,
  authorId: string,
  o: Partial<SequenceReply> = {},
): SequenceReply => ({ messageId, authorId, completed: true, ...o });
const took = (target: string) => ({ uptake: { messageId: target } });

describe("uptakeState", () => {
  const a1 = reply("a1", "ann");
  const b1 = reply("b1", "ben", took("a1"));
  const state = (...later: SequenceReply[]) =>
    uptakeState("b1", [a1, b1, ...later]);
  const fix = { corrections: [{ messageId: "b1", text: "I meant Y" }] };

  it.each<[string, SequenceReply[], string]>([
    ["no later reply", [], "unconfirmed"],
    [
      "another member's reply",
      [reply("c1", "cy", { restatementsShown: ["b1"] })],
      "unconfirmed",
    ],
    ["the author wasn't shown it", [reply("a2", "ann")], "unconfirmed"],
    [
      "shown another",
      [reply("a2", "ann", { restatementsShown: ["x"] })],
      "unconfirmed",
    ],
    [
      "failed or stopped",
      [
        reply("a2", "ann", {
          completed: false,
          restatementsShown: ["b1"],
          ...fix,
        }),
      ],
      "unconfirmed",
    ],
    [
      "let stand",
      [reply("a2", "ann", { restatementsShown: ["b1"] })],
      "uncorrected",
    ],
    [
      "corrected",
      [reply("a2", "ann", { restatementsShown: ["b1"], ...fix })],
      "corrected",
    ],
    [
      "unread",
      [
        reply("a2", "ann", {
          restatementsShown: ["b1"],
          correctionsUnread: ["b1"],
        }),
      ],
      "unconfirmed",
    ],
    [
      "another unread",
      [
        reply("a2", "ann", {
          restatementsShown: ["b1"],
          correctionsUnread: ["x"],
        }),
      ],
      "uncorrected",
    ],
    [
      "all unread",
      [
        reply("a2", "ann", {
          restatementsShown: ["b1"],
          correctionsUnread: "all",
        }),
      ],
      "unconfirmed",
    ],
    [
      "all unread but this one valid",
      [
        reply("a2", "ann", {
          restatementsShown: ["b1"],
          correctionsUnread: "all",
          ...fix,
        }),
      ],
      "corrected",
    ],
    [
      "a failed reply, then a completed one",
      [
        reply("a2", "ann", { completed: false, restatementsShown: ["b1"] }),
        reply("a3", "ann", { restatementsShown: ["b1"] }),
      ],
      "uncorrected",
    ],
    [
      "a later correction changes nothing",
      [
        reply("a2", "ann", { restatementsShown: ["b1"] }),
        reply("a3", "ann", { restatementsShown: ["b1"], ...fix }),
      ],
      "uncorrected",
    ],
    [
      "unread, then let stand: decided the first time",
      [
        reply("a2", "ann", {
          restatementsShown: ["b1"],
          correctionsUnread: "all",
        }),
        reply("a3", "ann", { restatementsShown: ["b1"] }),
      ],
      "unconfirmed",
    ],
  ])("%s", (_n, later, want) => {
    expect(state(...later)).toBe(want);
  });
  it("is null for a reply with no uptake, or whose target is gone", () => {
    expect(uptakeState("a1", [a1, b1])).toBeNull();
    expect(uptakeState("b1", [b1])).toBe("unconfirmed");
  });
});

describe("pendingRestatements", () => {
  const list = [
    reply("a1", "ann"),
    reply("b1", "ben", took("a1")),
    reply("c1", "cy", took("a1")),
    reply("d1", "di", took("a1")),
    reply("e1", "ed", took("a1")),
    reply("e2", "ed", took("c1")),
    reply("f1", "flo", { completed: false, ...took("a1") }),
  ];
  it("shows the author three, oldest first, of completed replies only", () => {
    expect(pendingRestatements("ann", list)).toEqual(["b1", "c1", "d1"]);
    expect(pendingRestatements("cy", list)).toEqual(["e2"]);
    expect(pendingRestatements("ben", list)).toEqual([]);
  });
  it("shows the rest next turn, and again after a failed reply", () => {
    const shown = ["b1", "c1", "d1"];
    expect(
      pendingRestatements("ann", [
        ...list,
        reply("a2", "ann", { restatementsShown: shown }),
      ]),
    ).toEqual(["e1"]);
    expect(
      pendingRestatements("ann", [
        ...list,
        reply("a2", "ann", { completed: false, restatementsShown: shown }),
      ]),
    ).toEqual(shown);
  });
});
