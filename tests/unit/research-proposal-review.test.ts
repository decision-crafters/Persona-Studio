import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SOURCE_PROPOSALS_REVIEWED } from "@/lib/server/runs/research/proposal-review";

/** 007 US2 (Q14): approving into knowledge is on only while the review record says passed. */
describe("source proposal review gate", () => {
  it("is a literal, on only while the review record says passed", () => {
    const src = readFileSync(
      "lib/server/runs/research/proposal-review.ts",
      "utf8",
    );
    expect(src).toMatch(
      /^export const SOURCE_PROPOSALS_REVIEWED = (true|false);$/m,
    );
    const record = readFileSync(
      "specs/007-research-runs/reviews/source-proposals.md",
      "utf8",
    );
    const passed = /^\| Outcome\s*\|\s*\*\*passed\*\*\s*\|/m.test(record);
    expect(SOURCE_PROPOSALS_REVIEWED).toBe(passed);
  });
});
