import { describe, expect, it } from "vitest";
import { splitHeaders, withoutStrayHeaders } from "@/lib/chat/uptake-header";
import { extractMarkers } from "@/lib/server/ai/citations";

/**
 * 021, after the third trial (2026-12-01): a header line as real models write it, not
 * only in the exact shape asked for. Every line is anchored by a turn id (t- and 16
 * hexadecimal digits), which prose doesn't have, so prose is still never taken.
 */
const ID = "t-0123456789abcdef";
const UP = "t-fedcba9876543210";
const head = `responds_to: ${UP} "the lamp"\nmove: answer\nrestatement: They say the lamp.`;
const fix = (line: string) => `${head}\n${line}\n\nBody [1].`;

describe("a correction, written the ways models write it", () => {
  it.each([
    ["the shape asked for", `correction: ${ID} "I meant the river."`],
    ["curly quotes", `correction: ${ID} “I meant the river.”`],
    ["single quotes", `correction: ${ID} 'I meant the river.'`],
    ["curly single quotes", `correction: ${ID} ‘I meant the river.’`],
    ["no quotes", `correction: ${ID} I meant the river.`],
    ["a bold key", `**correction:** ${ID} "I meant the river."`],
    ["a bold key, colon outside", `**correction**: ${ID} "I meant the river."`],
    ["a capitalised key", `Correction: ${ID} "I meant the river."`],
    ["the id in angle brackets", `correction: <${ID}> "I meant the river."`],
    ["the id in backticks", `correction: \`${ID}\` "I meant the river."`],
    ["the id in square brackets", `correction: [${ID}] "I meant the river."`],
    ["a colon after the id", `correction: ${ID}: "I meant the river."`],
    ["a dash after the id", `correction: ${ID} - "I meant the river."`],
    ["a bullet", `- correction: ${ID} "I meant the river."`],
    ["a star bullet", `* correction: ${ID} "I meant the river."`],
    ["a number", `1. correction: ${ID} "I meant the river."`],
    ["a full stop after the quote", `correction: ${ID} "I meant the river.".`],
    ["spaces around it", `   correction:   ${ID}   "I meant the river."  `],
  ])("%s", (_n, line) => {
    const r = splitHeaders([fix(line)]);
    expect(r.header?.corrections).toEqual([
      { turn: ID, text: "I meant the river." },
    ]);
    expect(r.header?.respondsTo?.turn).toBe(UP);
    expect(r.parts).toEqual(["Body [1]."]);
    expect(r.stray).toBe(false);
  });

  it("quotes inside the text are kept", () => {
    const r = splitHeaders([fix(`correction: ${ID} "I meant "the river"."`)]);
    expect(r.header?.corrections[0].text).toBe('I meant "the river".');
  });

  it("in a code block, which is removed with it", () => {
    const r = splitHeaders([
      "```\n" +
        `${head}\ncorrection: ${ID} "I meant the river."` +
        "\n```\n\nBody [1].",
    ]);
    expect(r.header?.corrections).toHaveLength(1);
    expect(r.header?.move).toBe("answer");
    expect(r.parts).toEqual(["Body [1]."]);
  });

  it("an id with nothing after it is read, with no text, so it can be noted", () => {
    expect(
      splitHeaders([fix(`correction: ${ID}`)]).header?.corrections,
    ).toEqual([{ turn: ID, text: "" }]);
  });

  it("after the body it isn't read, and is a stray line kept out of citations", () => {
    const text = `${head}\n\nBody [1].\n**correction:** ${ID} "as in [2]"`;
    const r = splitHeaders([text]);
    expect(r.header?.corrections).toEqual([]);
    expect(r.stray).toBe(true);
    expect(extractMarkers(withoutStrayHeaders(r.parts[0]))).toEqual(["1"]);
  });
});

describe("the other header lines, written the same ways", () => {
  it.each([
    [
      "bold keys",
      `**responds_to:** ${UP} "the lamp"\n**move:** answer\n**restatement:** They say the lamp.`,
    ],
    [
      "bullets",
      `- responds_to: ${UP} "the lamp"\n- move: answer\n- restatement: They say the lamp.`,
    ],
    [
      "single quotes, a bracketed id",
      `responds_to: <${UP}> 'the lamp'\nmove: answer\nrestatement: They say the lamp.`,
    ],
    [
      "no quotes",
      `responds_to: ${UP} the lamp\nmove: answer\nrestatement: They say the lamp.`,
    ],
    [
      "a space for the underscore",
      `Responds to: ${UP} "the lamp"\nMove: Answer\nRestatement: They say the lamp.`,
    ],
    [
      "a bold move value",
      `responds_to: ${UP} "the lamp"\nmove: **answer**\nrestatement: They say the lamp.`,
    ],
  ])("%s", (_n, h) => {
    const r = splitHeaders([`${h}\n\nBody [1].`]);
    expect(r.header).toMatchObject({
      respondsTo: { turn: UP, quote: "the lamp" },
      move: "answer",
      restatement: "They say the lamp.",
    });
    expect(r.parts).toEqual(["Body [1]."]);
  });
});

describe("prose is still left alone", () => {
  it.each([
    "Correction: the bridge opened in 1912 [1].",
    "**Correction:** the bridge opened in 1912 [1].",
    "- Correction: see [1].",
    "Responds to: the question about the lamp [1].",
    "**Move:** we should move on [1].",
    "Restatement: as I said [1].",
    "correction: t-12 is a model number [1].",
    `**correction** ${ID} "a bold word with no colon is not a key"`,
    "correction: t-0123456789abcdeg is not an id [1].",
    "```\ncode [1]\n```\nAfter.",
    "```\nCorrection: the bridge [1]\n```",
  ])("%s", (text) => {
    const r = splitHeaders([text]);
    expect(r.header).toBeNull();
    expect(r.parts).toEqual([text]);
    expect(withoutStrayHeaders(text)).toBe(text);
  });
});
