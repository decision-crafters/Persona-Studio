# Live check: 007 Research runs

**Task**: T062. **Where**: the owner's production deployment (Vercel), with the owner's own
Tavily and Firecrawl keys. Checks and expected results are in `../quickstart.md` (V1–V11).
Results use generic words only (C-13): no account, deployment, persona or key names.

| ID  | Result  | Date       | What was seen                                                                                                                                                                                                                                                                                                                                                          |
| --- | ------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V1  | pass    | 2026-11-19 | Tavily added as a tool source with a Bearer header; connected and listed `tavily_search`, `tavily_extract`, `tavily_crawl`, `tavily_map`, `tavily_research`, all Read, all Off by default.                                                                                                                                                                             |
| V1b | pass    | 2026-11-19 | Firecrawl added the same way; connected and listed `firecrawl_search`, `firecrawl_scrape`, `firecrawl_parse`, all Read, all Off by default.                                                                                                                                                                                                                            |
| V2  | pass    | 2026-11-19 | With `tavily_search` at Needs approval, the Research page offered it first as "(web search)". A run with limits 3/5 and the run grant (a different public question from the quickstart's) ran in about 30 s: 1 search (10 results), 3 pages (2 official-site pages skipped as unreadable), 5 verbatim notes, status Complete, a grounded brief with citations [1]–[5]. |
| V3  | pass    | 2026-11-19 | A citation chip opened the source passage: page title, a link to the page, and the verified quote highlighted in its context. Findings: the panel opened out of view without moving focus, and its link looked like plain text (fixed in the follow-up PR); quotes keep the source's own footnote markers, such as `[9]`, verbatim.                                    |
| V5  | pass    | 2026-11-19 | The finished run's address, opened fresh in a new tab of the same signed-in browser, showed the same status, steps, brief and citations.                                                                                                                                                                                                                               |
| V7  | pending |            |                                                                                                                                                                                                                                                                                                                                                                        |
| V8  | pending |            |                                                                                                                                                                                                                                                                                                                                                                        |

## Also seen on 2026-11-19

- A first run, on a persona whose Google Drive source needed signing in again, stayed
  "Researching" with no steps: the start step failed, and its retry skipped because the run
  was already marked running. Fixed in #137 (the run now fails with the reason, and Stop
  ends a run whose workflow has ended); after deploy, Stop cleared that run with a message.
- The search tool picker offered every read tool and chose one that can't search. Fixed in
  #138 (web search first, only tools that can search).
