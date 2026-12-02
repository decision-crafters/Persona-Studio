import { describe, expect, it } from "vitest";
import { splitHeaders, withoutStrayHeaders } from "@/lib/chat/uptake-header";
import { extractMarkers } from "@/lib/server/ai/citations";
import {
  turnId,
  validateUptake,
  type VisibleTurn,
} from "@/lib/server/rooms/uptake";

/**
 * The watch items in the owner's recorded review of #82 (2026-12-02): the line every
 * header depends on, written the ways models write it; a quote that runs on; and a reply
 * that quotes a header line to talk about it.
 */
const UP = turnId("a1");
const rest = "move: answer\nrestatement: Ann wants the lamp first.";
const turns: VisibleTurn[] = [
  {
    messageId: "a1",
    authorId: "ann",
    prose: "Light the lamp first. Then the harbour wall.",
    inSequence: true,
    completed: true,
  },
];
const check = (text: string) =>
  validateUptake(splitHeaders([`${text}\n${rest}\n\nWhy? [1]`]).header, {
    due: true,
    speakerId: "ben",
    turns,
    prose: "Why? [1]",
    hasSupport: true,
  });

describe("responds_to, written the ways models write it", () => {
  it.each([
    ["the shape asked for", `responds_to: ${UP} "the lamp"`],
    ["curly quotes", `responds_to: ${UP} “the lamp”`],
    ["single quotes", `responds_to: ${UP} 'the lamp'`],
    ["curly single quotes", `responds_to: ${UP} ‘the lamp’`],
    ["no quotes", `responds_to: ${UP} the lamp`],
    ["a bold key", `**responds_to:** ${UP} "the lamp"`],
    ["a bold key, colon outside", `**responds_to**: ${UP} "the lamp"`],
    ["capitalised, with a space", `Responds to: ${UP} "the lamp"`],
    ["a bold key with a space", `**Responds to:** ${UP} "the lamp"`],
    ["the id in angle brackets", `responds_to: <${UP}> "the lamp"`],
    ["the id in backticks", `responds_to: \`${UP}\` "the lamp"`],
    ["the id in square brackets", `responds_to: [${UP}] "the lamp"`],
    ["a colon after the id", `responds_to: ${UP}: "the lamp"`],
    ["a dash after the id", `responds_to: ${UP} - "the lamp"`],
    ["a bullet", `- responds_to: ${UP} "the lamp"`],
    ["a number", `1. responds_to: ${UP} "the lamp"`],
    ["a full stop after the quote", `responds_to: ${UP} "the lamp".`],
    ["an upper-case id", `responds_to: ${UP.toUpperCase()} "the lamp"`],
  ])("%s", (_n, line) => {
    const r = check(line);
    expect(r.notes).toEqual([]);
    expect(r.uptake).toMatchObject({ messageId: "a1", quote: "the lamp" });
  });

  it.each([
    ["a bold restatement key", `**restatement:** Ann wants the lamp first.`],
    ["a bulleted restatement", `- restatement: Ann wants the lamp first.`],
    ["a capitalised restatement", `Restatement: Ann wants the lamp first.`],
  ])("the other lines too: %s", (_n, line) => {
    const header = splitHeaders([
      `responds_to: ${UP} "the lamp"\nmove: answer\n${line}\n\nWhy?`,
    ]).header;
    expect(header?.restatement).toBe("Ann wants the lamp first.");
  });
});

describe("a quote that runs on is never shown as one", () => {
  it("unquoted and run on: taken whole, so it isn't found, and nothing is recorded", () => {
    expect(check(`responds_to: ${UP} the lamp, and also the harbour`)).toEqual({
      uptake: null,
      notes: ["quote-not-found"],
    });
  });
  it("quoted, with more after it in quotes: the same", () => {
    expect(check(`responds_to: ${UP} "the lamp" and "the harbour"`)).toEqual({
      uptake: null,
      notes: ["quote-not-found"],
    });
  });
  it("unless those exact words are in the reply", () => {
    expect(
      check(`responds_to: ${UP} Light the lamp first. Then the harbour wall.`)
        .uptake?.quote,
    ).toBe("Light the lamp first. Then the harbour wall.");
  });
});

describe("a reply that quotes a header line to talk about it", () => {
  it("keeps the line on show, and only its marks are left out of citations", () => {
    const body = `Our header was:\nresponds_to: ${UP} "the lamp [2]"\nIt worked [1].`;
    const r = splitHeaders([body]);
    expect(r.header).toBeNull();
    expect(r.parts).toEqual([body]);
    expect(r.stray).toBe(true);
    expect(extractMarkers(withoutStrayHeaders(body))).toEqual(["1"]);
  });
});
