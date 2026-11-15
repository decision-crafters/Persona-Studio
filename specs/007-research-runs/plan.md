# Implementation Plan: Research Runs

**Branch**: `007-research-runs` (feature directory; work happens on a git branch of the implementer's choice) | **Date**: 2026-10-24 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/007-research-runs/spec.md`

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

A persona researches one question over several steps and returns a cited research brief.
It searches with the Tavily tool source the owner connected (or any other search tool),
reads pages through 001's SSRF-guarded fetcher, and quotes evidence. The owner then
keeps individual sources as knowledge, approving each one.

**Technical approach** (roadmap C-10):

- Runs are durable workflows (Vercel Workflow SDK 5 + AI SDK `WorkflowAgent`) built as a
  small reusable run engine that roadmap entry 003 extends later.
- The agent gets exactly three tools:
  - the chosen **search** tool, budget-limited in Postgres;
  - a built-in **`read_page`**, using 001's `fetchUrlDocument`;
  - **`take_note`**, which keeps a quote only if it appears verbatim in the captured page.
- The brief reuses 001's citation pipeline (`buildCitations`) over those verified quotes,
  so every claim points at captured text.
- Postgres is the source of truth for the run page; the workflow stream only carries live
  updates.
- **Optional (US5, research R14, owner 2026-11-15):** a run may also use a service's own
  research tool (`tavily_research`, `firecrawl_agent`) once, as a **source finder** whose
  page addresses become suggestions (its report text is discarded), and a service's page
  reader (`firecrawl_scrape`, `tavily_extract`) as a **fallback reader** for pages the
  built-in reader skips. The documented services are Tavily and Firecrawl; both mark their
  tools read-only (research R2).

**Gate**: the plan's first task is a one-day spike (research R1, six checks). If check 1,
2, 4 or 5 fails, 007 switches to the Queues fallback before tasks are generated.

**Dependency**: 001 R3 (US3 live tools: tool sources, classification, MCP client factory,
fake MCP server) must be done first.

## Technical Context

**Language/Version**: TypeScript 5.7 (strict), Node.js 24 on Vercel (22+ locally); ESM.

**Primary Dependencies**:

- New: `workflow` ^5.2.3 (`withWorkflow` from `workflow/next`), `@ai-sdk/workflow` ^2.0.84.
  Dev: `@workflow/vitest` ^5.0.6. Optional, for self-hosting: `@workflow/world-postgres` ^5.0.5.
- Reused from 001: `ai` ^7.0.149 (`tool`, `jsonSchema`, `isStepCount`), `@ai-sdk/mcp`
  (MCP client per step), `@ai-sdk/openai-compatible` (Ollama model), `drizzle-orm`,
  `@vercel/blob`, `zod` 4, and the server modules `ingestion/fetch-url.ts`, `ssrf.ts`,
  `ai/citations.ts`, `ai/instructions.ts`, `ai/providers.ts`, `knowledge-service.ts`
  (`addUrlSource`), `crypto.ts`, `require-owner.ts`.

**Storage**: Neon Postgres via Drizzle (7 new tables, 5 enums; data-model.md). Page
snapshots in the private Blob store under `research/{ownerId}/{personaId}/{runId}/`.
Workflow state lives in the World: Vercel World on Vercel, Postgres World self-hosted,
Local World in dev and tests (research R11).

**Testing**:

- Vitest unit tests for pure helpers.
- Vitest integration tests on PGlite, calling step functions directly.
- A new Vitest project `workflow` using `@workflow/vitest`. It has no `vi.mock`, uses a
  fake search MCP server and an injected page fetcher.
- Playwright e2e with `AI_PROVIDER=mock` (research R13).

**Target Platform**: Vercel (Fluid compute, Node runtime); any Node 24 host with the Postgres World.

**Project Type**: The existing single Next.js App Router web application.

**Performance Goals**:

- A typical run (5 searches, 10 pages) finishes with a brief within 5 minutes (SC-001).
- The run page renders persisted state in ≤ 1 s, and live steps appear within 2 s of
  happening.
- Opening a research citation takes ≤ 1 s (snapshot read, no model call; same as 001 SC-006).

**Constraints**:

- Budgets are enforced in the database (SC-004).
- The model never sees secrets.
- Page fetches always go through the SSRF guard.
- One running research run per persona.
- No new required deployment secret (Constitution II).
- Ollama has no `tool_choice`, so the design never forces a tool call.
- MCP clients open and close inside each step.

**Scale/Scope**:

- Per run: up to 20 searches and 40 pages; roughly 10–100 notes; a brief of 300–1,500 words.
- Runs: tens per persona.
- Two new screens: the research list and the run page. The run page has a start dialog,
  a step log, the brief with citations, and proposals.

No `NEEDS CLARIFICATION` remains. Open vendor facts (Tavily annotations, credits) are
spike checks, not plan unknowns.

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

Constitution v1.0.0 (`.specify/memory/constitution.md`).

| Gate   | Principle                               | What this plan does                                                                                                                                                                                                                                                                                                                | Pre-research              | Post-design               |
| ------ | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ------------------------- |
| G-I    | I. Independent open-source governance   | All code and specs are public. The run engine works without Vercel through the open-source Postgres World. Tavily is the documented default, but any MCP search tool works (FR-013); nothing depends on a private service                                                                                                          | PASS                      | PASS                      |
| G-II   | II. Solo-user-first, optional add-ons   | Starting a run needs a question and a connected search tool; limits have defaults. No new deployment secret; the one-click deploy keeps its three secrets. Research is a core flow for solo writers, not a business add-on                                                                                                         | PASS                      | PASS                      |
| G-III  | III. Grounded by default                | Every brief claim must cite a verified quote from a captured page. Quotes not found verbatim are rejected. A brief without valid citations is `grounded: false` and says so. Captured snapshots keep citations resolvable                                                                                                          | PASS                      | PASS                      |
| G-IV   | IV. User approves every lasting change  | Nothing enters knowledge without a per-source approval (claim update, no bulk accept). A run writes only to its own rows. No write tools are available to a run. **Interpretation recorded**: unannotated search tools need a bounded, per-run grant (research R4, Complexity Tracking)                                            | PASS (with justification) | PASS (with justification) |
| G-V    | V. Privacy boundary                     | The Tavily key is an encrypted tool-source header (001's existing, justified deviation); it never reaches the model, client or logs. Page snapshots go to the private Blob store. Runs are owner-scoped and per persona                                                                                                            | PASS                      | PASS                      |
| G-VI   | VI. Provider-agnostic, Ollama default   | The agent uses `getChatModel()` (Ollama by default, any configured provider otherwise). No AI Gateway model strings are required. Search is any MCP tool                                                                                                                                                                           | PASS                      | PASS                      |
| G-VII  | VII. Serverless-friendly, durable state | Runs are durable workflows with step replay; all state is in Postgres, Blob and the World; deterministic ids make retried steps idempotent; every screen has a stable URL                                                                                                                                                          | PASS                      | PASS                      |
| G-VIII | VIII. Accessible by default             | The step log is a polite live region. Status changes are announced. The start dialog and proposal buttons are keyboard-operable with labels. Axe runs on both new pages in e2e                                                                                                                                                     | PASS                      | PASS                      |
| G-IX   | IX. Tested behavior at trust boundaries | Tests cover budget limits under concurrency (SC-004), restart without repeated steps (SC-005), planted instructions (SC-006), the verbatim-quote check, per-source approval exactly once (SC-003), the SSRF guard on `read_page`, owner and persona isolation, and the run grant (never broader than one run and its search limit) | PASS                      | PASS                      |

**Result**: All gates pass. One interpretation under Principle IV is recorded below; there
are no unjustified violations. Re-checked after Phase 1 design (data-model.md, contracts/)
with no change.

## Project Structure

### Documentation (this feature)

```text
specs/007-research-runs/
├── spec.md              # /speckit-specify
├── plan.md              # this file
├── research.md          # Phase 0 (R1–R13)
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/           # Phase 1
│   ├── README.md
│   ├── server-actions.md
│   ├── http-routes.md
│   ├── run-engine.md
│   └── research-types.ts
├── checklists/requirements.md
├── spike.md             # written by the spike task (research R1)
└── tasks.md             # /speckit-tasks (not created by /speckit-plan)
```

### Source Code (repository root)

```text
app/
├── (studio)/personas/[personaId]/research/
│   ├── page.tsx                         # research list (US3)
│   └── [runId]/page.tsx                 # run page: steps, brief, proposals (US1, US2)
└── api/research/runs/[runId]/stream/route.ts   # contracts/http-routes.md

components/research/
├── start-run-dialog.tsx                 # question, scope, search tool, limits, grant consent
├── run-steps.tsx                        # live step log (polite live region); start-run-dialog also offers the optional finder and reader (US5)
├── research-brief.tsx                   # brief text with citation chips → existing source panel
├── source-proposals.tsx                 # approve / reject one at a time
└── research-list.tsx

lib/
├── research/types.ts                    # = contracts/research-types.ts
└── server/
    ├── runs/
    │   ├── budget.ts                    # claim helpers (research R6)
    │   ├── engine.ts                    # startRun, requestStop, hard cancel (World), shared by 003
    │   └── research/
    │       ├── workflow.ts              # "use workflow" (contracts/run-engine.md)
    │       ├── steps.ts                 # "use step": beginRun, findSources (US5), search, readPage (+ fallback reader), takeNote, composeBrief, finishRun, failRun
    │       ├── finder.ts                # URL extraction from a finder result (research R14)
    │       ├── instructions.ts          # buildResearchInstructions (research R8)
    │       ├── quotes.ts                # verbatim quote check + offsets (research R7)
    │       └── brief.ts                 # notes → passages → buildCitations
    ├── repos/research.ts                # owner-scoped queries for all research tables
    ├── actions/research.ts              # contracts/server-actions.md
    └── db/schema.ts                     # + runs, research_* tables and enums
drizzle/NNNN_research_runs.sql           # generated, additive
next.config.mjs                          # wrapped with withWorkflow()
vitest.config.mts                        # + "workflow" project
package.json                             # + test:workflow script, new deps
tests/
├── unit/{research-budget,research-quotes,research-brief,research-instructions,research-grant}.test.ts
├── integration/{research-steps,research-scoping,research-proposals}.test.ts
├── workflow/research-run.test.ts        # @workflow/vitest: full run, restart, planted instruction
├── fake-mcp/server.ts                   # + web_search tool (extends T075)
├── fixtures/research/                   # synthetic pages for the injected fetcher
└── e2e/research.spec.ts                 # quickstart V2–V5 with AI_PROVIDER=mock
```

The persona chat header gets a "Research" entry. The persona context panel gets nothing new.

**Structure Decision**: Same single Next.js project and conventions as 001 (`lib/server/`
guarded by `server-only`, actions in `lib/server/actions/`, repos in `lib/server/repos/`).
The run engine lives in `lib/server/runs/` so roadmap 003 can add run kinds next to
`research/` without moving code.

Delivery order, which `/speckit-tasks` should keep:

1. **Spike** (research R1): write `spike.md`, then go or fall back. Nothing else starts
   before this.
2. **Foundation**: dependencies, `withWorkflow`, the Vitest `workflow` project, schema and
   migration, repos with owner-scoping tests.
3. **US1 (P1)**: the tests first, written to fail before the code exists:
   - budget, quote and brief unit tests;
   - step integration tests;
   - the workflow test.

   Then steps, workflow, actions, the stream route, and the run page with the start dialog
   and step log.

4. **US2 (P1)**: proposals: tests, the claim, `addUrlSource` reuse, UI.
5. **US3 (P2)**: the list page, deletion, and e2e restore.
6. **US4 (P2)**: limit and failure UX, quota errors, the hard-cancel path.
7. **US5 (P3)**: the source finder and fallback reader (research R14), after spike checks 7–9.
8. **Polish**: axe on the new pages, quickstart V1–V12, docs, and a roadmap debrief.

## Complexity Tracking

| Violation or interpretation                                                                                                                                                                                                                                                                               | Why needed                                                                                                                                                                           | Simpler alternative rejected because                                                                                                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Principle IV and 001 FR-021 (only `read`-annotated tools may run without approval): a search tool without `readOnlyHint` may run in a research run under a **run-scoped grant**. The grant is explicit at start, limited to this run and its search budget, and never changes the tool's saved permission | Search servers (possibly Tavily) may not annotate their tools. Approving every search makes runs unusable, and research changes nothing lasting, which is what Principle IV protects | Loosening 001's classification would weaken the chat trust boundary too. Approving every call is unusable. Trusting tool names can't be verified. The spike records whether Tavily needs the grant at all |
| New runtime dependency and build plugin (`workflow`, `withWorkflow`) in the core app                                                                                                                                                                                                                      | Durable, resumable runs with replay, cancel and streaming (FR-004, SC-005), shared with 003 (C-10)                                                                                   | A hand-rolled Queues loop rebuilds replay, cancel and streaming and needs more trust-boundary tests. It stays the fallback if the spike fails                                                             |
