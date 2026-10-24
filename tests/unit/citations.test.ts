import { describe, expect, it } from "vitest";
import {
  buildCitations,
  createMarkerStreamParser,
  extractMarkers,
  type RetrievedPassage,
} from "@/lib/server/ai/citations";

const passage = (n: number): RetrievedPassage => ({
  n,
  chunkId: `c${n}`,
  sourceId: "s1",
  sourceVersion: 1,
  sourceTitle: "Lighthouse",
  sourceKind: "text",
  location: `¶ ${n}`,
  text: `passage ${n}`,
});

describe("citation markers", () => {
  it("parses [n], [Tn], groups and ignores other brackets", () => {
    expect(extractMarkers("A [1] b [T2] c [1, 3] d [note] e [1][4]")).toEqual([
      "1",
      "T2",
      "3",
      "4",
    ]);
  });

  it("drops invalid markers and records them", () => {
    const r = buildCitations(
      "Relit [1]. Also [9] and [T1].",
      [passage(1)],
      () => "id",
    );
    expect(r.citations).toHaveLength(1);
    expect(r.citations[0]).toMatchObject({
      n: "1",
      passage: "passage 1",
      kind: "passage",
    });
    expect(r.invalidMarkers).toEqual(["9", "T1"]);
    expect(r.grounded).toBe(true);
  });

  it("is ungrounded without valid markers", () => {
    const r = buildCitations("I don't know.", [passage(1)]);
    expect(r).toMatchObject({
      citations: [],
      invalidMarkers: [],
      grounded: false,
    });
  });

  it("handles markers split across stream deltas", () => {
    const p = createMarkerStreamParser();
    expect(p.push("The lamp [")).toEqual([]);
    expect(p.push("1")).toEqual([]);
    expect(p.push("] was relit [T")).toEqual(["1"]);
    expect(p.push("2] then [1].")).toEqual(["T2"]);
    expect(p.markers()).toEqual(["1", "T2"]);
  });
});
