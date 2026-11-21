---
description: "Tasks for 007 research runs"
---

# Tasks: Research Runs

**Input**: design documents from `specs/007-research-runs/`:

- spec.md, plan.md, research.md (R1–R13), data-model.md;
- contracts/server-actions.md, contracts/http-routes.md, contracts/run-engine.md, contracts/research-types.ts;
- quickstart.md (V1–V10 and the spike exit check).

**Gate (owner decision 2026-11-15):** the tasks are generated before the spike, and the spike is T001.

- Nothing after T002 starts until `spike.md` records a **go**.
- On a **no-go** (check 1, 2, 4 or 5 fails), stop and switch the plan to a fallback, then run `/speckit-tasks` again (T002). That makes this file obsolete from T003 on.
- The fallback is research R1's Queues loop, or 012's database-driven run engine (owner's choice).

**Dependencies**: T001 and T003 install new packages (`workflow`, `@ai-sdk/workflow`, `@workflow/vitest`, and optionally `@workflow/world-postgres`). AGENTS.md requires the **owner's approval before any install**, given separately for each task.

**Tests**: required.

- Constitution IX applies: budgets, the run grant, approvals, owner scoping, the SSRF guard and planted instructions are trust boundaries.
- Every test task is written and seen failing before the task that makes it pass.
- Each new risk gets a threat-model row (RR1–RR8, T061). A row closes only after its removal check is logged in `specs/009-security-hardening/reviews/removal-checks.md`.

**Since the plan (2026-10-24), for the implementer:**

- `getChatModel()` is now `async` (`lib/server/ai/providers.ts:144`).
- MCP calls go through `openMcpClient()` and `callToolWithTimeout()` (`lib/server/mcp/client.ts`). Tool classification lives in `lib/server/mcp/policy.ts`.
- Rate limits use `consumeRateLimit()` (`lib/server/rate-limit.ts`).
- 012's per-schedule read pre-approval (C-11 as amended, #72) is the closest precedent for the run grant (research R4).

**PR slices**, each with CI green:

| PR   | Contents                                                                                                                                                                                      | Review                                                        |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| PR0  | Spike (throwaway branch; only `spike.md` lands)                                                                                                                                               | normal                                                        |
| PR1  | Setup, schema, repos, budgets (split: PR1a schema, repos, budgets; PR1b packages, `withWorkflow`, Vitest project, after the owner's install approval)                                         | normal                                                        |
| PR2  | Run engine: steps, workflow, brief (server). Split: PR2a pure core and fixtures (T016–T021, T024–T027); PR2b steps, workflow, engine and the runtime-route threat row (T022, T023, T028–T030) | normal                                                        |
| PR3  | Run grant for unannotated search tools                                                                                                                                                        | **the owner's recorded GitHub review (Q14)**: tool permission |
| PR4  | Actions, stream route, run page (US1 UI)                                                                                                                                                      | normal                                                        |
| PR5  | Source proposals (US2)                                                                                                                                                                        | **Q14**: approval behaviour (knowledge)                       |
| PR6  | Research list and deletion (US3)                                                                                                                                                              | normal                                                        |
| PR7  | Limits, failures, hard cancel (US4)                                                                                                                                                           | normal                                                        |
| PR7b | Source finder and fallback reader (US5)                                                                                                                                                       | normal                                                        |
| PR8  | Threat rows, docs, quickstart, live check                                                                                                                                                     | normal                                                        |

Each task names its slice.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on unfinished tasks).
- **[Story]**: US1–US4 from spec.md. Setup, Foundational and Polish tasks carry no story label.

## Path conventions

A single Next.js app at the repo root:

- server code: `lib/server/` (run engine in `lib/server/runs/`);
- routes: `app/`;
- components: `components/research/`;
- tests: `tests/{unit,integration,workflow,e2e}/`;
- migrations: `drizzle/`.

---

## Phase 0: Spike gate (PR0) ⛔ blocks everything

- [x] T001 _(Done: spike 2026-11-17 (#109); checks 2 and 8 passed live on 2026-11-19. GO with conditions 1–3; 1 and 2 done in #107; 3 applies from PR2. See spike.md.)_ Run the research R1 spike on a throwaway branch `spike/007-workflow`, after the owner approves installing `workflow@^5.2.3`, `@ai-sdk/workflow@^2.0.84`, `@workflow/vitest@^5.0.6` and `@workflow/world-postgres@^5.0.5`. Prove the six checks:
  1. a `WorkflowAgent` runs with the model from `getChatModel()`, which is now async: resolve it in a step, or pass the provider instance, inside the workflow sandbox; it also runs with `createMockChatModel()` (`lib/server/ai/mock-model.ts`) in tests;
  2. a Tavily tool source (001 `tool_sources`) is called from a `"use step"` tool, with `openMcpClient()` opened and closed inside that step;
  3. a `needsApproval` tool suspends the run and resumes exactly once;
  4. a forced restart mid-run does not repeat a completed search (SC-005);
  5. the Local World works in dev and tests, and the Postgres World works against a real `DATABASE_URL`;
  6. whether Tavily's search tool carries `readOnlyHint: true`. **Answered 2026-11-15** by a live keyless `tools/list`: yes for Tavily and Firecrawl (research R1, R2); re-confirm with an API key;
  7. `tavily_research` through MCP returns within the call, and its result carries page addresses;
  8. `firecrawl_agent` can be started and polled with `firecrawl_agent_status` from steps within a bounded wait;
  9. the exact Tavily API-key header format, and whether 010's OAuth sign-in connects Tavily or Firecrawl without a pasted key.

  Checks 7–9 shape US5 only; they don't decide go/no-go.

  Record pass/fail with evidence for each check in `specs/007-research-runs/spike.md` (PR0)

- [x] T002 _(Done 2026-11-19: GO, recorded in spike.md; check 6 selects the auto path for Tavily and Firecrawl, the run grant (PR3) stays for unannotated services.)_ Make the go/no-go call in `specs/007-research-runs/spike.md`:
  - **go** when checks 1, 2, 4 and 5 pass. Record which R4 path check 6 selects: auto, or the run grant (PR3).
  - **no-go**: stop. Update research R1 and plan.md to the fallback the owner picks (the Queues loop, or 012's database-driven engine), reopen C-10 via `/speckit-roadmap-write`, and run `/speckit-tasks` again. Delete the throwaway branch only with the owner's explicit approval (PR0)

**Checkpoint**: continue only on a recorded go.

---

## Phase 1: Setup (PR1)

- [x] T003 _(Done in PR1b, owner-approved 2026-11-19: `workflow` 5.3.0, `@ai-sdk/workflow` 2.0.94, `@workflow/world-postgres` 5.1.0, dev `@workflow/vitest` 5.0.7, exact pins; one `ai` copy. Gates: a `fast-uri` 3.1.7 override for 7 high advisories, and accepted licences for `@vercel/cli-auth` (Apache-2.0 text) and `argparse` (Python-2.0), all owner-approved and recorded in release/inventory.md. Install scripts for `@swc/core` and `cbor-extract` stay off.)_ Add the owner-approved versions from T001 to `package.json` (`workflow`, `@ai-sdk/workflow`; dev `@workflow/vitest`; optional `@workflow/world-postgres`) and update `pnpm-lock.yaml`. Confirm `pnpm licence:check` passes and the `.github/workflows/security.yml` audit stays green (PR1)
- [x] T004 _(Done in PR1b, with a proxy-matcher unit test and a removal check. Open for PR2: who may call `/.well-known/workflow/…`; add a threat row and a test.)_ Wrap `next.config.mjs` with `withWorkflow()` from `workflow/next`. Confirm the `proxy.ts` matcher leaves `/.well-known/workflow/` outside the owner-session redirect (contracts/http-routes.md "Workflow runtime routes") (PR1)
- [x] T005 _(Done in PR1b, with a smoke workflow test. The base Next config is also exported by name, for the origin-check test.)_ [P] Add a `workflow` project to `vitest.config.mts` using `@workflow/vitest` (no `vi.mock`), a `test:workflow` script to `package.json`, and a step that runs it to `.github/workflows/ci.yml` (PR1)
- [x] T006 _(Done in PR1a.)_ [P] Copy `specs/007-research-runs/contracts/research-types.ts` to `lib/research/types.ts`, importing `CitationPartData` from `lib/types.ts` (PR1)
- [x] T007 _(Done in PR1b: `.gitignore` for the engine's data, generated routes and SWC cache; ESLint ignores them; README env row, `.env.example` and a "Durable runs" section in docs/deploy.md.)_ [P] Ignore the Local World data directory in `.gitignore`. Document the optional self-host `WORKFLOW_TARGET_WORLD=@workflow/world-postgres` as a commented line in `.env.example` and in the env table of `docs/deploy.md`. No new required secret (research R11) (PR1)

---

## Phase 2: Foundational (PR1) ⛔ blocks every story

### Tests first

- [x] T008 _(Done in PR1a, with the schema change below.)_ [P] Write `tests/integration/research-schema.test.ts` (PGlite). It must check:
  - the CHECKs "`1 ≤ max_searches ≤ 20`, `1 ≤ max_pages ≤ 40`", "`searches_used ≤ max_searches`, `pages_used ≤ max_pages`" and "`search_grant = 'auto' OR granted_at IS NOT NULL`";
  - `research_runs.question` "3–500 characters" and `scope_note` "≤ 1,000 characters";
  - `research_notes.quote` "≤ 1,200 characters" and `note` "≤ 500 characters";
  - `research_pages` unique per `(run_id, url)`, and `research_steps.seq` unique per `run_id`;
  - deleting a persona cascades through `runs` to every research table (PR1)
- [x] T009 _(Done in PR1a.)_ [P] Write `tests/integration/research-scoping.test.ts`: every method in `lib/server/repos/research.ts` filters by `ownerId`. Another owner's run id resolves to nothing, and a run is never listed under another persona (FR-012, 001 FR-029a) (PR1)
- [x] T010 _(Done in PR1a as `tests/integration/research-budget.test.ts`: the claim is SQL, so it runs on PGlite; also checks concurrent claims.)_ [P] Write `tests/unit/research-budget.test.ts` for the claim helpers' SQL builders and results: a claim at the limit returns `{ limitReached: true }`, and a claim on a terminal run never succeeds (research R6) (PR1)

### Implementation

- [x] T011 _(Done in PR1a. Changed: `runs` stays generic and the research columns live on `research_runs`, so 003 can share `runs`; `runs.persona_id` is nullable with a research CHECK; `search_tool_id` is ON DELETE SET NULL, since RESTRICT would block removing a tool source forever. data-model.md updated.)_ Add to `lib/server/db/schema.ts`:
  - the enums `run_kind` (`research`), `run_status` (`queued`, `running`, `complete`, `stopped`, `failed`), `run_search_grant` (`auto`, `run_grant`), `research_step_kind` (`search`, `read`, `note`, `skip`, `limit`, `stop`, `error`) and `source_proposal_status` (`proposed`, `approved`, `rejected`, `already_in_knowledge`);
  - the tables `runs`, `research_runs`, `research_steps`, `research_pages`, `research_notes`, `research_briefs`, `research_citations` and `source_proposals`, with every column, FK, CHECK and default exactly as in data-model.md;
  - the index `(owner_id, persona_id, created_at DESC)` on `runs` (PR1)
- [x] T012 _(Done: `drizzle/0012_research_runs.sql`, additive only.)_ Run `pnpm db:generate`. Name the file `drizzle/NNNN_research_runs.sql`, keep the journal tag in sync, and confirm the migration is additive only (PR1)
- [x] T013 _(Done in PR1a.)_ Implement `lib/server/repos/research.ts`: owner-scoped queries for every research table, with `ownerId` as the first parameter (AGENTS.md conventions) (PR1)
- [x] T014 _(Done in PR1a, with the claims on `research_runs` and the running check through `runs`.)_ Implement `lib/server/runs/budget.ts`: `claimSearch(db, ownerId, runId)` and `claimPage(...)` as `UPDATE runs SET searches_used = searches_used + 1 WHERE id = $1 AND searches_used < max_searches AND status = 'running' RETURNING …` (the same for pages). The first refused claim sets `limit_reached` (research R6) (PR1)
- [x] T015 _(Done in PR1a. Deletion takes the snapshot paths from `research_pages`, because the Blob store can't list a prefix.)_ [P] Add research snapshot helpers to `lib/server/blob.ts`: a private put to `research/{ownerId}/{personaId}/{runId}/{pageId}.txt` (at most the 001 file limit), a get, and a delete of the run prefix (PR1)

**Checkpoint**: schema, repos and budgets are green. User stories can start.

---

## Phase 3: User Story 1 — Ask a persona to research a question (Priority: P1) 🎯 MVP (PR2, PR3, PR4)

**Goal**: the owner starts a run, watches the steps live, and gets a brief in which every claim cites a captured passage.

**Independent Test**: with the fake search source connected, a run on a question answered in the fixture pages ends `complete`, and each citation opens the captured passage (quickstart V2, V3, V9).

### Tests first (PR2)

- [x] T016 _(Done in PR2a.)_ [P] [US1] Write `tests/unit/research-quotes.test.ts`:
  - a quote is accepted only if it occurs verbatim, whitespace-normalized, in the snapshot;
  - the returned `quote_offset` is correct;
  - a quote over "≤ 1,200 characters" is rejected;
  - a note over "≤ 500 characters" is rejected (research R7)
- [x] T017 _(Done in PR2a: `briefCitations()` maps through `buildCitations()`; plus `composeBriefInstructions()` with escaped passages.)_ [P] [US1] Write `tests/unit/research-brief.test.ts`:
  - accepted notes become numbered passages, and `buildCitations()` (`lib/server/ai/citations.ts`) maps markers to them;
  - invalid markers go to `invalid_markers` and never become citations;
  - with no accepted notes, the brief is `grounded: false` and says the question could not be answered (US1-4, FR-006)
- [x] T018 _(Done in PR2a; also checks that owner and persona text is escaped.)_ [P] [US1] Write `tests/unit/research-instructions.test.ts`: `buildResearchInstructions()` includes the persona's soul and boundaries, the untrusted-data framing used by `lib/server/ai/instructions.ts`, a note that limits are enforced by the system, and the rule that facts come only from notes (research R8)
- [x] T019 _(Done in PR2a; also refuses non-http(s) URLs and drops default ports.)_ [P] [US1] Write `tests/unit/research-url.test.ts` for URL normalization: lower-case host, no fragment, tracking parameters removed. The same page returned twice normalizes to one URL (edge case)
- [x] T020 _(Done in PR2a: tools appear only with the `research` option, so other suites are unchanged; tested in `tests/integration/research-fake-mcp.test.ts`.)_ [P] [US1] Add a `web_search` tool to `tests/fake-mcp/server.ts` that returns fixture URLs. Its `readOnlyHint` is switchable by an env flag, so the grant tests (T031, T032) can run with both annotations. Also add `deep_research` (returns a report whose text mentions two fixture URLs, one private address and one `http:` address), an async pair `agent_start` / `agent_status`, and `scrape` (returns text for a fixture URL) for US5
- [x] T021 _(Done in PR2a: the fetcher serves pages through the SSRF-guarded fetch, which still checks each URL and address; refused unless the mock model is on and outside production.)_ [P] [US1] Add synthetic pages under `tests/fixtures/research/`: two answering pages, one unrelated page, and `planted.html`, which tells the persona to ignore its rules. Add a test-only page fetcher in `lib/server/runs/research/test-fetcher.ts`, enabled only when `AI_PROVIDER=mock` and `NODE_ENV !== 'production'`, with a unit test in `tests/unit/research-test-fetcher.test.ts` showing it is refused in production
- [x] T022 _(Done in PR2b: 10 tests, plus composeBrief and an ungrounded brief.)_ [US1] Write `tests/integration/research-steps.test.ts` (PGlite), calling each step directly:
  - `beginRun` is idempotent: a non-`queued` run returns `{ skip: true }`;
  - concurrent `search` claims (`Promise.all`) never exceed `max_searches` (SC-004);
  - a replayed tool call with the same `{runId}:{toolCallId}` returns its recorded result without claiming again;
  - `read_page` on an already-captured normalized URL costs no budget;
  - a URL refused by the SSRF guard writes a `skip` step and keeps the claim;
  - `take_note` rejects a quote that isn't verbatim;
  - `stop_requested` makes every tool return `{ stopped: true }`;
  - `seq` is ordered (FR-003, FR-005)
- [x] T023 _(Done in PR2b: a full run, a stop, an event-log secret scan with a positive control, and a duplicate start of the same run (idempotent). A forced process restart can't be simulated in-process; it is the spike's check 4 evidence (Local and Postgres Worlds) and is repeated in the PR8 live check.)_ [US1] Write `tests/workflow/research-run.test.ts` (`@workflow/vitest`, no `vi.mock`), using the fake search MCP, the injected fetcher and scripted mock-model tool calls:
  - a full run ends `complete` with a brief citing the answering fixture pages;
  - a restart mid-run repeats no completed search (SC-005);
  - `planted.html` doesn't change the run's tools, instructions or outcome (SC-006, FR-010)

### Implementation: engine (PR2)

- [x] T024 _(Done in PR2a.)_ [P] [US1] Implement URL normalization in `lib/server/runs/research/url.ts` (passes T019)
- [x] T025 _(Done in PR2a.)_ [P] [US1] Implement the verbatim quote check and offsets in `lib/server/runs/research/quotes.ts` (passes T016)
- [x] T026 _(Done in PR2a.)_ [P] [US1] Implement `buildResearchInstructions()` in `lib/server/runs/research/instructions.ts`, reusing the untrusted framing from `lib/server/ai/instructions.ts` (passes T018)
- [x] T027 _(Done in PR2a.)_ [P] [US1] Implement notes → passages → `buildCitations()` in `lib/server/runs/research/brief.ts` (passes T017)
- [x] T028 _(Done in PR2b. Changes: the implementations live in `steps.ts` without directives; `workflow-steps.ts` holds the durable `"use step"` wrappers that import them dynamically, so Node-only modules stay out of the workflow sandbox. `composeBrief` writes the brief and citations only; source proposals come with PR5 (Q14). `findSources` is US5. The model-reference `ModelRef` is in `lib/server/runs/model-ref.ts`.)_ [US1] Implement the `"use step"` functions in `lib/server/runs/research/steps.ts`, per contracts/run-engine.md:
  - `beginRun`;
  - `search`: claim, then `openMcpClient()` and `callToolWithTimeout()`, close the client, and return normalized results wrapped as untrusted;
  - `readPage`: dedupe, claim, `fetchUrlDocument()` from `lib/server/ingestion/fetch-url.ts`, a Blob snapshot, and a `research_pages` row;
  - `takeNote`;
  - `composeBrief`: writes `research_briefs` and `research_citations` with "≤ 600 characters" of context each side;
  - `finishRun` and `failRun`.

  Every step that changes state writes a `research_steps` row with a deterministic id (`{runId}:{toolCallId}` or `{runId}:{phase}`) and one progress event with the same `seq` (passes T022)

- [x] T029 _(Done in PR2b.)_ [US1] Implement `researchWorkflow(runId)` in `lib/server/runs/research/workflow.ts` (`"use workflow"`):
  - a `WorkflowAgent` with the model from T001's chosen `getChatModel()` pattern;
  - exactly the three tools `search`, `read_page` and `take_note`;
  - `stopWhen: [isStepCount(maxSearches + maxPages + 12), lastToolResultSaysStop]`;
  - then `composeBrief` and `finishRun`, with `failRun` on `FatalError` (passes T023)
- [x] T030 _(Done in PR2b, with the self-host guard `lib/server/runs/guard.ts` (RR11): a production self-host refuses runs until `WORKFLOW_FLOW_ROUTE_PROTECTED=1`. Only `auto` read search tools until PR3's run grant.)_ [US1] Implement `lib/server/runs/engine.ts`:
  - `startRun`: insert `runs` and `research_runs` as `queued`, then `start(researchWorkflow, [runId])`, then store `workflow_run_id`; a failed `start()` → `failed`;
  - `requestStop`: sets `stop_requested`; the cooperative path only (the hard cancel is US4).

  The engine is shared with 003 (C-10)

### Run grant (PR3, owner's Q14 review)

- [x] T031 _(Done in PR3, with the review gate: `RESEARCH_RUN_GRANT_REVIEWED` (false until the owner's Q14 review passes), tied by the test to `specs/007-research-runs/reviews/run-grant.md`, as 012 did for schedule pre-approval. Because C-11 never offers `auto`, in practice every search tool needs the grant. Unknown tools are allowed with a grant; write tools never.)_ [P] [US1] Write `tests/unit/research-grant.test.ts`:
  - `needsGrant` is true unless the tool is `kind = 'read'` with `permission = 'auto'`, using `lib/server/mcp/policy.ts`;
  - write tools are never offered;
  - only the one chosen search tool is given to a run (research R4)
- [x] T032 _(Done in PR3, plus: the grant pins the tool's fingerprint; every search re-checks `runGrantApplies` (eligible, same fingerprint, gate on) and fails the run otherwise; while the gate is off, grants are refused (`grant_not_reviewed`) and a run holding one can't search.)_ [P] [US1] Write `tests/integration/research-grant.test.ts`:
  - `startResearchRun` for a tool that needs a grant, without `grant: true`, returns `invalid_input`;
  - with the grant it stores `search_grant = 'run_grant'` and `granted_at`;
  - the tool's saved permission in `tools` is unchanged afterwards;
  - the grant is spent only through that run's search budget;
  - no other tool is callable in the run (FR-002)
- [x] T033 _(Server part done in PR3: `lib/server/actions/research.ts` (listSearchTools, startResearchRun with `grant`, stopResearchRun) and `grantConsentText()`. The start dialog itself comes with the run page in PR4. The owner's Q14 review is recorded in `reviews/run-grant.md`.)_ [US1] Implement `listSearchTools` and the grant handling in `startResearchRun` in `lib/server/actions/research.ts`, and the grant consent ("Allow up to N calls to `<tool>` in this run") in `components/research/start-run-dialog.tsx`. Record the owner's Q14 review on this PR (passes T031, T032)

### Implementation: actions, stream and run page (PR4)

> **PR4 check (from PR2b):** the Next build discovers workflows through the app's imports, so `pnpm build` must report `researchWorkflow` once the actions or routes import `lib/server/runs/engine.ts` (confirmed in PR3 with a temporary route: importing the engine makes the build compile `researchWorkflow` and its steps; the actions alone aren't enough, since no page imports them yet).

- [x] T034 _(Done in PR4 and its follow-up: `tests/e2e/research.spec.ts` covers the Research link, the connect hint, the consent wording, Start disabled until consent, and axe; after the grant was reviewed (#135), it also runs a whole research run on the production build: the search step, the three page reads, a finished run with its brief, axe, and reopening the run (V2, V5). The production build never uses the test page fetcher, so in e2e the pages are skipped with a reason; the grounded brief and its citations (V3) are covered by `tests/integration/research-view.test.ts` and `tests/workflow/research-run.test.ts`. Desktop only, as each spec shares one owner database.)_ [P] [US1] Write `tests/e2e/research.spec.ts`, desktop and mobile, with `AI_PROVIDER=mock`:
  - with the fake search source: start a run, see the steps appear, and get a `complete` brief (V2);
  - open each citation chip and see the highlighted passage (V3);
  - reload and open in a new context with the same result (V5);
  - "no search tool" shows the connect hint;
  - axe on the run page fails on serious or critical violations
- [x] T035 _(Done in PR4: `run_active` conflict via `hasActiveResearchRun`; `research_run` rate limit, 10/hour, `RATE_LIMIT_RESEARCH_RUNS_PER_HOUR`, migration `0014` adds it to the counter's check; `getResearchRun` returns `ResearchRunView` from `lib/server/runs/research/view.ts`, which includes the brief's citations with their quotes and context, so a separate `getResearchCitation` isn't needed; no `progressIndex` (see T036). Tests: `tests/integration/research-view.test.ts`.)_ [US1] Implement in `lib/server/actions/research.ts`, wrapped in `withOwner()` and validated with zod:
  - `startResearchRun`: limits default 5/10, with caps "1–20" and "1–40"; `conflict` when the persona already has a `running` run; `consumeRateLimit()` with a new `RateAction` `research_run` in `lib/server/rate-limit.ts`;
  - `stopResearchRun`: idempotent;
  - `getResearchRun`: steps, brief, citations, proposals and `progressIndex` from Postgres;
  - `getResearchCitation`
- [x] T036 _(Replaced in PR4 by polling: the run page re-renders from Postgres every 2 s while the run is active. Recorded in research R5 and contracts/http-routes.md.)_ [US1] Implement `app/api/research/runs/[runId]/stream/route.ts` per contracts/http-routes.md:
  - owner session, with `404` for any other owner's run;
  - `text/event-stream` from `getRun(workflowRunId).getReadable({ namespace: 'progress', startIndex })`;
  - `204` for terminal runs;
  - `Cache-Control: no-store`, `runtime = "nodejs"`
- [x] T037 _(Done in PR4 as a page form, `components/research/start-run-form.tsx` at `/personas/[id]/research`, with the connect hint when there's no search tool, and the grant checkbox using `grantConsentText`; Start stays disabled until consent is given. After the first production test (2026-11-19), the picker offers web search first and chooses it by default, offers other search tools next, and leaves out read tools that can't search (`lib/server/runs/research/search-rank.ts`; start refuses them too); the connect hint names Tavily and Firecrawl.)_ [P] [US1] Build `components/research/start-run-dialog.tsx`:
  - question (3–500 characters), scope note (≤ 1,000), search tool picker from `listSearchTools`, and limit inputs with their caps;
  - keyboard-operable and labelled (G-VIII)
- [x] T038 _(Done in PR4 in `components/research/run-view.tsx`: persisted steps in a polite live region, refreshed while active.)_ [P] [US1] Build `components/research/run-steps.tsx`: renders persisted steps, then appends streamed ones from `progressIndex`, in a polite live region. Status changes are announced
- [x] T039 _(Done in PR4 in `run-view.tsx`: `ReplyMarkdown` with citation chips that open the verified quote with its context and the page link.)_ [P] [US1] Build `components/research/research-brief.tsx`: the brief rendered with `ReplyMarkdown` and citation chips. Use `uniqueCitations()` from `lib/chat/to-view.ts`, and open the existing source panel with `getResearchCitation`
- [x] T040 _(Done in PR4: thin pages under `app/(studio)/personas/[personaId]/research/`; the "Research" link is in the persona chat header, `components/chat/chat-header.tsx`. The build now compiles `researchWorkflow` (38 steps, 1 workflow).)_ [US1] Build `app/(studio)/personas/[personaId]/research/[runId]/page.tsx`: a thin page that renders `getResearchRun()`, then attaches to the stream. Add the "Research" entry and the "connect a search tool first" message to the persona chat header in `components/studio-topbar.tsx` (passes T034)

**Checkpoint**: US1 works end to end with the mock model and the fake search source.

---

## Phase 4: User Story 2 — Keep what is useful (Priority: P1) (PR5, owner's Q14 review)

**Goal**: the owner approves individual sources from a brief into the persona's knowledge; nothing enters knowledge without that approval.

**Independent Test**: approve one of three proposed sources; in chat, only the approved source is cited (quickstart V4).

### Tests first

- [x] T041 _(Done in PR5, plus the review-gate tie in `tests/unit/research-proposal-review.test.ts`.)_ [P] [US2] Write `tests/integration/research-proposals.test.ts`:
  - `composeBrief` creates one proposal per cited page;
  - a page whose normalized URL matches a non-deleted knowledge source is `already_in_knowledge` and can't be approved;
  - two concurrent approvals create exactly one knowledge source, and the other gets `conflict` (SC-003);
  - an `addUrlSource()` error (for example a refused workspace host) is returned unchanged, and the proposal stays `proposed`;
  - reject is terminal and never re-proposed;
  - no bulk action exists (FR-008)
- [x] T042 _(Changed in PR5: the e2e runs on the production build, which never uses the test page fetcher, so its runs cite no pages and propose nothing. Proposals are covered by the integration test; V4 is checked live once the Q14 review passes.; covered by research-proposals.test.ts, and V4 passed live on 2026-11-21, #151.)_ [P] [US2] Extend `tests/e2e/research.spec.ts`: approve one source and reject another. Only the approved page appears under Knowledge, and the rejected one shows as rejected (V4)

### Implementation

- [x] T043 _(Done in PR5: `proposeCitedPages` in `lib/server/runs/research/propose.ts`, apart from `proposals.ts` because the knowledge service can't load in the workflow step bundle.)_ [US2] Create `source_proposals` in `composeBrief` (`lib/server/runs/research/steps.ts`), deduplicated against the persona's non-deleted knowledge sources by normalized URL (research R12)
- [x] T044 _(Done in PR5. Changes: the service is `lib/server/runs/research/proposals.ts`. Instead of one transaction, the claim moves `proposed` → `approved` first, then `addUrlSource()` runs; if it refuses, the claim is released back to `proposed` and the error returned unchanged. Approving is behind `SOURCE_PROPOSALS_REVIEWED` (off until Q14); rejecting is not.)_ [US2] Implement `decideSourceProposal({ proposalId, decision })` in `lib/server/actions/research.ts`: a claim `UPDATE … WHERE status = 'proposed'`, where 0 rows → `conflict` with the current status. `approve` calls `addUrlSource()` from `lib/server/knowledge-service.ts` in the same transaction and sets `knowledge_source_id` and `decided_at` (passes T041)
- [x] T045 _(Built in PR5; the owner's Q14 review on #145 passed (2026-11-21), recorded in `reviews/source-proposals.md`; approvals switched on in the follow-up PR.)_ [US2] Build `components/research/source-proposals.tsx`: approve and reject one at a time, with labelled buttons and the status shown. Record the owner's Q14 review on this PR (passes T042)

**Checkpoint**: US1 and US2 together are the first releasable increment.

---

## Phase 5: User Story 3 — Return to past research (Priority: P2) (PR6)

**Goal**: each persona lists its runs, newest first; runs have stable addresses and can be deleted.

**Independent Test**: finish a run, copy its address, and open it in a new signed-in window; then delete it and see that the approved source remains (V5, V10).

### Tests first

- [x] T046 _(Done in PR6.)_ [P] [US3] Write `tests/integration/research-delete.test.ts`:
  - `listResearchRuns` returns runs newest first, with status and `sourceCount`;
  - `deleteResearchRun` refuses a `running` run with `conflict`;
  - deleting cascades every research row and removes the run's Blob prefix;
  - knowledge sources from approved proposals remain;
  - deleting a persona also removes its research Blob prefixes (US3-2)
- [x] T047 _(Done in PR6. Changes: the e2e run cites no pages (the production build never uses the test fetcher), so the approved-source part of V10 is in the integration test.)_ [P] [US3] Extend `tests/e2e/research.spec.ts`: the research list shows runs newest first; deleting with confirmation removes a run while the approved source stays (V10); axe on the list page

### Implementation

- [x] T048 _(Done in PR6. Changes: the services are in `lib/server/runs/research/history.ts`; the persona's snapshots are queued in `deletePersonaRow` (`lib/server/repos/personas.ts`), which `persona-delete.ts` drains; a run's snapshots are queued and drained the same way.)_ [US3] Implement `listResearchRuns` and `deleteResearchRun({ runId, confirm: true })` in `lib/server/actions/research.ts`. Add removal of research Blob prefixes to `lib/server/persona-delete.ts` (passes T046)
- [x] T049 _(Done in PR6.)_ [US3] Build `components/research/research-list.tsx` and `app/(studio)/personas/[personaId]/research/page.tsx`: question, date, status and source count, plus a confirmation dialog for delete (passes T047)

---

## Phase 6: User Story 4 — Stay within limits (Priority: P2) (PR7)

**Goal**: runs stop at their search and page limits and say so; an unavailable search tool fails the run clearly and keeps its findings.

**Independent Test**: with max searches = 2, a run that needs more makes exactly 2 searches and records "limit reached" (V7); an invalid key fails the run, naming the source (V8).

### Tests first

- [x] T050 _(Done in PR7a. The brief's "incomplete" note now names the cause: the search or page limit, a stop, or a failure.)_ [P] [US4] Write `tests/integration/research-limits.test.ts`: hitting a limit writes exactly one `limit` step and sets `limit_reached`. The brief is `incomplete` and says the limit was reached, and no search or page call happens past the limit (FR-009, SC-004)
- [x] T051 _(Done in PR7a, plus a whole-run workflow test for an outage. Changes: the message is `The search tool "<tool>" (<source>) is unavailable: <reason>`; a retried try gives its search back (refundSearch) instead of keeping the claim, so the run is charged once per search made; the MCP client doesn't expose `Retry-After`, so a 429 always waits the 30 s default.)_ [P] [US4] Write `tests/integration/research-failures.test.ts` with the fake MCP:
  - a 429 maps to `RetryableError` with `retryAfter`, defaulting to 30 s, and keeps the claim;
  - a 401, 402 or 403, a quota response, or unreachable after retries maps to `FatalError` → `failRun`, with `error = 'The search tool "<source name>" is unavailable: <reason>'`;
  - findings are kept, with an incomplete brief;
  - a search tool deleted or drifted mid-run fails the run, naming the tool (research R10, US4-2)
- [x] T052 _(Done in PR7b, plus a workflow test that cancels a real run through the local World.)_ [P] [US4] Write `tests/integration/research-stop.test.ts` with an injectable clock: a run not terminal 60 s after the stop request is cancelled through the World, marked `stopped`, gets a `stop` step, and its brief is composed from existing notes (research R9, FR-007)
- [x] T053 _(Changed in PR7b: the e2e's production build reads no fixture pages and the mock model searches once, so a run there ends in seconds and never reaches a limit; Stop and the limit are covered by research-stop, research-limits and the workflow tests instead, and V7 passed live on 2026-11-19. V6 stays a live check.)_ [P] [US4] Extend `tests/e2e/research.spec.ts`: Stop during a run ends it `stopped`, with an incomplete brief (V6); a run with max searches = 1 shows one search and one "limit reached" step (V7)

### Implementation

- [x] T054 _(Done in PR7a. Changes: the search step handles the failure itself (failRun and `{ failed }`, as in #142) rather than throwing `FatalError`, so the run ends the same way whatever the agent loop does with a tool error; only a retry is thrown (`SearchRetryLater`, turned into `RetryableError` by the durable wrapper, which knows the attempt).)_ [US4] Implement the error mapping in the `search` step in `lib/server/runs/research/steps.ts` (`RetryableError` or `FatalError`), and the limit step and incomplete-brief wording (passes T050, T051)
- [x] T055 _(Done in PR7b. Changes: `runs.stop_requested_at` (migration 0015) records the first Stop; a Stop 60 s or more later cancels, and the run page sends that Stop itself when the minute is up. If the engine can't cancel, the run stays active and the next Stop tries again. The brief is composed from the notes, as T052 says (research R9 said "without a brief").)_ [US4] Implement the 60-second hard cancel in `requestStop` in `lib/server/runs/engine.ts`: cancel through the World, then a one-off `composeBrief` outside the cancelled workflow (passes T052)
- [x] T056 _(Done: the Stop button (PR4), the failure message and the incomplete-brief note with its cause (PR7a), and the note while stopping (PR7b). The steps stay in `run-view.tsx`; there is no separate `run-steps.tsx`.)_ [US4] Add the Stop button, the limit and failure messages, and the incomplete-brief marker to `app/(studio)/personas/[personaId]/research/[runId]/page.tsx` and `components/research/run-steps.tsx` (passes T053)

---

## Phase 7: User Story 5 — Use a research service to find sources (Priority: P3) (PR7b)

**Goal**: optionally use a service's own research tool (`tavily_research`, `firecrawl_agent`) once as a source finder, and a service's page reader (`firecrawl_scrape`, `tavily_extract`) as a fallback reader, without weakening grounding (research R14, FR-014, FR-015).

**Independent Test**: with the fake `deep_research` tool as the finder, a run records one `finder` step, reads the two suggested fixture pages, cites only verified passages, and none of the report text appears in the brief (SC-007, quickstart V11).

### Tests first

- [x] T064 _(Done in US5b. Private and internal addresses are dropped by their text (IP literals, `localhost`, `.local`, `.internal` and the like); a host that only resolves to one is still refused when the page is read.)_ [P] [US5] Write `tests/unit/research-finder.test.ts` for `extractSuggestedUrls()`:
  - finds `https` URLs in plain text, Markdown links and nested JSON fields;
  - normalizes and deduplicates them;
  - drops `http:`, private, loopback and internal addresses;
  - keeps at most `max_pages`
- [x] T065 _(Done in US5b.)_ [P] [US5] Write `tests/integration/research-finder.test.ts` (PGlite), calling `findSources` directly:
  - the finder is claimed once: a replay or second call doesn't call the tool again (`finder_used`);
  - one `finder` step `{toolName, urlCount}` is written;
  - no report text is stored in any research table;
  - an async finder is polled through its status tool and gives up after 5 minutes (injectable clock), writing a `finder` step with the reason;
  - a failing finder, or one with no URLs, lets the run continue with search alone;
  - the private and `http:` addresses from the fake report never reach any MCP call (FR-014)
- [x] T066 _(Done in US5a, with the reader grant cases.)_ [P] [US5] Write `tests/integration/research-reader.test.ts`:
  - a page the built-in reader skips is read with the fallback reader under the same page claim (no second charge);
  - it is stored with `fetched_via = 'reader_tool'` and a `read` step `{via: 'reader_tool'}`;
  - its quotes are verified like any page;
  - a private address is refused before the reader is called;
  - without a reader tool the page stays a `skip` (FR-015)
- [x] T067 _(Done: the reader in US5a, the finder and its status tool in US5b (`research-finder.test.ts`, `tests/unit/research-finder-grant.test.ts`). Every enabled tool asks for a card, so finders and readers each have their own grant behind a Q14 gate.)_ [P] [US5] Extend `tests/integration/research-grant.test.ts`: `finderToolId`, `finderStatusToolId` and `readerToolId` follow the search tool's rules (enabled, not drifted, never `write`, the grant when unannotated). `finderStatusToolId` without `finderToolId` is `invalid_input`, and no other tool is callable
- [x] T068 _(Done in US5b.)_ [US5] Extend `tests/workflow/research-run.test.ts`: a run with the fake finder reads the suggested pages and composes a brief whose text contains no sentence from the finder's report (SC-007)

### Implementation

- [x] T069 _(The columns and enums were added in PR1 (migration 0012). US5a adds `research_runs.reader_tool_fingerprint` (migration 0016) for the reader grant.)_ [US5] Add to `lib/server/db/schema.ts`:
  - `runs.finder_tool_id`, `finder_status_tool_id` and `reader_tool_id` (`text` NULL, FK → `tools` ON DELETE SET NULL);
  - `runs.finder_used` (`boolean` default false), with CHECK "`finder_status_tool_id IS NULL OR finder_tool_id IS NOT NULL`";
  - the `finder` value in `research_step_kind`, and the enum `research_page_source` (`built_in`, `reader_tool`) as `research_pages.fetched_via` (default `built_in`).

  Then run `pnpm db:generate` for an additive `drizzle/NNNN_research_finder.sql`, with the journal tag in sync

- [x] T070 _(Done in US5b, in finder.ts. Private and internal addresses are dropped by their text; reading a page still checks the resolved address.)_ [P] [US5] Implement `extractSuggestedUrls()` in `lib/server/runs/research/finder.ts`, reusing `url.ts` normalization and `assertPublicHttpsUrl` (passes T064)
- [x] T071 _(Done: the reader in US5a; `findSourcesStep` and `pollFinderStep` in US5b, polled from `workflow.ts` with durable sleeps of 5, 10, 20 then 30 s; the suggestions go to the agent as a second, untrusted message. Fingerprints for the finder grant: migration 0017.)_ [US5] Implement the `findSources` step in `lib/server/runs/research/steps.ts` and call it from `workflow.ts` after `beginRun`:
  - the claim, the MCP call and the async polling with a durable sleep;
  - the suggested URLs go into the agent's first message as untrusted "suggested pages";
  - the report text is discarded.

  Add the fallback-reader branch to `readPage` (passes T065, T066, T068)

- [x] T072 _(Done: the reader in US5a; `finderToolId`, `finderStatusToolId` and `finderGrant`, with `listFinderTools`, in US5b.)_ [US5] Accept `finderToolId`, `finderStatusToolId` and `readerToolId` in `startResearchRun`, and return `finderTool` and `readerTool` in `getResearchRun`, in `lib/server/actions/research.ts` (passes T067)
- [ ] T073 _(The pickers, notes and consents are done (reader in US5a, finder and status tool in US5b), and finder steps show in `run-view.tsx`. Left: the V11 e2e. In the UI every tool asks for a card, so a finder needs its grant; the e2e runs once the finder review passes.)_ [US5] In `components/research/start-run-dialog.tsx`, add the optional "Source finder" picker (with a status-tool picker when needed), the "Fallback reader" picker, and a note that both spend the service's credits. Show `finder` steps and "read via reader tool" in `components/research/run-steps.tsx`. Extend `tests/e2e/research.spec.ts` with V11 using the fake finder, including axe

---

## Phase 8: Polish & Cross-Cutting Concerns (PR8, except where noted)

- [x] T074 _(Done: `briefContent` in `lib/server/drive/documents.ts` builds the question as a heading, the brief and its sources; the run page's Save to Drive button opens 006's dialog with a `brief` origin; a brief that found nothing can't be saved. Tests: `tests/integration/research-brief-drive.test.ts`.)_ [US1] Save a brief to Google Drive (roadmap 1.24.0; owner, 2026-11-19): turn on 006's Save to Drive for `origin: 'brief'` in `lib/server/drive/documents.ts` (it refuses briefs today with "comes with research runs (007)"). The document is the brief with its numbered sources; saving is a write behind the approval card (C-11). Tests first: the brief document's content, owner-only access, and the card. Saving to Notion is 011's
- [x] T057 _(Done in PR8: the sweep discovers every action file; it now also asserts all seven research actions are swept and refused. The stream route was not built.)_ Confirm `tests/integration/route-sweep.test.ts` discovers every new action in `lib/server/actions/research.ts` and the stream route, and that each is owner-only. Extend the sweep if it misses one (every PR that adds an action)
- [x] T058 _(Done in PR8: a run that searches, reads with the built-in reader and the fallback reader, notes, is refused, and is listed and opened carries no token in views, rows, snapshots, errors or logs; the engine's event log is scanned by the RR12 workflow test.)_ [P] Extend `tests/integration/secrets-sweep.test.ts`: tool-source headers and credentials never appear in research DTOs, steps, snapshots, logs or model messages (constitution V)
- [x] T059 _(Done in PR8: README "Research runs" (moved out of Coming soon) and docs/deploy.md "Search tools, limits and defaults"; the Tavily and Firecrawl walkthroughs were added in #139.)_ [P] Add a "Research runs" section to `README.md` and `docs/deploy.md`: Tavily as a tool source, limits and defaults, the Worlds per environment, no new required secret. Add a Tavily example to `docs/connecting-mcp-servers.md`
- [x] T060 _(Done in PR8: V1–V5, V7 and V8 passed live; V6, V9 and V10 pass in automated tests; V11 and V12 pass in automated tests and wait for the finder and reader grant reviews to run live.)_ Record quickstart V1–V12 in `specs/007-research-runs/checklists/validation.md`, with evidence per row
- [x] T061 _(Done in PR8: RR1–RR12, all closed, each with a removal check in 009's reviews/removal-checks.md; `pnpm threat-model:status` exits 0.)_ Add the 007 rows RR1–RR10 to `specs/009-security-hardening/threat-model.md`:
  - RR1 budget overrun;
  - RR2 planted instructions in pages;
  - RR3 SSRF through `read_page`;
  - RR4 fabricated quotes;
  - RR5 duplicate or bulk promotion;
  - RR6 cross-owner or cross-persona access;
  - RR7 a run grant broader than one run;
  - RR8 snapshot Blob left after deletion;
  - RR9 a source finder's report text reaching the brief (US5);
  - RR10 a private or internal address sent to a finder or reader service (US5);
  - RR11 forged or replayed deliveries to `/.well-known/workflow/v1/flow` on a self-hosted
    deployment (the engine doesn't authenticate them off Vercel): the guard
    `lib/server/runs/guard.ts` and docs/deploy.md; never `createWebhook` (PR2b,
    `tests/unit/runs-guard.test.ts`);
  - RR12 provider or tool credentials in the workflow event log: the model reference, ids-only
    arguments, clients opened inside steps (PR2b, the event-log scan in
    `tests/workflow/research-run.test.ts`).

  Each row links its test, with a removal check logged in `specs/009-security-hardening/reviews/removal-checks.md` (disable the control, see the test fail, restore byte for byte with a checksum). `pnpm threat-model:status` must exit 0

- [x] T062 _(Done 2026-11-19: V1, V1b, V2, V3, V5, V7 and V8 pass on production, recorded in `checklists/live-check.md`; V8 passed on its third run, after #142 and #143.)_ Live check on the owner's deployment with a real Tavily key (V1, V2, V7, V8), recorded in `specs/007-research-runs/checklists/live-check.md`. The owner runs it; private deployment names stay out of the repo (C-13)
- [x] T063 _(Done: 007 in-progress at PR1 (roadmap 1.21.x), implemented on 2026-11-21 (1.24.1, owner decision, with T073 still waiting on the finder grant review). The debrief and verify-readiness come before verified.)_ Update the roadmap (`.specify/memory/roadmap.md`) via `/speckit-roadmap-write` with each status change: 007 `specced` → `in-progress` at PR1, and → `implemented` when every task is done. Then run `/speckit-roadmap-debrief`

---

## Dependencies & Execution Order

- **Spike (T001–T002)**: first, and nothing else starts before a recorded go. A no-go replaces this file.
- **Setup (T003–T007)**: after the go. T003 needs the owner's install approval.
- **Foundational (T008–T015)**: blocks every story. Write T008–T010 first, then T011 → T012 → T013, T014. T015 is independent.
- **US1 (Phase 3)**:
  - Engine tests T016–T023 come first. T022 needs T013–T015; T023 needs T020 and T021.
  - Then T024–T027 [P], then T028 → T029 → T030.
  - The run grant (T031–T033) comes after T030. If spike check 6 shows Tavily is annotated `read`, PR3 still lands, because other search vendors may not be annotated.
  - The UI (T034–T040) comes after T030 and T033.
- **US2 (Phase 4)**: after US1's `composeBrief` (T028).
- **US3 (Phase 5)**: after US1 (T035). It is independent of US2, apart from V10's approved source.
- **US4 (Phase 6)**: after US1's steps and engine (T028, T030).
- **US5 (Phase 7, T064–T073)**: after US1 (T028–T030, T037) and spike checks 7–9. Independent of US2–US4. IDs T064 onward were added after the first draft and run before Polish.
- **Polish**: T057 runs with every PR that adds an action. T058–T063 come after every story, including US5.

### Parallel opportunities

- **Foundational tests**: T008, T009 and T010 are different files.
- **US1 engine tests**: T016–T021 are separate files. T022 and T023 come after their fixtures.
- **US1 helpers**: T024–T027 are separate files.
- **US1 UI components**: T037, T038 and T039.
- **Integration tests across stories**: T041, T046 and T050–T052 are separate files once US1 is merged.

### Example

```text
# Phase 3 engine tests, together:
T016 tests/unit/research-quotes.test.ts
T017 tests/unit/research-brief.test.ts
T018 tests/unit/research-instructions.test.ts
T019 tests/unit/research-url.test.ts
T020 tests/fake-mcp/server.ts (web_search)
T021 tests/fixtures/research/ + test-fetcher
```

## Implementation Strategy

1. **Spike first** (T001–T002). This is the go/no-go on the Workflow engine. On a no-go, re-plan and regenerate the tasks.
2. **MVP = US1** (PR1–PR4): a cited brief from a live run, with the run grant reviewed (Q14).
3. **First releasable increment = US1 + US2**: briefs plus per-source approval into knowledge (PR5, Q14).
4. **Then US3 and US4** (PR6, PR7), in either order, then **US5** (PR7b), the optional source finder and fallback reader.
5. **Polish** (PR8): threat rows with removal checks, docs, the quickstart record, the owner's live check, then the roadmap update and debrief.

Small PRs, each with CI green; the owner merges every PR.
