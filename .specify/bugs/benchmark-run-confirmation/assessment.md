# Bug Assessment: Benchmark Run starts with no confirmation of the call estimate

- **Slug**: benchmark-run-confirmation
- **Created**: 2026-11-29
- **Source**: https://github.com/decision-crafters/Persona-Studio/issues/13 (host github.com, allowlisted; read with `gh issue view`)
- **Verdict**: valid. The page behaves as the issue says, and the 017 spec's own acceptance scenario expects the owner to confirm the estimate. The requirements and tasks that the code was built from never carried that step forward.
- **Severity**: low. A misclick spends about 10 model calls (hard cap 15). The owner can cancel a running run by deleting it. Runs are owner-only, capped at 3 per hour, and use synthetic content only. No data is lost and nothing permanent changes.

## Report (summarized)

On Settings → Model benchmarks, the page shows "About 10 model calls", but **Run benchmark** starts the run as soon as it is clicked. The same section already asks for confirmation before **Delete** and before **Make default** on a model that failed a core check. The reporter expects a lightweight confirm step (a dialog or an inline confirm state) that names the model and the estimate. Cancel should spend no calls, and the existing confirmations should stay unchanged. The reporter cites FR-006 and says it requires only that the estimate is visible. They note that it "does not explicitly require a confirmation dialog".

## Symptom

- Clicking **Run benchmark** calls `startBenchmark` straight away. Nothing asks the owner to confirm, so there is no chance to back out before calls are spent.

## Reproduction

From the issue, consistent with the code:

1. Sign in as the owner and open Settings.
2. In **Model benchmarks**, pick a model. "About 10 model calls." is shown.
3. Click **Run benchmark**. The run starts and the notice "Benchmarking … It runs in the background" appears. No dialog is shown.

The existing e2e test depends on this behaviour: `tests/e2e/model-benchmarks.spec.ts:55–59` selects a model, clicks Run, and then expects a result row with no step in between.

## Suspected Code Paths

- `components/settings/models-benchmark.tsx:170–176`: the **Run benchmark** button's `onClick` calls `run()` directly.
- `components/settings/models-benchmark.tsx:89–101`: `run()` calls `startBenchmark({ modelId })` with no confirm gate.
- `components/settings/models-benchmark.tsx:169`: the estimate is static text only.
- `components/settings/models-benchmark.tsx:55–62, 356–414`: the existing `confirmDefault` and `confirmDelete` state and `Dialog`s. These are the pattern to reuse.
- `specs/017-model-benchmarks/spec.md:42` (US1, acceptance scenario 1): "**Given** the owner picks a model and **confirms the estimate**, **When** the run finishes …". This is the requirement the page misses.
- `specs/017-model-benchmarks/spec.md:130` (FR-006): "show the number of calls before running". It requires visibility only.
- `specs/017-model-benchmarks/tasks.md:162–163` (T019): "'About 10 calls' before Run; a Run button". The task spec has no confirm step, and the code follows it.
- `specs/017-model-benchmarks/contracts/server-actions.md:7`: `startBenchmark` takes `{ modelId }` with no `confirm` field. Compare `deleteBenchmarkRun` `{ runId, confirm: true }` on line 11.

## Root Cause Hypothesis

Confidence: **high**. This is a **spec gap**, not a coding mistake. US1's acceptance scenario 1 has the owner "confirm the estimate". FR-006, quickstart B1 ("the call estimate … is shown; Run") and task T019 reduced that to "show the estimate". The UI was built to T019 and matches it. The e2e test was written against the same flow, so nothing flagged the difference.

## Proposed Remediation

**Preferred:**

- Clarify the spec first. Amend FR-006, or add FR-006b, to say a run starts only after the owner confirms the selected model and the estimate (about 10 calls, hard cap 15), and that Cancel spends no calls. Update quickstart B1 and add a converge task through the Spec Kit commands (`/speckit-clarify` or `/speckit-converge`).
- In `models-benchmark.tsx`, make **Run benchmark** open a `Dialog`, for example titled "Benchmark <model>?". The dialog states "About 10 model calls (at most 15)" and offers **Start benchmark** and **Cancel**. Only **Start benchmark** calls `run()`. Reuse the `confirmDelete` and `deleteOpen` pattern. Keep the on-page estimate visible.
- Keep the server contract as it is. This is a misclick guard, not a security control. The server already limits cost with the 15-call cap and the 3-per-hour allowance (MB2). Optional alternative: add `confirm: true` to `startBenchmark`, mirroring `deleteBenchmarkRun`. That changes the contract, the integration tests and the `pnpm` command path, and adds little.

**Alternatives:**

- An inline confirm state on the button ("Start: about 10 calls?" with a Cancel button). This is lighter but harder to make accessible: the focus and the accessible name change on the same control.
- Decide not to fix it and edit US1-AS1 to drop "confirms". Then the issue becomes an enhancement or is closed. This is the owner's call.

**Files likely to change:** `components/settings/models-benchmark.tsx`; `tests/e2e/model-benchmarks.spec.ts`; `specs/017-model-benchmarks/spec.md`, `quickstart.md` and `tasks.md` (spec clarification). Possibly `contracts/server-actions.md`, only if the server-side `confirm` alternative is chosen.

**Tests to add or update (tests first, constitution IX):**

- E2E `tests/e2e/model-benchmarks.spec.ts`:
  - Clicking Run opens a dialog that names the model and "about 10" calls.
  - Cancel closes it, no run starts (no "Benchmarking" status, no new row) and "About 10 model calls." is still visible.
  - Confirming starts the run. Update `runModel` (lines 54–61) to confirm.
  - Run axe on the open dialog.
- The existing Delete and Make default dialog assertions (lines 88–105) must pass unchanged.
- If the server `confirm` alternative is chosen: `tests/integration/benchmarks.test.ts` asserts `invalid_input` without `confirm`, and every existing `startBenchmark` call there gets `confirm: true`.

## Risks & Considerations

- **Q14:** this changes a UI confirmation for starting a benchmark. It is not tool-approval, memory or tool-permission behaviour, and constitution IV's per-call approval for tools is untouched. In my reading Q14 review is **not** required. It becomes borderline if the owner wants `startBenchmark` to require `confirm` on the server. [NEEDS CLARIFICATION: does the owner consider a run-start confirmation in scope for Q14?]
- The e2e test and the demo recording (`pnpm demo:record`, 016) may click **Run benchmark**. Any script that does must also confirm. [NEEDS CLARIFICATION: whether the 016 demo script drives the benchmark section; no other caller of "Run benchmark" was found under `tests/` or `scripts/`.]
- The dialog must keep focus management and accessible names that contain the visible text, and must not scroll sideways at 360 px (FR-010).
- The command (`contracts/command.md`) and the GitHub Action do not go through this UI and are unaffected.

## Open Questions

- Should the fix be UI-only (preferred), or should the server require `confirm` too?
- Should the dialog show the hard cap (15) as well as the estimate (about 10)?
