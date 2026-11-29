import { describe, expect, it } from "vitest";
import { normalizeMarkers } from "@/lib/chat/markers";
import { splitMarkers } from "@/lib/chat/to-view";
import {
  buildCitations,
  createMarkerStreamParser,
  extractMarkers,
  type RetrievedPassage,
} from "@/lib/server/ai/citations";
import { buildInstructions } from "@/lib/server/ai/instructions";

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

describe("full-width and dagger citation markers", () => {
  it.each([
    ["Built in 1923【1】.", "Built in 1923[1]."],
    ["Built in 1923【1†L1-L3】.", "Built in 1923[1]."],
    ["Tall【1,2】.", "Tall[1, 2]."],
    ["Tall［2］.", "Tall[2]."],
    ["Plain [1] stays.", "Plain [1] stays."],
    ["Not a marker 【note】.", "Not a marker 【note】."],
  ])("normalizes %s", (input, out) => {
    expect(normalizeMarkers(input)).toBe(out);
  });

  it("extracts labels from every style", () => {
    expect(extractMarkers("a【1】 b【1†L1-L3】 c【1,2】 d［2］")).toEqual([
      "1",
      "2",
    ]);
  });

  it("grounds an answer that cites with 【1】", () => {
    const b = buildCitations("Lit in 1923【1】.", [passage(1)]);
    expect(b.grounded).toBe(true);
    expect(b.citations).toHaveLength(1);
    expect(b.invalidMarkers).toEqual([]);
  });

  it("stream parser handles a split full-width marker", () => {
    const p = createMarkerStreamParser();
    expect(p.push("Lit 【")).toEqual([]);
    expect(p.push("1†L1")).toEqual([]);
    expect(p.push("-L3】 ok［2］")).toEqual(["1", "2"]);
  });

  it("renderer turns full-width markers into chips", () => {
    const segs = splitMarkers("1923【1†L1-L3】 and ［2］", new Set(["1", "2"]));
    expect(segs.filter((s) => s.kind === "marker")).toEqual([
      { kind: "marker", label: "1" },
      { kind: "marker", label: "2" },
    ]);
  });
});

describe("refusal rule", () => {
  it("forbids general-knowledge answers when sources do not cover it", () => {
    const text = buildInstructions({
      persona: {
        name: "Keeper",
        identity: "",
        backstory: "",
        values: [],
        voiceGuide: "",
        warmth: 50,
        directness: 50,
        boundaries: [],
      },
      passages: [],
    });
    expect(text).toMatch(
      /asks for information, advice, a recommendation or an opinion and the passages do not cover it, say .* your sources do not cover it/,
    );
    expect(text).toMatch(/Do not answer it from general knowledge/);
    expect(text).not.toMatch(/general thoughts/);
  });
});
