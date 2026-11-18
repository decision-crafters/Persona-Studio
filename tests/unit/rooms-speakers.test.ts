import { describe, expect, it } from "vitest";
import { planSpeakers, slotReady } from "@/lib/server/rooms/speakers";

/**
 * 002 T015 (FR-005, FR-005a, FR-005b, FR-014): who speaks, in which order, and when a
 * speaker's turn may start. A model never decides any of this.
 */
const members = ["keeper", "gardener", "host"];

describe("planSpeakers", () => {
  it("every member replies once, in member order", () => {
    expect(
      planSpeakers({ members, facilitatorId: null, addressed: [] }),
    ).toEqual([
      { personaId: "keeper", turn: "reply" },
      { personaId: "gardener", turn: "reply" },
      { personaId: "host", turn: "reply" },
    ]);
  });

  it("only the named members reply, still in member order", () => {
    expect(
      planSpeakers({
        members,
        facilitatorId: null,
        addressed: ["host", "keeper"],
      }),
    ).toEqual([
      { personaId: "keeper", turn: "reply" },
      { personaId: "host", turn: "reply" },
    ]);
  });

  it("a facilitator opens and closes, and doesn't also reply", () => {
    expect(
      planSpeakers({ members, facilitatorId: "host", addressed: [] }),
    ).toEqual([
      { personaId: "host", turn: "open" },
      { personaId: "keeper", turn: "reply" },
      { personaId: "gardener", turn: "reply" },
      { personaId: "host", turn: "close" },
    ]);
  });

  it("a facilitator speaks even when not named", () => {
    expect(
      planSpeakers({ members, facilitatorId: "host", addressed: ["keeper"] }),
    ).toEqual([
      { personaId: "host", turn: "open" },
      { personaId: "keeper", turn: "reply" },
      { personaId: "host", turn: "close" },
    ]);
  });

  it("naming only the facilitator gives it a single reply", () => {
    expect(
      planSpeakers({ members, facilitatorId: "host", addressed: ["host"] }),
    ).toEqual([{ personaId: "host", turn: "reply" }]);
  });

  it("ignores a facilitator who isn't a member", () => {
    expect(
      planSpeakers({ members, facilitatorId: "gone", addressed: [] }),
    ).toHaveLength(3);
  });
});

describe("slotReady", () => {
  const plain = planSpeakers({ members, facilitatorId: null, addressed: [] });
  const facilitated = planSpeakers({
    members,
    facilitatorId: "host",
    addressed: [],
  });

  it("independent: every reply may start at once", () => {
    for (let k = 0; k < plain.length; k++)
      expect(
        slotReady({
          sequential: false,
          slots: plain,
          k,
          finished: [false, false, false],
        }),
      ).toBe(true);
  });

  it("in turn and discuss: a speaker waits for every earlier one", () => {
    expect(
      slotReady({
        sequential: true,
        slots: plain,
        k: 1,
        finished: [false, false, false],
      }),
    ).toBe(false);
    expect(
      slotReady({
        sequential: true,
        slots: plain,
        k: 1,
        finished: [true, false, false],
      }),
    ).toBe(true);
    expect(
      slotReady({
        sequential: true,
        slots: plain,
        k: 2,
        finished: [true, false, false],
      }),
    ).toBe(false);
  });

  it("independent with a facilitator: replies after the opening, close after all", () => {
    const f = (finished: boolean[], k: number) =>
      slotReady({ sequential: false, slots: facilitated, k, finished });
    expect(f([false, false, false, false], 0)).toBe(true);
    expect(f([false, false, false, false], 1)).toBe(false);
    expect(f([true, false, false, false], 1)).toBe(true);
    expect(f([true, false, false, false], 2)).toBe(true);
    expect(f([true, true, false, false], 3)).toBe(false);
    expect(f([true, true, true, false], 3)).toBe(true);
  });
});
