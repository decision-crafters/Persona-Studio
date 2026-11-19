# Research: Research Runs (Phase 0)

**Date**: 2026-10-24. R1 and R2 were decided by the owner (roadmap C-10, C-08). R3–R13
resolve the plan's open technical questions. Every decision lists its rationale and the
alternatives rejected.

## Verified package versions (npm, 2026-10-24)

| Package                    | Version | Use                                                          | Notes                                               |
| -------------------------- | ------- | ------------------------------------------------------------ | --------------------------------------------------- |
| `workflow`                 | 5.2.3   | durable runs: `"use workflow"`, `"use step"`, `start`, hooks | includes `workflow/next` (`withWorkflow`)           |
| `@ai-sdk/workflow`         | 2.0.84  | `WorkflowAgent`, `createModelCallToUIChunkTransform`         | peer `workflow ^5.1.0`, `zod ^4.1.8`                |
| `@workflow/world-postgres` | 5.0.5   | self-hosted World on the app's Postgres                      | optional; only for non-Vercel deploys               |
| `@workflow/vitest`         | 5.0.6   | in-process workflow tests (`waitForHook`, `waitForSleep`)    | dev dependency; peer `vitest >=3.1.0`               |
| `ai` (already installed)   | 7.0.149 | `tool`, `isStepCount`, `jsonSchema`                          | the spike confirms `@ai-sdk/workflow` pairs with it |

Tavily needs no package: it is reached through 001's MCP client (`@ai-sdk/mcp`) at
`https://mcp.tavily.com/mcp/` with an `Authorization: Bearer <key>` header.

## R1. Durable runs: build in 007 or wait for 003? (roadmap Q6, decided: C-10)

**Question.** A research run takes many steps (search, read, note), must survive a server
restart without repeating finished steps (FR-004, SC-005), must be stoppable (FR-007), and
shows progress (FR-003). Roadmap entry 003 (persona-to-persona runs) needs the same thing.

|                            | A. Vercel Workflow SDK + AI SDK `WorkflowAgent`                                                           | B. Hand-rolled step loop on Vercel Queues                     |
| -------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Already in repo            | No (new dependency and Next.js plugin)                                                                    | Yes: `@vercel/queue` drives ingestion (`lib/server/queue.ts`) |
| Resume after restart       | Built in: each step's result is recorded and replayed                                                     | Build it: persist each step, make every step idempotent       |
| Approval pause             | Built in: a tool with `needsApproval` suspends the run until the owner answers, even days later           | Build it: stop the loop, store state, re-enqueue on decision  |
| Progress stream            | Built in: `getWritable()`, namespaced streams, resume from an index                                       | Build it: poll Postgres or add SSE                            |
| Stop a run                 | Built in: cancel a run                                                                                    | Build it: a cancelled flag checked each step                  |
| Fits constitution          | Reference stack already names "durable workflows for multi-persona runs; queues for ingestion"            | Fits Principle VII; no new dependency                         |
| Self-hosting (Principle I) | Postgres World (`@workflow/world-postgres`, set with `WORKFLOW_TARGET_WORLD`); Local World in dev         | Same as ingestion today                                       |
| Testing                    | `@workflow/vitest` runs workflows in-process; `vi.mock()` does not work inside workflow integration tests | Existing Vitest + PGlite setup                                |

- **Decision**: A, built in 007 as a shared run engine (`lib/server/runs/`) that 003 reuses.
- **Rationale**: B re-builds replay, approval waits, streaming and cancel by hand, and each
  is a trust boundary needing its own tests (Constitution IX).
- **Gate: spike first** (task 1 of the plan, one day, throwaway branch). It must prove:
  1. `WorkflowAgent` runs with the Ollama model from `getChatModel()`
     (`@ai-sdk/openai-compatible` provider instance, which the docs say `model` accepts)
     inside the workflow sandbox, and with `createMockChatModel()` in tests.
  2. Tavily, connected as a 001 tool source, can be called from a `"use step"` tool with
     the per-request MCP client opened and closed inside that step.
  3. A tool with `needsApproval` suspends the run and resumes exactly once. 007 v1 exposes
     no write tools (R4), so this proves the engine for 003 and 008, not a 007 feature.
  4. A forced restart mid-run does not repeat a completed search (SC-005).
  5. The Local World works in dev and tests; the Postgres World works against a real
     Postgres (`DATABASE_URL`).
  6. Whether Tavily's search tool carries `readOnlyHint: true` (decides the R4 path).
     **Answered 2026-11-15 (live `tools/list`, keyless):** yes. Tavily (`tavily-mcp` 4.1.5)
     marks all five tools `readOnlyHint: true`, and Firecrawl (`firecrawl-fastmcp` 3.40.0)
     marks its keyless tools the same way (R2). Neither needs the run grant; R4 stays for
     services that don't annotate.
  7. `tavily_research` called through MCP from a step: whether it returns within the call
     (the REST API queues a task) and whether its result carries page addresses (R14).
  8. `firecrawl_agent` started and polled with `firecrawl_agent_status` from steps,
     within a bounded wait (R14).
  9. The exact Tavily header format for an API key, and whether 010's OAuth sign-in
     connects either service without a pasted key.
     Checks 7–9 shape US5 only; they don't decide go/no-go.
- **Fallback**: if 1, 2, 4 or 5 fails, 007 uses option B, and C-10 is reopened for 003.
- **Alternatives rejected**: waiting for 003 (delays research with no design benefit).

## R2. Web search vendor (roadmap Q5, decided: C-08)

- **Decision**: Tavily, connected as an encrypted MCP tool source on the persona (001
  `tool_sources`, header `Authorization`, value `Bearer <key>`). Never a deployment env var.
- **Rationale**: official remote MCP server, free tier without a card; owner's choice.
- **Alternatives**: Exa, Brave Search. Both still work because research only needs "a
  connected tool the owner picked as the search tool" (FR-013).
- **To confirm in the spike**: current free-tier credits and the search tool's name and schema.
- **Update 2026-11-15 (owner):** Tavily **and Firecrawl** are the documented services.
  Checked live with each keyless endpoint (`tools/list`):

  |             | Tavily `https://mcp.tavily.com/mcp/`                                                                                            | Firecrawl `https://mcp.firecrawl.dev/v2/mcp`                                                               |
  | ----------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
  | Search      | `tavily_search` (snippets and URLs; domain, date, topic filters)                                                                | `firecrawl_search` (title, URL, description; domain and category filters)                                  |
  | Read        | `tavily_extract`, `tavily_crawl`, `tavily_map`                                                                                  | `firecrawl_scrape` (also script-heavy pages), `firecrawl_parse` (PDF, documents); crawl and map need a key |
  | Research    | `tavily_research` (`input`, `model`: mini/pro/auto; 20 requests a minute)                                                       | `firecrawl_agent` + `firecrawl_agent_status` (async job)                                                   |
  | Annotations | all `readOnlyHint: true`                                                                                                        | keyless tools `readOnlyHint: true`                                                                         |
  | Auth        | `Authorization` header, `?tavilyApiKey=` in the URL, or OAuth                                                                   | `Authorization: Bearer` ("never in the server URL"), or OAuth (`/v2/mcp-oauth`)                            |
  | Free use    | keyless header `X-Tavily-Access-Mode: keyless` (search, extract; rate-limited, for exploration); free key 1,000 credits a month | keyless (scrape, search, parse; rate-limited); Agent 5 free runs a day                                     |

  Keys go in the encrypted `Authorization` header, never in the URL. Keyless modes are
  for trying the services, not for production. Sources: docs.tavily.com/documentation/mcp,
  /keyless, /api-reference/endpoint/research; docs.firecrawl.dev/mcp-server/tools,
  /features/agent; github.com/firecrawl/firecrawl-mcp-server.

## R3. Reading pages: built-in reader, not the search vendor's extract tool

_(2026-11-15: the built-in reader stays the default; a vendor reader is an optional fallback for skipped pages, R14.)_

- **Decision**: an internal `read_page` tool (like 001's internal `propose_memory`) that
  calls the existing `fetchUrlDocument()` (`lib/server/ingestion/fetch-url.ts`): the SSRF
  guard (`assertPublicHttpsUrl`, `guardedFetch`), Readability extraction, and size limits.
- **Rationale**: same extraction as URL knowledge sources, so a promoted source matches what
  the owner reviewed; the SSRF guard applies to every page the model asks for; costs no
  search credits; works with any search vendor (FR-013).
- **Alternatives rejected**: Tavily's extract tool (spends credits, bypasses the SSRF guard
  and our extraction, and ties research to one vendor).

## R4. Letting a search tool run without per-call approval

001 classifies a tool `read` only when the MCP server marks it `readOnlyHint: true`.
Unmarked tools are `unknown` and can never be `auto` (001 FR-021). A run that asks for
approval on every search would be unusable.

- **Decision**:
  - If the chosen search tool is `read` with permission `auto`, the run uses it directly.
  - Otherwise the start dialog asks for a **run-scoped grant**: "Allow up to N calls to
    `<tool>` in this run", where N is the run's search limit. The grant is stored on the
    run (`runs.search_grant = 'run_grant'`, `granted_at`) and is spent through the same
    search budget (R6), for this run only. It never changes the tool's saved permission.
  - Tools classified `write`, or any tool other than the one chosen search tool, are never
    given to a research run in v1.
- **Rationale**: searching changes nothing lasting, so Constitution IV is not engaged, but
  001 chose caution for unmarked tools. A bounded, explicit, per-run grant keeps that
  caution and makes runs usable. Recorded in the plan's Complexity Tracking.
- **Alternatives rejected**: loosening 001's classification (weakens a trust boundary for
  chat too); approving every call (unusable); trusting tool names (not verifiable).

## R5. Run engine shape

- **Decision**:
  - A generic `runs` table (the "phase 3 hook" in 001 data-model.md) with `kind = 'research'`.
    003 adds kinds later. Research-specific rows hang off `run_id`.
  - Postgres is the source of truth for what the UI shows: every step writes a
    `research_steps` row inside its own `"use step"` function, so a reload reads the
    database and never depends on the stream.
  - The workflow's namespaced stream (`getWritable({ namespace: 'progress' })`) carries
    live step events. The page reads persisted steps, then attaches to the stream from
    the next index.
  - Code layout: `lib/server/runs/` holds the engine (start, stop, grants, limits) and
    `lib/server/runs/research/` holds the research workflow, steps and brief builder.
    `next.config.mjs` is wrapped with `withWorkflow()`.
- **Rationale**: reload-safe and testable without the Workflow runtime (Principle VII,
  IX); 003 inherits a table that is already in the roadmap's data plan.
- **Alternatives rejected**: workflow event log as the UI's source of truth (needs
  hydration, is World-specific, and leaks engine details into the UI).

**Amended in PR4 (2026-11-19): polling instead of the progress stream.** The run page
re-renders the run from Postgres every 2 s while it is queued or running, and stops when it
ends. Every step is already persisted before it is shown (above), so this shows the same
steps as the stream would, survives reloads and new tabs with no event index, and needs no
long-held connection or extra route. `ResearchRunView` has no `progressIndex`, and
`app/api/research/runs/[runId]/stream` (contracts/http-routes.md) is not built. Revisit if
2 s feels slow in the live check.

## R6. Enforcing limits (FR-009, SC-004)

- **Decision**:
  - Each search or page read first claims budget:
    `UPDATE runs SET searches_used = searches_used + 1 WHERE id = $1 AND searches_used < max_searches RETURNING …`
    (same for pages). Zero rows means no call is made. The tool returns
    `{ limitReached: true }` and the run records `limit_reached`.
  - The agent loop also has a hard stop:
    `stopWhen: isStepCount(maxSearches + maxPages + notesAllowance + 2)`.
  - Defaults: 5 searches, 10 pages. Caps: 20 searches, 40 pages. A default run spends at
    most 5 Tavily basic-search credits.
- **Rationale**: the database enforces the limit, not the model; a replayed step re-reads
  its recorded result instead of claiming twice.
- **Alternatives rejected**: counting in workflow memory (lost across replays); relying on
  `stopWhen` alone (counts model calls, not searches).

## R7. Grounded briefs: verified quotes as passages (FR-006, SC-002)

- **Decision**:
  - The agent records evidence with an internal `take_note({ pageId, quote, note })` tool.
    A quote is accepted only if it appears verbatim (whitespace-normalized) in that page's
    captured text. Rejected quotes are logged as a step and not stored.
  - The final "compose brief" step gives the model the accepted notes as numbered passages
    and reuses `buildCitations()` (`lib/server/ai/citations.ts`). Invalid markers never
    become citations.
  - With no accepted notes, the brief is `grounded: false` and says the question could not
    be answered (US1 scenario 4).
- **Rationale**: reuses 001's marker-to-citation pipeline; blocks fabricated quotes at the
  source; every citation points at captured text (FR-005).
- **Alternatives rejected**: chunk-and-rank captured pages at brief time (more machinery,
  weaker link between what the agent read and what it cites).

## R8. Untrusted content (FR-010, SC-006)

- **Decision**:
  - Search results and page text reach the model only as tool results, wrapped in the same
    "untrusted data" framing as 001's tool results (T086). Run instructions come from a new
    `buildResearchInstructions()` next to `buildInstructions()`.
  - The persona's boundaries are included and cannot be overridden.
  - The only tools a run has are search (bounded), `read_page` (SSRF-guarded and
    bounded) and `take_note` (writes only to this run). A planted instruction therefore
    has nothing harmful it can trigger.
- **Rationale**: defense in depth. The tool surface is the real boundary, not the prompt.

## R9. Stopping a run (FR-007)

- **Decision**:
  - Stop is cooperative first. `stopResearchRun` sets `runs.stop_requested = true`; every
    tool step checks it and returns `{ stopped: true }`, and a custom `stopWhen` ends the
    loop when a tool result says so.
  - The brief is then composed from the notes so far and marked `incomplete`.
  - If the run hasn't stopped within 60 s, the run is cancelled through the World
    (`run_cancelled` event) and marked `stopped` without a brief.
- **Rationale**: keeps findings (FR-007) instead of discarding them with a hard cancel.

## R10. Errors and quotas (US4 scenario 2)

- **Decision**:
  - The MCP call step maps HTTP 429 to `RetryableError` with `retryAfter`, honoring the
    vendor's header and defaulting to 30 s.
  - Auth failures, payment-required or quota-exhausted responses, and an unreachable source
    after retries map to `FatalError`. The run ends `failed` with
    `error = 'tool_source_unreachable'` and the source's name, and keeps its findings.
  - A failed page read is a `skip` step with its reason; the run continues.

## R11. Worlds per environment (Principle I, VII)

| Environment        | World                            | Setup                                                                      |
| ------------------ | -------------------------------- | -------------------------------------------------------------------------- |
| Vercel             | Vercel World (automatic)         | none; no new required secret                                               |
| Self-hosted Node   | Postgres World                   | `WORKFLOW_TARGET_WORLD=@workflow/world-postgres` + existing `DATABASE_URL` |
| Local dev (PGlite) | Local World                      | default outside Vercel; data dir ignored by git                            |
| Tests              | Local World / `@workflow/vitest` | in-process                                                                 |

The one-click deploy keeps its three secrets (`OLLAMA_API_KEY`, `BETTER_AUTH_SECRET`,
`APP_ENCRYPTION_KEY`). `experimental_toolApprovalSecret` is not used in 007 (no write
tools); 003 or 008 will decide on it when they need signed approvals.

## R12. Promoting a source to knowledge (FR-008, SC-003)

- **Decision**:
  - `decideSourceProposal({ proposalId, decision })` with `approve` calls the existing
    `addUrlSource()` for that persona. That reuses the SSRF guard, the workspace-host
    refusal and ingestion.
  - The proposal moves to `approved` in the same transaction as the source insert, so
    each approval creates exactly one source.
  - Duplicates: a proposal whose normalized URL matches a non-deleted source of the
    persona is created as `already_in_knowledge` and can't be approved.
- **Known difference**: ingestion fetches the page again, so the knowledge version can
  differ from the captured text. Brief citations always show the captured passage.
- **Alternative rejected for v1**: seeding version 1 from the captured text (a new
  ingestion path for little gain). Revisit if owners report differences.

## R13. Test strategy (Constitution IX)

- **Unit** (`tests/unit/`): budget claims (pure helpers), quote verification,
  brief citation building over notes, research instructions, URL normalization, grant rules.
- **Integration** (`tests/integration/`, PGlite):
  - Every step function, called directly (without the compiler, `"use step"` is a no-op):
    claims stop at the limit under concurrency, replay doesn't double-count, stop requests
    are honored, quotes are verified.
  - Repos are owner-scoped, another persona can't see a run, and promotion approves
    exactly once.
- **Workflow** (new Vitest project `workflow` with `@workflow/vitest`): one end-to-end
  run with `createMockChatModel`-style scripted tool calls, a fake search MCP server
  (extends `tests/fake-mcp/` from T075 with a `web_search` tool) and an injected page
  fetcher. Restart-resume (SC-005) and planted-instruction (SC-006) cases. No `vi.mock`.
- **E2E** (Playwright, `AI_PROVIDER=mock`): start a run, watch steps, open a citation,
  approve one source (quickstart V2–V5). Pages come from a test-only fetcher that is
  enabled only when `AI_PROVIDER=mock` and `NODE_ENV !== 'production'`.

**Sources.**
[Workflow worlds](https://app.unpkg.com/workflow@5.2.0/files/docs/configuration/worlds.mdx) ·
[Deploying Workflow](https://app.unpkg.com/workflow@5.2.0/files/docs/deploying.mdx) ·
[useworkflow.dev deploying](https://useworkflow.dev/docs/deploying) ·
[Self-host question (Railway)](https://station.railway.com/questions/is-it-possible-to-selfhost-vercel-workfl-854eaa0d) ·
[What is WorkflowAgent](https://vercel.com/kb/guide/what-is-workflowagent) ·
[DurableAgent to WorkflowAgent](https://vercel.com/kb/guide/durableagent-to-workflowagent) ·
[Agent approval workflow guide](https://vercel.com/kb/guide/agent-approval-workflow-stack-guide) ·
[Human in the loop cookbook](https://app.unpkg.com/workflow@5.2.0/files/docs/cookbook/agent-patterns/human-in-the-loop.mdx) ·
[Tavily MCP](https://github.com/mcp/tavily-ai/tavily-mcp) ·
installed docs: `node_modules/ai/docs/03-agents/07-workflow-agent.mdx` (model accepts a
provider instance; `needsApproval`; `experimental_toolApprovalSecret`; no default step limit).

## R14. Using the services' own research and reading tools (owner, 2026-11-15, option A)

**Question.** Tavily (`tavily_research`) and Firecrawl (`firecrawl_agent`) can research a
question themselves, and both can read pages the built-in reader can't. Should runs use them?

- **Decision**:
  - **Source finder (optional, per run).** The owner may pick one read-only research tool.
    After `beginRun`, a `findSources` step calls it once with the question and scope note,
    then extracts the `https` URLs from its result (text and structured fields),
    normalizes and deduplicates them, drops private, internal and non-HTTPS addresses
    (`assertPublicHttpsUrl`), and keeps at most `max_pages` of them. They are given to the
    agent as untrusted "suggested pages"; the agent still calls `read_page` and `take_note`.
    The report text is discarded: not stored, not shown, never part of the brief. The call
    is claimed once (`finder_used`), so a replay never calls it twice.
  - **Async finders.** If the chosen finder returns a job id (Firecrawl's agent), the owner
    also picks its status tool. The step polls it with a durable sleep and backoff, for at
    most 5 minutes; on timeout the run continues with search alone (a `finder` step with
    the reason).
  - **Fallback reader (optional, per run).** The owner may pick one read-only reading tool.
    When the built-in reader skips a page (non-HTML, empty extraction, script-only), and
    the page is under the limit, `read_page` calls the reader tool with the URL, after the
    public-HTTPS check. The same page claim covers it (no second charge). Its text is
    captured as the snapshot (`research_pages.fetched_via = 'reader_tool'`) and quotes are
    verified as for any page.
  - Both tools follow R4's rules: read-only and `auto`, or the run grant. Write tools are
    never offered. Each is its own optional choice; none is required.
- **Rationale**: the services find strong sources fast and can read pages we can't, but
  their reports can't be traced claim by claim to captured passages. Using only their
  addresses keeps every brief claim verified (Constitution III, FR-006, SC-007), while
  still gaining their search quality.
- **Alternatives rejected**: showing the vendor report as the brief or labelled
  "unverified" (option C: needs a Constitution III decision, and mixes grounded and
  ungrounded text); ignoring the features (option B: leaves source quality on the table).
- **Costs**: one finder call per run. Tavily research reportedly costs about 4–250
  credits (third-party figures; confirm on tavily.com); Firecrawl's agent typically uses a
  few hundred credits, with 5 free runs a day. The start dialog says the finder spends the
  service's credits.
