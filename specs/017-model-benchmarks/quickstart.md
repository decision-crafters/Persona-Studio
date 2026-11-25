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
