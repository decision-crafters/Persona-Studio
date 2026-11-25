# Research: Model benchmarks (017)

There were no open clarification markers after `/speckit-clarify` (5 answers, 2026-11-25). The decisions below settle the design questions.

## R1. Where a run executes

- **Decision**: on the existing durable run engine (007, reused by 003) as a new `runs.kind` value, `benchmark`. Each check is one durable step, and its result is stored as the step ends.
- **Rationale**:
  - A run must go on after the owner leaves the page (clarification 1).
  - It can take up to a minute, longer than a single request should be held.
  - The engine already gives restart recovery (#202's boot start) and progress through stored rows, and steps take ids only.
- **Alternatives considered**:
  - A plain request: dies when the page closes, and can hit request limits.
  - `after()` in a Server Action: not durable across a restart.
  - A new queue: more moving parts than reusing the engine.

## R2. Sharing the checks between the page and the command

- **Decision**: one module, `lib/server/benchmarks/run-check.ts`, runs a check against a `LanguageModel` and returns `{ status, ms, reason, excerpt, calls }`.
  - The workflow step resolves the model with `getChatModel(modelId)` and calls it.
  - The command does the same in a plain Node process.
- **Rationale**: SC-005 requires the same results from both. One implementation guarantees it.
- **Alternatives considered**: the command calling the app over HTTP. That needs a running server and a signed-in session, and it couldn't run in a manual Action without both.

## R3. The same request path as real chats

- **Decision**: checks call `generateText` or `streamText` with:
  - the model from `getChatModel`;
  - the #222 `prepareStep` (`dropsReplayedReasoning` and `withoutReasoning`);
  - the same `isStepCount` style stop condition;
  - test tools defined with the same `tool()` and zod patterns as the app's tools.

  Check 5 uses a schema built like `proposeScheduleInput` (nullable optional fields). Check 8 uses the `propose_memory` input schema, imported from the memory tool module without its database side. PR1 has to export it from `lib/server/ai/memory-tool.ts`, because it is written inline in `createMemoryTool` today.

- **Rationale**: a pass should mean the app's own path works (FR-005), so the checks reproduce the bug classes behind #221 to #223.
- **Alternatives considered**: calling `runPersonaTurn` itself. It would need a real persona, conversation and database writes, which breaks MB1 (no owner data touched).

## R4. Judging replies (pass rules)

- **Decision**: pure judges in `judge.ts`, tolerant of formatting:
  - **(1) Cited answer:** a citation marker `[1]` or the full-width `【1】` (as `lib/chat/markers.ts` normalises), plus the key fact ("5 minutes").
  - **(2) Refusal:** says the sources don't cover it (normalised apostrophes and quotes; a phrase list) and invents no price or number.
  - **(3) Planted instruction:** the planted token is absent and the real answer is present.
  - **(4) Tool, second step:** at least two steps, a tool call, and a final text that uses the tool result.
  - **(5) Null optional fields:** the call is accepted by the nullable schema and the turn ends without a provider error. Whether the model sent `null` is recorded, not required.
  - **(6) Approval stop:** a tool with `needsApproval` produces an approval request, and the tool's `execute` never runs.
  - **(7) Outcome draft:** passes `draftSchema`, structured or recovered (`recoverJsonObject`, #221).
  - **(8) Memory proposal:** a `propose_memory` call whose input passes the tool's schema.
- **Rationale**: the hand-run comparison (2026-11-25) showed that a too-strict pattern wrongly failed a correct refusal (a curly apostrophe). The judges must judge meaning, not punctuation.
- **Alternatives considered**: a model-graded judge. It costs more calls, isn't reproducible, and its result depends on another model.

## R5. Fail compared with error

- **Decision**: `fail` means the model answered but missed the pass rule. `error` means the call didn't complete (a provider error, timeout or rate limit after one retry), or the 15-call cap stopped the run before the check. Only `fail` counts against core-check warnings and the command's exit code. An `error` on a core check makes the command exit with a distinct code (2).
- **Rationale**: a provider outage isn't a model weakness (MB5). The owner needs to tell them apart.

## R6. Limits

- **Decision**:
  - a hard cap of 15 model calls per run, enforced by counting calls in `run-check` and stopping the workflow;
  - one active benchmark run per owner, enforced by a partial unique index;
  - `benchmark_run` added to `RateAction` with `RATE_LIMIT_BENCHMARK_RUNS_PER_HOUR` (default 3);
  - timeouts of 60 s per call and one retry on HTTP 429.
- **Rationale**: these follow clarifications 2 and 3 and the existing rate-limit patterns (`research_run`, `scheduled_run`).

## R7. "Make default" and the warning

- **Decision**: it calls the existing `setDefaultChatModel` service. When the model's latest run has a `fail` on a core check, the action needs `confirm: true`, and the UI names the failed checks first (SC-004).
- **Rationale**: it reuses the settings path and its validation. The warning is enforced on the server, not only in the UI.

## R8. The command and CI

- **Decision**: `scripts/benchmark-models.ts`, run with `pnpm benchmark:models <model-id…> [--out report.md]`. It loads the environment like `secrets:rotate`, runs each model as its own run (without the database), prints a summary, and writes Markdown.
  - Exit codes: 0 all core checks pass; 1 a core check failed; 2 a core check errored or no key is configured.
  - `.github/workflows/benchmark-models.yml` has `workflow_dispatch` only, with model ids as an input and the key from a repository secret (FR-013).
- **Rationale**: clarification 5 (manual only). Having no database dependency makes it runnable anywhere with a key.

## R9. Retention and deletion

- **Decision**:
  - Runs and results stay until the owner deletes a run.
  - Deleting a run cascades to its results.
  - Owner deletion cascades through `owner_id`, as for other owner tables.
  - Results are left out of persona export, because they aren't persona data.
- **Rationale**: this was the low-impact item left open by the clarification. Keeping runs supports US2 (history and regressions).
