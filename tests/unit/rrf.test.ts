import { describe, expect, it } from "vitest";
import { rrfMerge } from "@/lib/server/ai/rrf";

describe("rrfMerge", () => {
  it("ranks items found by both lists above single-list items", () => {
    const merged = rrfMerge(
      [
        { id: "a", score: 0.5 },
        { id: "b", score: 0.4 },
      ],
      [
        { id: "b", score: 0.9 },
        { id: "c", score: 0.8 },
      ],
    );
    expect(merged.map((h) => h.id)).toEqual(["b", "a", "c"]);
    expect(merged[0].rrf).toBeCloseTo(1 / 62 + 1 / 61);
  });

  it("drops hits below the relevance floor in every list", () => {
    const merged = rrfMerge(
      [
        { id: "weak", score: 0.001 },
        { id: "ok", score: 0.2 },
      ],
      [{ id: "far", score: 0.1 }],
      { floors: { lexical: 0.01, vector: 0.3 } },
    );
    expect(merged.map((h) => h.id)).toEqual(["ok"]);
  });

  it("keeps the top 8 by default and works lexical-only", () => {
    const lexical = Array.from({ length: 12 }, (_, i) => ({
      id: `l${i}`,
      score: 1 - i / 100,
    }));
    const merged = rrfMerge(lexical, []);
    expect(merged).toHaveLength(8);
    expect(merged[0].id).toBe("l0");
  });
});
