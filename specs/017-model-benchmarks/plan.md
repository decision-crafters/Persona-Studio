# Implementation Plan: Model benchmarks

**Branch**: `spec/017-model-benchmarks` | **Date**: 2026-11-25 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `specs/017-model-benchmarks/spec.md` (clarified 2026-11-25, 5 answers)

## Summary

This plan adds an on-demand benchmark of one model at a time on Persona Studio's own tasks, using eight checks.

- **Code:** the checks live in `lib/server/benchmarks/` as data plus pure judges. They use the app's own model factory (`getChatModel`) and request shaping (the #222 reasoning handling, with test tools defined like the real ones), so a pass means the app's path works.
- **Page:** a Settings → Models section starts a run on the existing durable run engine, as a new run kind, `benchmark`. The run goes on in the background and records one result row per check. The section shows a comparison built from each model's latest run.
- **Command:** `pnpm benchmark:models <model…>` runs the same checks in a plain process and writes a Markdown report. It exits non-zero on a failed core check. It is started by hand only.
- **Data:** nothing the checks do touches owner data. The only rows written are the run and its results.

## Technical Context

**Language/Version**: TypeScript 5, Node.js 24 (as the app)

**Primary Dependencies**: no new dependencies. Existing ones used:

- Next.js 16 (Server Actions, App Router), AI SDK 7 (`generateText`, `streamText`, `Output`, `tool`);
- the Workflow SDK (the durable run engine, 007 and 003);
- Drizzle, zod, Vitest, Playwright.

**Storage**: Postgres (Neon; PGlite in development and tests). The `runs` table gets a new `run_kind` value, `benchmark`. There are two new tables, `benchmark_runs` and `benchmark_results` ([data-model.md](./data-model.md)), and one migration.

**Testing**:

- unit tests for each check's judge, with scripted replies (a pass and the documented failure for each check, SC-002);
- integration tests for the service: start, allowance, the 15-call cap, no owner data changed (SC-003), Make default with the warning (SC-004), delete;
- a workflow test of a benchmark run on the engine with a scripted model;
- an e2e test of the Settings → Models section on the mock model, with axe;
- a command test against a scripted model: the report and the exit code (SC-005).

**Target Platform**: Vercel (Fluid compute) and self-hosting, as the app.

**Project Type**: a web application (a feature inside the existing Next.js app) plus a Node command in `scripts/`.

**Performance Goals**: one run finishes in under 1 minute on typical providers (SC-001). It makes about 10 calls, with a hard cap of 15.

**Constraints**:

- The calls are made with the owner's own provider keys.
- A run has its own allowance, `RATE_LIMIT_BENCHMARK_RUNS_PER_HOUR` (default 3), not the chat limit.
- No tool from the owner's tool sources is ever offered. There are no writes to memory, schedules, personas or outcomes.
- Content is synthetic only (C-13).
- The command runs only when started by hand.

**Scale/Scope**: a single owner, a handful of models, tens of runs over time. Results are kept until the owner deletes a run, or until the owner's data is deleted.

## Constitution Check

_GATE: passes before Phase 0; re-checked after Phase 1._

| Principle                                  | How the plan meets it                                                                                                                                                                                          |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Independent open source governance      | No new dependency. A feature of the public engine; no private presets.                                                                                                                                         |
| II. Solo-user-first simplicity             | One owner. A section of the existing Settings page. One model per run.                                                                                                                                         |
| III. Grounded by default                   | The benchmark measures grounding (checks 1–3) and changes no persona behaviour.                                                                                                                                |
| IV. The user approves every lasting change | Check 6 confirms a model stops at an approval request. The benchmark's test tools never run unapproved and change nothing. "Make default" is an explicit owner action, with a warning when core checks failed. |
| V. Privacy boundary                        | Synthetic content only. Stored excerpts are short and redacted, with no secrets and no owner content. Results are owner data, included in deletion.                                                            |
| VI. Provider-agnostic models               | Any provider the deployment has set up can be benchmarked through the same factory. That is the purpose of the feature.                                                                                        |
| VII. Serverless-friendly, durable state    | Runs go on the durable engine (C-10) and survive restarts. Each check's result is stored as it finishes.                                                                                                       |
| VIII. Accessible by default                | The section follows existing Settings patterns. e2e with axe at desktop and 360 px.                                                                                                                            |
| IX. Tested behaviour                       | Every judge has pass and fail tests. The service and the "no side effects" guarantee are integration-tested. Threat rows have removal checks.                                                                  |

**Q14** (approval, memory, tool-permission changes): this feature changes none of them. The benchmark's tools are private to the benchmark and never offered in chats, and check 6 observes approval behaviour without changing it. No gate is needed.

**Result: PASS**, with no violations, so Complexity Tracking is empty.

## Threat rows (added to `specs/009-security-hardening/threat-model.md`)

| Id  | Risk                                                                                        | Control                                                                                                                           | Test                                                                                                                                              |
| --- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| MB1 | A benchmark run reaches owner data or the owner's tool sources                              | The suite builds its own tools and prompts and never loads persona tools, memory or knowledge. The service takes only a model id. | Integration: counts of personas, memory, schedules, outcomes, tools and tool calls are unchanged after a run.                                     |
| MB2 | Runaway cost: a looping model, or repeated starts                                           | Hard cap of 15 calls per run. `benchmark_run` allowance (3 per hour). One active run per owner.                                   | Integration: a scripted model that always calls tools stops at 15 calls; a 4th start in an hour is refused; a second concurrent start is refused. |
| MB3 | Secrets or model output leak through stored results                                         | Excerpts go through the log redaction, are limited to 300 characters, and hold no headers or keys.                                | Unit: an excerpt with a secret-like value is redacted.                                                                                            |
| MB4 | Another user, or no user, starts a run or reads results                                     | Owner-only Server Actions. Owner-scoped queries.                                                                                  | The route sweep (`tests/integration/route-sweep.test.ts`) picks up the new actions; integration: another owner gets nothing.                      |
| MB5 | A provider rejects a request shape and the run marks the model failed for the app's own bug | Same factory and request shaping as chat. A provider error is recorded as `error`, distinct from `fail`.                          | Unit: a provider error gives `error`, not `fail`.                                                                                                 |

Each row gets a removal check (disable the control, see the test fail, restore the file byte for byte) logged in `reviews/removal-checks.md`.

## Project Structure

### Documentation (this feature)

```text
specs/017-model-benchmarks/
├── spec.md
├── plan.md            # this file
├── research.md        # Phase 0
├── data-model.md      # Phase 1
├── quickstart.md      # Phase 1
├── contracts/
│   ├── server-actions.md
│   ├── checks.md
│   └── command.md
└── checklists/requirements.md
```

### Source Code (repository root)

```text
lib/server/benchmarks/
├── checks.ts          # the eight check definitions (id, group, core, prompt, tools) and judges
├── judge.ts           # pure helpers: citation marker, refusal, planted-instruction leak (tolerant quotes and brackets)
├── run-check.ts       # runs one check against a LanguageModel with the app's request shaping; returns {status, ms, reason, excerpt}
├── service.ts         # startBenchmark, listBenchmarks, getComparison, deleteBenchmark, makeDefaultFromBenchmark (owner, zod)
├── workflow.ts        # the durable benchmark workflow: one step per check, sequential, call cap
└── workflow-steps.ts  # durable step wrappers (ids only as arguments, as in 003)
lib/server/repos/benchmarks.ts      # owner-scoped queries
lib/server/actions/benchmarks.ts    # thin Server Actions (withOwner)
lib/server/db/schema.ts             # run_kind += 'benchmark'; benchmark_runs; benchmark_results
lib/server/rate-limit.ts            # + benchmark_run (RATE_LIMIT_BENCHMARK_RUNS_PER_HOUR, default 3)
drizzle/0022_model_benchmarks.sql
components/settings/models-benchmark.tsx   # the Settings → Models section
components/settings-panel.tsx              # mounts the section
scripts/benchmark-models.ts                # the command (pnpm benchmark:models)
package.json                               # + "benchmark:models"
.github/workflows/benchmark-models.yml     # workflow_dispatch only (FR-013)
tests/unit/benchmark-judges.test.ts
tests/integration/benchmarks.test.ts
tests/workflow/benchmark-run.test.ts
tests/e2e/model-benchmarks.spec.ts
docs/deploy.md                             # the new rate-limit variable and the command
```

**Structure Decision**: a feature inside the existing Next.js app, following the 003 pattern:

- the service, repo and actions in `lib/server/`;
- durable steps that take ids only;
- a component mounted in the existing Settings page.

The command is a `tsx` script, like `secrets-rotate.ts`, sharing `lib/server/benchmarks/run-check.ts` with the workflow so the page and the report agree (SC-005).

## Suggested PR slices

1. **PR1, the suite:** `checks.ts`, `judge.ts` and `run-check.ts`, with unit tests (each check's pass and documented failure), plus the command and its report. Usable by hand straight away, with no UI or storage.
2. **PR2, storage and engine:** the migration, repo, service, rate limit, workflow and steps, with integration and workflow tests (MB1, MB2, MB4).
3. **PR3, the Settings → Models section:** run, progress, comparison, history with changes marked, delete, Make default with a warning, e2e with axe.
4. **PR4, threat rows MB1–MB5** with removal checks, docs (deploy, README), the `workflow_dispatch` Action, and the quickstart record.

## Complexity Tracking

No constitution violations to justify.
