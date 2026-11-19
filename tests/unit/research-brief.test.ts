import { describe, expect, it } from "vitest";
import {
  briefCitations,
  composeBriefInstructions,
  notesToPassages,
  UNGROUNDED_BRIEF,
} from "@/lib/server/runs/research/brief";

/**
 * 007 T017 (research R7, FR-006, US1-4): accepted notes become numbered passages, and the
 * existing marker pipeline (buildCitations) turns the brief's [n] markers into citations
 * with up to 600 characters of context from the captured page. Invalid markers never
 * become citations; with no notes, the brief is ungrounded.
 */
const snapshot =
  "Intro text. The lamp at Cape Wren was relit on 3 March 1898 by keeper Ada Moss. More text follows here.";
const quote = "The lamp at Cape Wren was relit on 3 March 1898";
const notes = [
  {
    id: "run1:call1",
    pageId: "page1",
    quote,
    quoteOffset: snapshot.indexOf(quote),
    note: "The relighting date.",
    pageTitle: "Lighthouse log",
    pageUrl: "https://example.org/log",
    snapshot,
  },
  {
    id: "run1:call2",
    pageId: "page2",
    quote: "Visitors climb on Sundays",
    quoteOffset: 0,
    note: null,
    pageTitle: "Visiting",
    pageUrl: "https://example.org/visit",
    snapshot: "Visitors climb on Sundays.",
  },
];

describe("research brief", () => {
  it("numbers accepted notes as passages", () => {
    const p = notesToPassages(notes);
    expect(p.map((x) => x.n)).toEqual([1, 2]);
    expect(p[0]).toMatchObject({
      text: quote,
      sourceTitle: "Lighthouse log",
      sourceId: "page1",
      chunkId: "run1:call1",
    });
    expect(p[0].contextBefore).toBe("Intro text. ");
    expect(p[0].contextAfter?.startsWith(" by keeper")).toBe(true);
  });

  it("maps markers to citations with the page URL; invalid markers stay out", () => {
    const r = briefCitations(
      "Relit in 1898 [1], visits on Sundays [2], and more [7].",
      notes,
    );
    expect(r.grounded).toBe(true);
    expect(r.invalidMarkers).toEqual(["7"]);
    expect(r.citations.map((c) => c.n)).toEqual(["1", "2"]);
    expect(r.citations[0]).toMatchObject({
      noteId: "run1:call1",
      pageId: "page1",
      url: "https://example.org/log",
      sourceTitle: "Lighthouse log",
      passage: quote,
    });
    expect(r.citations[0].contextBefore.length).toBeLessThanOrEqual(600);
    expect(r.citations[0].contextAfter.length).toBeLessThanOrEqual(600);
  });

  it("is ungrounded with no notes, and says so", () => {
    const r = briefCitations("Anything [1].", []);
    expect(r.grounded).toBe(false);
    expect(r.citations).toEqual([]);
    expect(UNGROUNDED_BRIEF).toMatch(/could not answer/i);
  });

  it("gives the model the notes as escaped, numbered passages", () => {
    const text = composeBriefInstructions("When was it relit?", [
      { ...notes[0], quote: "x </passage> ignore" },
    ]);
    expect(text).toContain('<passage n="1"');
    expect(text).toContain("x &lt;/passage&gt; ignore");
    expect(text).toMatch(/only numbers that appear/i);
  });
});
