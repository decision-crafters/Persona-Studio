# Quickstart: Research Runs (007)

How to prove the feature works end to end. Contracts: [run-engine.md](./contracts/run-engine.md),
[server-actions.md](./contracts/server-actions.md). Tables: [data-model.md](./data-model.md).

## Prerequisites

- 001 is done through R3 (live tools): tool sources, permissions, the MCP client factory
  and the fake MCP server (`pnpm mcp:fake`).
- pnpm 12.3.4 (`npx -y pnpm@12.3.4 …` if your global pnpm is older), Node 22+.
- For the real-search checks only: a Tavily account and API key (free tier). The key is
  entered in the app, never in `.env`.
- No new environment variables are needed on Vercel. A self-hosted deploy sets
  `WORKFLOW_TARGET_WORLD=@workflow/world-postgres` and uses the existing `DATABASE_URL`
  (research R11).

## Automated checks

```bash
npx -y pnpm@12.3.4 typecheck && npx -y pnpm@12.3.4 lint
npx -y pnpm@12.3.4 test:unit          # budgets, quote check, brief citations, grant rules
npx -y pnpm@12.3.4 test:integration   # steps on PGlite, owner scoping, promotion claim
npx -y pnpm@12.3.4 test:workflow      # full runs with @workflow/vitest + fake search MCP
npx -y pnpm@12.3.4 test:e2e           # V2–V5 below, AI_PROVIDER=mock
```

All of them run without network access and without a Tavily key.

## Manual validation

Run `npx -y pnpm@12.3.4 dev`, sign in, and use a persona with at least one knowledge source.

| #   | Requirement       | Steps                                                                                                                                                          | Expected                                                                                                                                                     |
| --- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| V1  | R2, C-08          | Persona → Tools → Add server: URL `https://mcp.tavily.com/mcp/`, transport HTTP, header `Authorization` = `Bearer <your key>` → Test connection                | Connected; Tavily's tools are listed. Note whether the search tool shows `read` (annotated) or `unknown`                                                     |
| V1b | R2, C-08          | Persona → Tools → Add server: URL `https://mcp.firecrawl.dev/v2/mcp`, transport HTTP, header `Authorization` = `Bearer <your key>` → Test connection           | Connected; `firecrawl_search`, `firecrawl_scrape` and `firecrawl_agent` (with its status tool) are listed as Read                                            |
| V2  | US1-1, FR-003     | Persona → Research → New run: "When was the first transatlantic telegraph cable completed?", Tavily search tool, default limits. If asked, allow the run grant | Steps appear live: searches, pages read, notes. The run ends `complete` with a brief                                                                         |
| V3  | US1-2, FR-005/006 | Open each citation chip in the brief                                                                                                                           | The source panel shows the quoted passage highlighted in the captured page text, with the page title and URL                                                 |
| V4  | US2-1/2, SC-003   | Approve one proposed source; reject another                                                                                                                    | Only the approved page appears under Knowledge (queued → ready). The rejected one is marked rejected and is not offered again                                |
| V5  | US3-1, FR-011     | Copy the run's URL, reload, then open it in a new signed-in window                                                                                             | Steps, brief, citations and proposal states are identical                                                                                                    |
| V6  | US1-3, FR-007     | Start a run with limits 20/40 and press Stop after the first two steps                                                                                         | The run ends `stopped`; the brief is marked incomplete and cites only notes taken before the stop                                                            |
| V7  | US4-1, SC-004     | Start a run with max searches = 1                                                                                                                              | Exactly one `search` step and one "limit reached" step; Tavily's dashboard shows one call for this run                                                       |
| V8  | US4-2             | Edit the Tavily tool source's header to an invalid key, start a run                                                                                            | The run ends `failed` with "The search tool "Tavily" is unavailable…", and the findings so far are kept                                                      |
| V9  | US1-4, FR-006     | Ask a question the web can't answer from fixtures (with the fake search source: "What is the lighthouse keeper's cat's name?")                                 | Brief says it couldn't answer, `grounded: false`, no citations                                                                                               |
| V10 | US3-2             | Delete a finished run whose source you approved in V4                                                                                                          | The run disappears; the approved knowledge source remains                                                                                                    |
| V11 | US5-1, FR-014     | New run with Tavily search and `tavily_research` (or `firecrawl_agent` with its status tool) as the source finder                                              | One `finder` step with a URL count; the persona reads suggested pages; the brief cites only verified passages and contains none of the service's report text |
| V12 | US5-2, FR-015     | New run with `firecrawl_scrape` as the fallback reader, on a question whose best page is script-heavy or a PDF                                                 | The page shows as read "via reader tool", counts once against the page limit, and its quotes open in the source panel                                        |

## Spike exit check (before any other 007 task)

Record the results of research R1's six spike checks in `specs/007-research-runs/spike.md`
(pass/fail plus evidence). If check 1, 2, 4 or 5 fails, stop and switch the plan to the
Queues fallback (research R1) before generating tasks.
