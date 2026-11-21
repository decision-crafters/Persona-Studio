import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RESEARCH_FINDER_GRANT_REVIEWED } from "@/lib/server/mcp/policy";
import { finderConsentText } from "@/lib/server/runs/research/grant";

/** 007 US5 (Q14): the source finder grant and its consent wording. */
describe("source finder grant", () => {
  it("asks in plain words, naming the finder and, for an async one, its status tool", () => {
    expect(finderConsentText("tavily_research")).toBe(
      "Allow one call to tavily_research in this run. Only the page addresses it suggests are used. It doesn't change the tool's saved setting.",
    );
    expect(finderConsentText("firecrawl_agent", "firecrawl_agent_status")).toBe(
      "Allow one call to firecrawl_agent in this run, and calls to firecrawl_agent_status to check on it for up to 5 minutes. Only the page addresses it suggests are used. It doesn't change the tools' saved settings.",
    );
  });

  it("the review switch is a literal, on only while the review record says passed", () => {
    const src = readFileSync("lib/server/mcp/policy.ts", "utf8");
    expect(src).toMatch(
      /^export const RESEARCH_FINDER_GRANT_REVIEWED = (true|false);$/m,
    );
    const record = readFileSync(
      "specs/007-research-runs/reviews/finder-grant.md",
      "utf8",
    );
    const passed = /^\| Outcome\s*\|\s*\*\*passed\*\*\s*\|/m.test(record);
    expect(RESEARCH_FINDER_GRANT_REVIEWED).toBe(passed);
  });
});
