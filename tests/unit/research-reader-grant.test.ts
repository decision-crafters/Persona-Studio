import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RESEARCH_READER_GRANT_REVIEWED } from "@/lib/server/mcp/policy";
import { readerConsentText } from "@/lib/server/runs/research/grant";
import { isPageReaderTool } from "@/lib/server/runs/research/search-rank";

/** 007 US5 (Q14): the fallback reader grant, its consent wording and the readers offered. */
describe("fallback reader grant", () => {
  it("asks in plain words, naming the tool, the page limit and when it's used", () => {
    expect(readerConsentText("firecrawl_scrape", 10)).toBe(
      "Allow up to 10 calls to firecrawl_scrape in this run, only for pages the built-in reader can't read. It doesn't change the tool's saved setting.",
    );
  });

  it("offers page readers by name, not crawlers or research agents", () => {
    for (const name of [
      "firecrawl_scrape",
      "tavily_extract",
      "fetch",
      "scrape",
    ])
      expect(isPageReaderTool(name)).toBe(true);
    for (const name of [
      "tavily_crawl",
      "tavily_map",
      "firecrawl_search",
      "tavily_research",
      "deep_research",
      "read_file_content",
    ])
      expect(isPageReaderTool(name)).toBe(false);
  });

  it("the review switch is a literal, on only while the review record says passed", () => {
    const src = readFileSync("lib/server/mcp/policy.ts", "utf8");
    expect(src).toMatch(
      /^export const RESEARCH_READER_GRANT_REVIEWED = (true|false);$/m,
    );
    const record = readFileSync(
      "specs/007-research-runs/reviews/reader-grant.md",
      "utf8",
    );
    const passed = /^\| Outcome\s*\|\s*\*\*passed\*\*\s*\|/m.test(record);
    expect(RESEARCH_READER_GRANT_REVIEWED).toBe(passed);
  });
});
