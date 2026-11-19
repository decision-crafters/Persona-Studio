import { describe, expect, it } from "vitest";
import {
  rankSearchTools,
  searchToolRank,
} from "@/lib/server/runs/research/search-rank";

/**
 * 007 (owner, 2026-11-19; spec Clarifications: Tavily is the default, Firecrawl documented):
 * research offers web search first and picks it by default; other search tools come next;
 * read tools that can't search (file metadata, recent files) aren't offered.
 */
describe("research search tool ranking", () => {
  it("puts web search tools first", () => {
    for (const n of [
      "tavily_search",
      "firecrawl_search",
      "web_search",
      "brave_web_search",
    ])
      expect(searchToolRank(n)).toBe(0);
  });

  it("accepts hyphens as well as underscores", () => {
    expect(searchToolRank("tavily-search")).toBe(0);
    expect(searchToolRank("search-files")).toBe(1);
    expect(searchToolRank("tavily-extract")).toBeNull();
  });

  it("other search tools come next", () => {
    for (const n of [
      "search_files",
      "search",
      "find_documents",
      "query_notes",
      "lookup",
    ])
      expect(searchToolRank(n)).toBe(1);
  });

  it("tools that can't search aren't offered", () => {
    for (const n of [
      "get_file_metadata",
      "list_recent_files",
      "read_file_content",
      "tavily_extract",
    ])
      expect(searchToolRank(n)).toBeNull();
  });

  it("orders web search first, then other search, by name; drops the rest", () => {
    const ranked = rankSearchTools([
      { toolName: "get_file_metadata" },
      { toolName: "search_files" },
      { toolName: "tavily_search" },
      { toolName: "firecrawl_search" },
      { toolName: "list_recent_files" },
    ]);
    expect(ranked.map((t) => t.toolName)).toEqual([
      "firecrawl_search",
      "tavily_search",
      "search_files",
    ]);
    expect(ranked.map((t) => t.webSearch)).toEqual([true, true, false]);
  });
});
