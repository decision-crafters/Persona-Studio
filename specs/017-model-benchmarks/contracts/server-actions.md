# Contract: Server Actions (017)

All are thin `withOwner` actions in `lib/server/actions/benchmarks.ts` that call `lib/server/benchmarks/service.ts`. Inputs are validated with zod. Results use `ActionResult` (`{ ok: true, data } | { ok: false, error: { code, message } }`).

| Action                     | Input                                   | Success data                                                                                           | Errors                                                                                                                                                                              |
| -------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `startBenchmark`           | `{ modelId: string }`                   | `{ runId }`                                                                                            | `invalid_input` (bad id); `provider_not_configured`; `rate_limited` (message says when the next run is possible); `busy` (another run is active; carries `runId` of the active run) |
| `getBenchmarkComparison`   | `{}`                                    | `{ suiteVersion, checks: CheckInfo[], models: ModelRow[], active?: { runId, modelId, done: number } }` | —                                                                                                                                                                                   |
| `listBenchmarkRuns`        | `{ modelId?: string, before?: string }` | `{ runs: RunSummary[] }` (20 per page, newest first)                                                   | —                                                                                                                                                                                   |
| `getBenchmarkRun`          | `{ runId }`                             | `{ run: RunSummary, results: ResultRow[] }`                                                            | `not_found`                                                                                                                                                                         |
| `deleteBenchmarkRun`       | `{ runId, confirm: true }`              | `{}`                                                                                                   | `not_found`; `invalid_input` without `confirm`                                                                                                                                      |
| `makeDefaultFromBenchmark` | `{ runId, confirm?: true }`             | `{ defaultChatModel }`                                                                                 | `confirm_required`, with `failedCoreChecks: string[]`, when the run failed a core check and `confirm` is missing; `not_found`                                                       |

- `CheckInfo`: `{ id, group, core, title }`.
- `ModelRow`: `{ modelId, runId, runAt, score, results: ResultRow[], changes: { checkId, from, to }[] }`.
- `ResultRow`: `{ checkId, status, ms, reason, excerpt }`.
- `RunSummary`: `{ runId, modelId, status, startedAt, finishedAt, score, callsUsed }`.

The route sweep (`tests/integration/route-sweep.test.ts`) MUST discover every action above and confirm it refuses a request with no owner.
