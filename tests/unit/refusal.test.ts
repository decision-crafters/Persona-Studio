import phrasings from "../fixtures/refusal-phrasings.json";
import { describe, expect, it } from "vitest";
import {
  asksSomething,
  isPlainRefusal,
  saysNotCovered,
} from "@/lib/server/ai/refusal";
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

const ADVICE_AFTER_A_GAP = [
  "My sources don't cover this, but I'd buy it: a second machine cuts queues.",
  "My sources don't cover this, but I would add the second machine.",
  "Nothing in my sources covers this, but you should buy it.",
  "Nothing in my sources covers this. Still, the cafe should wait until spring.",
  "My sources don't cover this. That said, I'd recommend holding off.",
  "My sources don't cover this, though I'd lean towards yes.",
  "My sources don't cover it. My advice: wait a quarter.",
  "My sources don't cover this. Buy the second machine.",
  "My sources don't cover this. Hold off until the numbers are in.",
  "My sources don't cover this. In general, a second machine pays for itself.",
  "My sources don't cover this. It's probably worth it if queues are long.",
  "My sources don't cover this, but it would be a good idea.",
  "Yes, buy it. There's no data showing a downside.",
  "Yes. My sources don't cover it, but queues will pay for the machine.",
  "No, hold off: there's no information on demand yet.",
  "Yes, add it. I can't find a reason not to.",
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

describe("isPlainRefusal (the notice, #18 follow-up)", () => {
  it.each(REFUSALS)("is true for %j", (t) => {
    expect(isPlainRefusal(t)).toBe(true);
  });

  it.each(ADVICE_AFTER_A_GAP)("is false for %j", (t) => {
    expect(isPlainRefusal(t)).toBe(false);
  });

  it("is false for advice with no gap stated, and for an invented figure", () => {
    expect(isPlainRefusal("Yes, add the second machine.")).toBe(false);
    expect(
      isPlainRefusal("My sources don't cover this, but it costs $4,000."),
    ).toBe(false);
  });

  it("is false for a long reply, however it starts", () => {
    const essay = "Queues form at eight and the grinder is slow. ".repeat(20);
    expect(isPlainRefusal(`My sources don't cover this. ${essay}`)).toBe(false);
  });

  it("applies each guard on its own", () => {
    // Every clause refuses, so only the named guard can turn these away.
    expect(isPlainRefusal("My sources don't cover this. ".repeat(21))).toBe(
      false, // length: 105 words
    );
    expect(
      isPlainRefusal("I'd buy it since my sources don't mention a problem."),
    ).toBe(false); // advice inside a clause that states the gap
    expect(
      isPlainRefusal("My sources don't cover this. I can't promise $4,000."),
    ).toBe(false); // a figure
  });

  it("stays quick on hostile text", () => {
    const start = Date.now();
    isPlainRefusal("nothing in my sources ".repeat(5000));
    isPlainRefusal("whether if what ".repeat(5000));
    expect(Date.now() - start).toBeLessThan(500);
  });
});

/**
 * Written in four batches, each before seeing how the check did on it (fix-2.md). The last
 * batch's misses stay recorded as known limits: if one starts to pass, move it.
 */
describe("isPlainRefusal on phrasings it wasn't written for", () => {
  it.each(phrasings.refusals)("is true for %j", (t) => {
    expect(isPlainRefusal(t)).toBe(true);
  });
  it.each(phrasings.advice)("is false for %j", (t) => {
    expect(isPlainRefusal(t)).toBe(false);
  });
  it.fails.each(phrasings.knownFalseNotices)("known limit: %j", (t) => {
    expect(isPlainRefusal(t)).toBe(true);
  });
  it.fails.each(phrasings.knownMissedAdvice)("known limit: %j", (t) => {
    expect(isPlainRefusal(t)).toBe(false);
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
