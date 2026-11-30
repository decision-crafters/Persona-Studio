import { describe, expect, it } from "vitest";
import { asksOnly, showsUncoveredNotice } from "@/lib/chat/grounding";
import { MOVES } from "@/lib/chat/uptake-header";

/** 021 FR-019, V19: the #18 banner is hidden only above questions that were taken up. */
const uptake = (move: (typeof MOVES)[number], supported = true) => ({
  turn: "t-4f1a09c2b7d3e816",
  messageId: "m1",
  quote: "q",
  move,
  restatement: "r",
  supported,
});
const meta = { grounded: false, status: "complete" as const, refusal: false };
const ASK = "What makes you say so?";

describe("showsUncoveredNotice", () => {
  it.each([
    ["clarify", ASK, false],
    ["challenge", ASK, false],
    ["clarify", "It was 1923.", true],
    ["challenge", "It was 1923. Was it not?", true],
    ["concede", ASK, true],
    ["agree-and-extend", ASK, true],
    ["answer", ASK, true],
  ] as const)("%s %j: shown=%s", (move, text, shown) => {
    expect(showsUncoveredNotice({ ...meta, uptake: uptake(move) }, text)).toBe(
      shown,
    );
  });
  it("as today without an uptake, or with an unsupported one", () => {
    expect(showsUncoveredNotice(meta, ASK)).toBe(true);
    for (const move of MOVES)
      expect(
        showsUncoveredNotice({ ...meta, uptake: uptake(move, false) }, ASK),
      ).toBe(true);
  });
  it("as today when grounded, refused, unfinished or not judged", () => {
    for (const o of [
      { grounded: true },
      { refusal: true },
      { status: "stopped" as const },
      { refusal: undefined },
    ])
      expect(showsUncoveredNotice({ ...meta, ...o }, "It was 1923.")).toBe(
        false,
      );
  });
});

describe("asksOnly", () => {
  it.each([
    "Why?",
    "Why? And when?",
    "Why?\n\nAnd when?",
    "- Why?\n- When?",
    "1. Why?\n2. When?",
    "**Why?**",
    "Did they say “why?”",
    "Was it 1.5 metres?",
    "Why?!",
    "(Why?)",
  ])("%j", (t) => expect(asksOnly(t)).toBe(true));
  it.each([
    "",
    "  \n",
    "It was 1923.",
    "It was 1923",
    "Why? It was 1923.",
    "It was 1923. Why?",
    "It was 1923\nWhy?",
    "It was 1923! Why?",
    "It was 1923; why?",
    "Why?\n\n1923",
    "It was 1923… why?",
    "**It was 1923.** Why?",
    "# 1923\nWhy?",
    "It was 1923.Why?",
  ])("not %j", (t) => expect(asksOnly(t)).toBe(false));
  it("stays quick on hostile input", () => {
    const t = Date.now();
    asksOnly("? ".repeat(200_000));
    asksOnly("a".repeat(400_000) + "?");
    asksOnly("?".repeat(200_000) + ")".repeat(200_000) + "x");
    expect(Date.now() - t).toBeLessThan(1500);
  });
});
