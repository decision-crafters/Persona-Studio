/**
 * Which of a persona's read tools research offers as its search tool, and in what order
 * (007; spec Clarifications: Tavily is the default, Firecrawl documented). Tools don't
 * carry their input schema here, so this goes by the names vendors give search tools.
 *
 * 0: web search (`tavily_search`, `firecrawl_search`, `web_search`, `brave_web_search`),
 *    offered first and chosen by default;
 * 1: other search (`search_files`, `find_documents`, `query_notes`, `lookup`);
 * null: tools that can't take a search query (metadata, listing, reading), not offered.
 */
const SEARCH = /(^|[_-])(search|find|query|lookup)([_-]|$)/;
const WEB =
  /(^|[_-])web([_-]|$)|^(tavily|firecrawl|brave|exa|serper|serpapi|bing|google|duckduckgo)[_-]/;

export function searchToolRank(name: string): 0 | 1 | null {
  const n = name.toLowerCase();
  if (!SEARCH.test(n)) return null;
  return WEB.test(n) ? 0 : 1;
}

export function rankSearchTools<T extends { toolName: string }>(
  tools: T[],
): (T & { webSearch: boolean })[] {
  return tools
    .map((t) => ({ t, rank: searchToolRank(t.toolName) }))
    .filter((x): x is { t: T; rank: 0 | 1 } => x.rank !== null)
    .sort((a, b) => a.rank - b.rank || a.t.toolName.localeCompare(b.t.toolName))
    .map(({ t, rank }) => ({ ...t, webSearch: rank === 0 }));
}

/**
 * Page readers a run may use as its fallback reader (007 US5, research R14): tools that
 * read one page (`firecrawl_scrape`, `tavily_extract`, `fetch`). Crawlers and site maps
 * are left out: they spend many credits for one page.
 */
const READER = /(^|[_-])(scrape|extract|fetch)([_-]|$)/;

export function isPageReaderTool(name: string): boolean {
  return READER.test(name.toLowerCase());
}
