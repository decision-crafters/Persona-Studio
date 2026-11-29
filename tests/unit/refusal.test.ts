import { describe, expect, it } from "vitest";
import { asksSomething, saysNotCovered } from "@/lib/server/ai/refusal";
import { showsUncoveredNotice } from "@/lib/chat/grounding";

/** Bug ungrounded-advice-not-refused (#18): the deterministic check behind the notice. */
describe("saysNotCovered", () => {
  it("matches the mock model's refusal, so tests and the demo show no notice", () => {
    expect(
      saysNotCovered(
        "My knowledge doesn't cover that yet, so I can't answer it from my sources.",
      ),
    ).toBe(true);
  });

  it("does not take advice for a refusal", () => {
    expect(
      saysNotCovered(
        "Yes, add the second machine: queues at peak hours will pay for it.",
      ),
    ).toBe(false);
  });
});

describe("asksSomething", () => {
  it.each([
    "Should this cafe add a second espresso machine this quarter, and why?",
    "What do you recommend",
    "Tell me how to price it.",
    "recommend a supplier",
  ])("treats %j as a question or request", (t) => {
    expect(asksSomething(t)).toBe(true);
  });

  it.each(["I prefer short answers.", "Hello!", "Thanks, that helps."])(
    "treats %j as not asking for anything",
    (t) => {
      expect(asksSomething(t)).toBe(false);
    },
  );
});

describe("showsUncoveredNotice", () => {
  const base = {
    grounded: false,
    invalidMarkers: [],
    model: "m",
    status: "complete" as const,
    createdAt: "2026-11-29T00:00:00.000Z",
  };

  it("shows for a finished ungrounded reply that isn't a refusal", () => {
    expect(showsUncoveredNotice({ ...base, refusal: false })).toBe(true);
  });

  it("hides for refusals, unchecked replies, grounded or unfinished ones", () => {
    expect(showsUncoveredNotice({ ...base, refusal: true })).toBe(false);
    expect(showsUncoveredNotice(base)).toBe(false);
    expect(
      showsUncoveredNotice({ ...base, refusal: false, grounded: true }),
    ).toBe(false);
    expect(
      showsUncoveredNotice({ ...base, refusal: false, status: "stopped" }),
    ).toBe(false);
  });
});
