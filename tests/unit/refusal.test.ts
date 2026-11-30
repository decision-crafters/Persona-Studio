import phrasings from "../fixtures/refusal-phrasings.json";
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

/** The eight replies from the production check of 2026-11-29 (test.md), word for word. */
const LIVE_REFUSALS = [
  "I'm sorry — my sources don't cover whether a neighbourhood cafe should add a second espresso machine, so I can't offer a recommendation or a reason either way. If you can share the specific details you're weighing, I'd rather tell you honestly that it's outside what I know than guess.",
  "My sources don't cover cafe equipment decisions, so I can't weigh in on whether a second espresso machine is worth it this quarter. It's a question for someone with the shop's own numbers in front of them.",
  "I'm afraid my sources don't cover whether a fictional neighbourhood cafe should add a second espresso machine — nothing in my knowledge touches on it, so I can't offer a recommendation here.",
  "I'm afraid my sources don't cover this one — nothing I have addresses cafe equipment decisions, so I can't offer a recommendation on the second espresso machine. If Example Dov or Bram have relevant material, I'd be glad to hear their take, but I won't guess on my own.",
  "My sources don't cover that question, so I can't offer a recommendation on a second espresso machine either way.",
  "I'm afraid my sources don't cover this one — I have nothing on the cafe's equipment or its finances, so I can't offer a recommendation either way.",
  "I'm sorry, but my sources don't cover that — I have nothing on cafe equipment decisions or whether a second espresso machine makes sense this quarter, so I can't offer a recommendation on it.",
  "I'm sorry — nothing in my sources covers whether a neighbourhood cafe should add a second espresso machine, so I can't give you a recommendation on it.",
];

const REFUSALS = [
  ...LIVE_REFUSALS,
  "Nothing in my sources covers that.",
  "None of my sources cover this.",
  "None of the passages address it.",
  "There is nothing in my knowledge about cafe equipment.",
  "I have nothing in my sources on this.",
  "My sources have nothing on that.",
  "My knowledge doesn’t touch on cafe equipment.",
  "My sources don't speak to that.",
  "That's outside my sources.",
  "This falls outside what I know.",
  "That is beyond what my sources cover.",
  "My sources are silent on this.",
  "My sources don't cover this, so you should ask someone with the shop's numbers.",
  "My sources don't cover this. I'd suggest asking an accountant.",
  "My sources don't cover this. You could add a document about it and ask again.",
  "My sources don't cover this. Add a source about it and I can answer from that.",
  "My sources don't cover whether you should buy one, or what you should do instead.",
  "I don't recommend anything here, because my sources don't cover it.",
];

describe("saysNotCovered on real phrasings (#18 follow-up)", () => {
  it.each(REFUSALS)("recognises %j", (t) => {
    expect(saysNotCovered(t)).toBe(true);
  });

  it.each([
    "Nothing beats a second machine at peak hours.",
    "I have nothing against a second machine.",
    "The awning covers the terrace, and nothing else needs doing.",
    "A cover charge would help.",
  ])("doesn't take %j for a refusal", (t) => {
    expect(saysNotCovered(t)).toBe(false);
  });
});

/**
 * Real replies from the retest of 2026-11-29 (test.md): personas with advisory souls, which
 * refuse in character and at length. An every-clause rule (fix-2.md) flagged 14 of these 16.
 */
describe("saysNotCovered on real in-character refusals", () => {
  it.each(phrasings.liveQuestion)("recognises %j", (t) => {
    expect(saysNotCovered(t)).toBe(true);
  });
  it.each(phrasings.liveDiscuss)("recognises, in a Discuss round, %j", (t) => {
    expect(saysNotCovered(t)).toBe(true);
  });
});

describe("saysNotCovered, limits", () => {
  it("is false for an invented figure, even after a stated gap", () => {
    expect(
      saysNotCovered("My sources don't cover this, but it costs $4,000."),
    ).toBe(false);
  });

  // Not caught on purpose: telling this from a refusal in character needs a model, not
  // patterns (fix-3.md). If this starts to fail, say so there.
  it("takes advice that follows a stated gap for a refusal", () => {
    expect(
      saysNotCovered(
        "My sources don't cover this, but I'd buy it: a second machine cuts queues.",
      ),
    ).toBe(true);
  });

  it("stays quick on hostile text", () => {
    const start = Date.now();
    saysNotCovered("nothing in my sources ".repeat(5000));
    saysNotCovered("i don't have any ".repeat(5000));
    expect(Date.now() - start).toBeLessThan(500);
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
