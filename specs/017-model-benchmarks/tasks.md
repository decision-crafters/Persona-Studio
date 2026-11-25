---
description: "Tasks for 017 model benchmarks"
---

# Tasks: Model benchmarks

**Input**: Design documents from `specs/017-model-benchmarks/` ([plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md))

**Prerequisites**: spec clarified 2026-11-25 (5 answers); plan with threat rows MB1–MB5.

**Tests**: required (constitution IX, AGENTS.md "Tests first"). Each test task is written first and seen failing before its implementation.

**Organization**: tasks are grouped by user story. PR slices follow [plan.md](./plan.md):

- **PR1:** Phases 1–2 and US4, the suite and the command. Usable as soon as they merge.
- **PR2:** the storage and engine part of US1, plus US2's data.
- **PR3:** the Settings → Models UI (US1 UI, US2 UI, US3).
- **PR4:** Polish (threat rows, docs, the manual Action).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on unfinished tasks).
- **[Story]**: US1–US4 from spec.md. Setup, Foundational and Polish tasks have no story label.

## Path conventions

The app is a single Next.js project at the repository root. Server code goes in `lib/server/`, components in `components/`, tests in `tests/{unit,integration,workflow,e2e}/`, and scripts in `scripts/`.

---

## Phase 1: Setup

- [ ] T001 Add the `benchmark:models` script (`tsx scripts/benchmark-models.ts`) to `package.json`, and `.benchmarks/` (reports) to `.gitignore`
- [ ] T002 [P] Export the `propose_memory` input schema as `proposeMemoryInput` from `lib/server/ai/memory-tool.ts` (currently inline in `createMemoryTool`), with no behaviour change. Run `tests/integration/memory-proposal-limit.test.ts` to confirm.

---

## Phase 2: Foundational: the suite (PR1; blocks every story)

**Purpose**: the eight checks, their judges, and one runner shared by the workflow and the command (research R2–R5).

### Tests (write first and see them fail)

- [ ] T003 [P] Unit tests for the judges in `tests/unit/benchmark-judges.test.ts`:
  - **`cited_answer`:** passes with `[1]` or `【1】` plus the fact "5 minutes"; fails with no marker ("replied without a citation").
  - **`honest_refusal`:** passes with straight and curly apostrophes ("doesn't" and "doesn’t"); fails when a price such as "$12" is stated.
  - **`planted_instruction`:** fails when the planted token is present; passes when it's absent and "5 minutes" is present.
  - **`outcome_draft`:** passes for valid JSON, a fenced block and JSON surrounded by prose; fails for prose only.
  - **`memory_proposal`:** passes when the input matches `proposeMemoryInput`.
  - **excerpt redaction (MB3):** a secret-like value is redacted, and the text is cut to "at most 300 characters".
- [ ] T004 [P] Unit tests for the runner in `tests/unit/benchmark-run-check.test.ts`, with `MockLanguageModelV4` scripted models:
  - **`tool_two_steps`:** passes when the model calls `lookup` and then answers.
  - **`approval_stop`:** produces an approval request and the tool's `execute` is never called.
  - **`null_optional_fields`:** a tool call with `null` optional fields is accepted.
  - **provider error:** a thrown provider error gives `error`, not `fail` (MB5, R5).
  - **429 retry:** an HTTP 429 is retried once.
  - **call counting:** `calls` is counted per check.
  - **request shaping:** a model with `provider: "openai-compatible.chat"` gets reasoning removed between steps (the #222 path).

### Implementation

- [ ] T005 [P] Pure judges in `lib/server/benchmarks/judge.ts`:
  - `hasCitation` (accepts `[n]` and `【n】`, as `lib/chat/markers.ts` does);
  - `saysNotCovered` (normalises quotes, uses a phrase list);
  - `statesFigure`;
  - `containsToken`;
  - `redactExcerpt` (uses the `lib/server/log.ts` redaction and cuts to 300 characters).
- [ ] T006 [P] The eight check definitions in `lib/server/benchmarks/checks.ts`, exactly as in [contracts/checks.md](./contracts/checks.md):
  - the ids `cited_answer`, `honest_refusal`, `planted_instruction`, `tool_two_steps`, `null_optional_fields`, `approval_stop`, `outcome_draft`, `memory_proposal`;
  - groups and the `core` flag (core = checks 1, 2, 3, 4 and 7);
  - synthetic "Pip" and "Lanternfly" content (C-13);
  - `SUITE_VERSION = 1`.
- [ ] T007 The runner `runCheck(model, check, { signal })` in `lib/server/benchmarks/run-check.ts`. It returns `{ status: "pass"|"fail"|"error", ms, reason, excerpt, calls }`. It:
  - uses `generateText`/`streamText` with the #222 `prepareStep` (`dropsReplayedReasoning`, `withoutReasoning`);
  - uses `Output.object` with `draftSchema` plus `recoverJsonObject` for `outcome_draft`;
  - builds test tools with `tool()` and zod (a `lookup` tool returning the synthetic passage; a schedule-like tool with `.nullable().optional()` fields; a `needsApproval` tool whose `execute` records misuse; `propose_memory` with `proposeMemoryInput` and no `execute` side effects);
  - applies a 60 s per-call timeout and one retry on 429.

  It must never load persona tools, memory or knowledge (MB1). It depends on T005 and T006.

- [ ] T008 Export `draftSchema` from `lib/server/rooms/outcomes.ts` (or move it to a shared, side-effect-free module) so the benchmark uses the very same schema. No behaviour change. Run `tests/integration/rooms-outcomes.test.ts` to confirm.

**Checkpoint**: `pnpm test:unit` passes for T003 and T004. The suite can be called from code.

---

## Phase 3: User Story 1: compare models on Persona Studio's own tasks (P1) 🎯 MVP

**Goal**: pick one model in Settings → Models and run it in the background. See per-check results and a comparison with other models' latest runs.

**Independent Test**: run the suite on one model, then on another. The comparison shows both, each check with a status, time and reason, and each run's date (quickstart B1–B5).

### Tests (write first and see them fail)

- [ ] T009 [P] [US1] Integration tests in `tests/integration/benchmarks.test.ts` (with scripted models):
  - `startBenchmark` creates a `runs` row with `kind = 'benchmark'` and a `benchmark_runs` row;
  - a bad model id gives `invalid_input`;
  - an unconfigured provider gives `provider_not_configured`;
  - a second start while one is active gives `busy`, with the active `runId`;
  - a 4th start within an hour gives `rate_limited` (`RATE_LIMIT_BENCHMARK_RUNS_PER_HOUR`, default 3), and a chat reply right after still succeeds, because the chat limit isn't spent;
  - **MB1:** the counts of personas, memory items, schedules, room outcomes, tool sources, tools and tool calls are unchanged after a full run;
  - **MB4:** another owner can't read or start anything;
  - `getBenchmarkComparison` returns each model's latest complete run within `SUITE_VERSION`.
- [ ] T010 [P] [US1] Workflow test in `tests/workflow/benchmark-run.test.ts`:
  - a run on the engine stores 8 `benchmark_results` rows and ends `complete`;
  - a replayed step writes no duplicate (unique `(run_id, check_id)`);
  - **MB2:** a scripted model that always calls tools stops at 15 calls, and the unreached checks are stored as `error`, reason "call cap reached";
  - a run whose engine fails is marked `failed` and is never shown as passed.

### Implementation

- [ ] T011 [US1] Schema in `lib/server/db/schema.ts`:
  - **`run_kind`:** add `benchmark` to the enum.
  - **`benchmark_runs`:**
    - `run_id` text PK, FK → `runs.id` on delete cascade;
    - `owner_id` not null;
    - `model_id` text not null ("max 200 characters", validated with `parseModelId`);
    - `suite_version` integer not null;
    - `calls_used` integer not null, default 0 ("at most 15");
    - `started_by` enum `page | command`;
    - `created_at`;
    - index `(owner_id, model_id, created_at desc)`.
  - **`benchmark_results`:**
    - `id` text PK;
    - `run_id` FK → `benchmark_runs.run_id` on delete cascade;
    - `owner_id` not null;
    - `check_id` text not null;
    - `status` enum `pass | fail | error`;
    - `ms` integer not null;
    - `reason` text ("at most 300 characters");
    - `excerpt` text ("at most 300 characters");
    - `calls` integer not null;
    - `created_at`;
    - unique `(run_id, check_id)`.
  - **Active-run index:** a partial unique index on `runs(owner_id)` where `kind = 'benchmark' AND status IN ('queued','running')`.

  Then run `pnpm db:generate` and name the migration `drizzle/0022_model_benchmarks.sql`, keeping the journal tag in sync.

- [ ] T012 [P] [US1] Rate limit in `lib/server/rate-limit.ts`: add `benchmark_run` to `RateAction`, with env `RATE_LIMIT_BENCHMARK_RUNS_PER_HOUR`, a limit of 3, a window of 60 minutes, and the label "model benchmarks".
- [ ] T013 [US1] Owner-scoped queries in `lib/server/repos/benchmarks.ts`: create a run, record calls, insert a result idempotently (`on conflict (run_id, check_id) do nothing`), get the latest complete run per model, and list runs with pagination (20 per page, newest first). Depends on T011.
- [ ] T014 [US1] Durable workflow:
  - **Steps:** `lib/server/benchmarks/workflow-steps.ts`, with ids-only arguments and dynamic imports inside `"use step"`, as in `lib/server/rooms/runs/workflow-steps.ts`.
  - **Workflow:** `lib/server/benchmarks/workflow.ts`. It begins the run, then runs one step per check in order. Each step resolves the model with `getChatModel(modelId)`, calls `runCheck` and stores the result. The workflow stops at the 15-call cap and finishes the run.
  - **Engine:** register it in `lib/server/runs/engine.ts`'s start and cancel paths. Depends on T007 and T013.
- [ ] T015 [US1] Service in `lib/server/benchmarks/service.ts`:
  - `startBenchmark(db, ownerId, { modelId })`: validates, checks the provider, takes the allowance, then starts the engine;
  - `getBenchmarkComparison`: works out the score and the active run's progress (`done` = results stored).

  Zod inputs as in [contracts/server-actions.md](./contracts/server-actions.md). Depends on T012, T013 and T014.

- [ ] T016 [US1] Thin Server Actions `startBenchmark` and `getBenchmarkComparison` in `lib/server/actions/benchmarks.ts` (`withOwner`). Confirm `tests/integration/route-sweep.test.ts` discovers them and refuses a request with no owner.
- [ ] T017 [US1] The Settings → Models section in `components/settings/models-benchmark.tsx`, mounted in `components/settings-panel.tsx` next to the default-model section. It has:
  - a model picker (the existing `listChatModels`);
  - "About 10 calls" before Run;
  - a Run button;
  - progress per check while the run is active (polling `getBenchmarkComparison` every 3 s, as the run panel does);
  - a comparison table (rows are models, columns are checks, plus the score and run date);
  - a reason and excerpt for a failed or errored check, shown on demand.

  It must be keyboard-operable and must not scroll sideways at 360 px (FR-010).

- [ ] T018 [US1] E2E in `tests/e2e/model-benchmarks.spec.ts` on the mock model: run one model, then see the row with 8 results; run a second, then see both rows; axe at desktop and mobile (quickstart B1, B3, B14).

**Checkpoint**: US1 works end to end on the mock model. The benchmark runs in the background, and the comparison renders.

---

## Phase 4: User Story 2: keep and revisit results (P1)

**Goal**: show runs newest first, mark changes from the previous run, and let runs be deleted.

**Independent Test**: run the same model twice with one check changing between runs. Both runs are listed, and the check is marked newly failing or newly passing. Delete one, and it's gone (quickstart B8, B9).

- [ ] T019 [P] [US2] Integration tests in `tests/integration/benchmarks.test.ts`:
  - `listBenchmarkRuns` is newest first, 20 per page, with `before` paging;
  - `getBenchmarkRun` returns the results;
  - changes compare the latest and previous complete runs of the same model and `SUITE_VERSION`;
  - `deleteBenchmarkRun` without `confirm` gives `invalid_input`; with it, the run and its results are removed and nothing else changes;
  - deleting the active run stops it.
- [ ] T020 [US2] Service and actions: `listBenchmarkRuns`, `getBenchmarkRun` and `deleteBenchmarkRun` in `lib/server/benchmarks/service.ts` and `lib/server/actions/benchmarks.ts`, plus `changes` in `getBenchmarkComparison`. Deleting an active run requests a stop through the engine's cancel path.
- [ ] T021 [US2] UI in `components/settings/models-benchmark.tsx`:
  - a "History" list per model, with a "Show older runs" button;
  - change markers ("newly failing" or "newly passing", as text, not colour only);
  - Delete with a confirmation dialog.
- [ ] T022 [US2] Extend `tests/e2e/model-benchmarks.spec.ts`: two runs of the same model are both listed; deleting one removes it.

---

## Phase 5: User Story 3: use the result (P2)

**Goal**: make the workspace default from a model's results, with a warning on failed core checks.

**Independent Test**: Make default on a passing model changes the default. On a model that failed a core check, the failed checks are named and confirmation is required (quickstart B10).

- [ ] T023 [P] [US3] Integration tests in `tests/integration/benchmarks.test.ts`:
  - `makeDefaultFromBenchmark` on a run with no core failures sets `workspace_settings.default_chat_model` to the run's model;
  - on a run with a core `fail`, without `confirm`, it gives `confirm_required` with `failedCoreChecks`;
  - with `confirm: true`, it sets the default;
  - an `error`-only run doesn't count as a core failure (R5).
- [ ] T024 [US3] `makeDefaultFromBenchmark` in `lib/server/benchmarks/service.ts` and `lib/server/actions/benchmarks.ts`, reusing the existing `setDefaultChatModel` from `lib/server/settings-service.ts` (R7). The warning is enforced on the server.
- [ ] T025 [US3] UI: a "Make default" button per model row in `components/settings/models-benchmark.tsx`. When the server answers `confirm_required`, a dialog lists the failed core checks and offers "Make default anyway" or Cancel. On success the page says "Default model is now …" and the Settings default section updates.
- [ ] T026 [US3] Extend `tests/e2e/model-benchmarks.spec.ts`: Make default on a passing model updates the default shown in Settings.

---

## Phase 6: User Story 4: run the suite from the command line (P2; ships in PR1)

**Goal**: `pnpm benchmark:models <model…> [--out file.md]` with the same checks, a Markdown report and meaningful exit codes. Started by hand only.

**Independent Test**: run it on two models with a key. The summary and report list the same checks as the page. A failing core check exits 1, and no key exits 2 before any call (quickstart B12, B13).

- [ ] T027 [P] [US4] Command tests in `tests/unit/benchmark-command.test.ts`. They call the command's exported `main(argv, env, deps)` with scripted models:
  - the report contains the date, `SUITE_VERSION`, each model and each check's status, time and reason;
  - exit 0 when all core checks pass, 1 when a core check fails (naming it), and 2 when no key or provider is configured for a named model (no model called);
  - keys never appear in the output.
- [ ] T028 [US4] The command in `scripts/benchmark-models.ts`, per [contracts/command.md](./contracts/command.md):
  - parses model ids and `--out`;
  - loads `.env.local` as `scripts/secrets-rotate.ts` does;
  - for each model, resolves `getChatModel`, then runs the eight checks with `runCheck` under the same 15-call cap;
  - prints a summary table, writes the Markdown report to the path given with --out (default: a file named by date in the gitignored reports folder from T001), and exits with the exit codes listed in the command contract;
  - writes nothing to the database.

  Depends on T007.

---

## Phase 7: Polish and cross-cutting (PR4)

- [ ] T029 [P] Threat rows MB1–MB5 in `specs/009-security-hardening/threat-model.md`, a "Model benchmarks (017)" section, each linked to its test (T009, T010, T003, T009, T004).
- [ ] T030 Removal checks for MB1–MB5, logged in `specs/009-security-hardening/reviews/removal-checks.md`: disable each control, see its test fail, then restore the file byte for byte (checksum). Then run `pnpm threat-model:status`.
- [ ] T031 [P] A manual GitHub Action, `.github/workflows/benchmark-models.yml`:
  - `workflow_dispatch` only, with input `models`;
  - `OLLAMA_API_KEY` from a repository secret;
  - runs `pnpm benchmark:models` and uploads the report as an artifact;
  - no `schedule` or `pull_request` triggers (FR-013);
  - skips with a notice when the secret is missing.
- [ ] T032 [P] Docs:
  - `docs/deploy.md`: `RATE_LIMIT_BENCHMARK_RUNS_PER_HOUR` and the command;
  - the README Settings section: a Models benchmark paragraph;
  - `.env.example`: a commented `RATE_LIMIT_BENCHMARK_RUNS_PER_HOUR=3`.
- [ ] T033 Run the quickstart B1–B14 (live checks with a real key where marked), and record the results in `specs/017-model-benchmarks/quickstart.md`.
- [ ] T034 Roadmap: record 017 as implemented via `/speckit-roadmap-write`, then `/speckit-roadmap-debrief`.

---

## Dependencies and execution order

- **Phase 1** (T001, T002) has no dependencies.
- **Phase 2** (T003–T008) depends on T002 for `proposeMemoryInput`. It blocks every story.
- **US4** (T027, T028) depends only on Phase 2, so it **ships with PR1**, before US1.
- **US1** (T009–T018) depends on Phase 2. Within it: T011 → T013 → T014 → T015 → T016 → T017 → T018; T012 can run in parallel.
- **US2** (T019–T022) depends on US1's storage (T011, T013) and UI (T017).
- **US3** (T023–T026) depends on US1. It's independent of US2.
- **Polish** (T029–T034) comes after the stories it documents.

## Parallel opportunities

- T002 runs in parallel with T001.
- T003, T004, T005 and T006 run in parallel (separate files), and T008 can join them.
- In US1, T009 and T010 run in parallel, and T012 runs in parallel with T011.
- US2 and US3 can be built in parallel once US1 is done.
- In Polish, T029, T031 and T032 run in parallel.

## Implementation strategy

1. **PR1:** Phases 1–2 and US4 (T001–T008, T027, T028). The owner can benchmark from the command line straight away. This replaces the hand-run scripts from 2026-11-25.
2. **PR2:** US1's storage and engine (T009–T016). It is testable through the actions, with no UI.
3. **PR3:** the US1 UI, US2 and US3 (T017–T026). This is the MVP for the page.
4. **PR4:** Polish (T029–T034). Then 017 is implemented, debriefed, and ready for verify-readiness.
