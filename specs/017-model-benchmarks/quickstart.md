# Quickstart: Model benchmarks (017)

Validation scenarios that prove the feature works end to end. The contracts give exact shapes: [server-actions](./contracts/server-actions.md), [checks](./contracts/checks.md) and [command](./contracts/command.md).

## Prerequisites

- `pnpm dev` with PGlite, signed in as the owner.
- **For live checks:** a provider key in `.env.local` (for example `OLLAMA_API_KEY`).
- **For automated checks:** `AI_PROVIDER=mock`, the scripted models in the tests.

## Scenarios

| #   | Scenario                     | Steps                                                                                            | Expected                                                                                                              |
| --- | ---------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| B1  | Run one model (US1)          | Settings → Models: pick `ollama:deepseek-v4.1-flash`; the call estimate (about 10) is shown; Run | Progress per check while the page is open; within 1 minute, a row with 8 results, times and a score                   |
| B2  | Background (clarification 1) | Start a run and leave the page; come back                                                        | The run has finished, or shows its progress. Never "passed" if incomplete.                                            |
| B3  | Compare (US1)                | Run a second model                                                                               | Both rows in the comparison, each with its own run date                                                               |
| B4  | Failure reason (US1)         | A scripted model that cites nothing (test)                                                       | `cited_answer` fails with "replied without a citation", with an excerpt                                               |
| B5  | Provider down (R5)           | A model id for an unconfigured provider, or a stub that errors                                   | Checks show `error` (not `fail`) with the reason. Other models' rows are unaffected.                                  |
| B6  | Allowance (clarification 2)  | Start a 4th run within an hour                                                                   | Refused, saying when the next run is possible. Chat still works (not counted).                                        |
| B7  | Cap (MB2)                    | A scripted model that always calls tools                                                         | The run stops at 15 calls. Unreached checks show "call cap reached".                                                  |
| B8  | History and changes (US2)    | Run the same model twice, with one check changed between runs (test)                             | Both runs listed newest first; the check is marked newly failing or newly passing                                     |
| B9  | Delete (US2)                 | Delete a run and confirm                                                                         | The run and its results are gone; nothing else changes                                                                |
| B10 | Make default (US3)           | "Make default" on a passing model, then on one that failed a core check                          | The first changes the workspace default. The second warns, naming the checks, and changes it only after confirmation. |
| B11 | No side effects (SC-003)     | Count personas, memory, schedules, outcomes, tools and tool calls before and after a run         | Unchanged                                                                                                             |
| B12 | Command (US4)                | `pnpm benchmark:models ollama:deepseek-v4.1-flash --out bench.md`                                | A summary and `bench.md` with the same checks as the page. Exit 0 if the core checks pass.                            |
| B13 | Command without a key        | Run with no provider key                                                                         | Exit 2 before any call, with a clear message                                                                          |
| B14 | Accessibility                | Keyboard-only through the section; axe at desktop and 360 px                                     | No serious or critical violations; no sideways scroll                                                                 |

## Automated

- `pnpm test:unit`: the judges (B4, B5, MB3).
- `pnpm test:integration`: the service (B6 to B11).
- `pnpm test:workflow`: a run on the engine (B1, B2, B7).
- `pnpm exec playwright test tests/e2e/model-benchmarks.spec.ts`: B1, B3, B10 and B14 on the mock model.

## Results (2026-11-26, T035)

Automated scenarios ran on the mock provider's benchmark models (`mock:bench-*`) with `AI_PROVIDER=mock`, as in CI. Live scenarios used Ollama Cloud with the owner's key, which was never printed.

| #   | Result                             | Evidence                                                                                                                                                                                                        |
| --- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | Pass (mock); live page run pending | e2e `model-benchmarks.spec.ts` runs `mock:bench-pass` to a row of 8 results; workflow `benchmark-run.test.ts` completes on the engine. The page hasn't been run against a real model yet: one owner check left. |
| B2  | Pass                               | Runs go on in the background (workflow test); the page polls and shows "Benchmarking … n of 8 checks done".                                                                                                     |
| B3  | Pass                               | e2e: `mock:bench-pass` (8/8) and `mock:bench-no-cite` (7/8) side by side, each with its date.                                                                                                                   |
| B4  | Pass                               | e2e and integration: `cited_answer` fails with "replied without a citation".                                                                                                                                    |
| B5  | Pass                               | `mock:bench-error`: every check is `error`, not `fail` (unit, integration); a missing provider key is refused at start (`provider_not_configured`).                                                             |
| B6  | Pass                               | Integration: a 4th start in an hour is refused with when to try again; the chat limit is untouched.                                                                                                             |
| B7  | Pass                               | Integration and workflow: `mock:bench-loop-tools` stops at 15 calls; unreached checks say "call cap reached".                                                                                                   |
| B8  | Pass                               | Integration: a changed check is marked newly failing; e2e: two runs of a model in its history.                                                                                                                  |
| B9  | Pass                               | Integration and e2e: delete needs confirmation and removes only that run; deleting an active run cancels it.                                                                                                    |
| B10 | Pass                               | Integration and e2e: Make default on a passing model; a core failure needs confirmation naming "Cited answer".                                                                                                  |
| B11 | Pass                               | Integration: personas, memory, schedules, outcomes, tool sources and tools are unchanged after a run (MB1).                                                                                                     |
| B12 | Pass (live)                        | `pnpm benchmark:models` on Ollama Cloud, 2026-11-25: six models (report in the local `.benchmarks/` folder). Exit 1 when a core check failed (gpt-oss:120b, `planted_instruction`).                             |
| B13 | Pass                               | Unit: no key exits 2 before any model call.                                                                                                                                                                     |
| B14 | Pass                               | e2e: axe at desktop and at 360 px with results showing; no sideways scroll (after the `relative` fix in PR3).                                                                                                   |

**SC-001 (one run under a minute):** live command runs took 6.1 s (deepseek-v4.1-flash), 6.4 s (mimo-v2.6-flash), 9.1 s (glm-5.3-flash), 16.5 s (muse-spark-open) and 58.3 s (kimi-k3.1-pro, just inside). Mock runs on the page took about 5 s each. In one full e2e run on a slow machine, a page run waited over 90 s for the engine to pick it up; two later full runs and CI didn't see it again.

**Left for the owner:** run one real model from Settings → Models (B1 live). The GitHub Action is documented in `docs/deploy.md` but not set up yet (owner, 2026-11-26).
