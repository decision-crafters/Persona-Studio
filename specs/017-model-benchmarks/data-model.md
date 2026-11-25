# Data Model: Model benchmarks (017)

One migration, `drizzle/0022_model_benchmarks.sql`. All tables are owner-scoped (`owner_id`, cascade on owner delete).

## `runs` (existing, 007): one new kind

- `run_kind` enum gains `benchmark`.
- A benchmark run uses `id`, `owner_id`, `kind = 'benchmark'`, `status` (`queued` → `running` → `complete` | `failed` | `stopped`), `workflow_run_id`, `created_at`, `started_at`, `finished_at`, and `error`. `persona_id` stays null.
- **One active benchmark per owner:** enforced on `benchmark_runs` (below), because a partial index on `runs` can't compare the enum (Postgres 42P17).

## `benchmark_runs` (new): what a run benchmarks

| Column          | Type                                      | Rules                                                                                                                           |
| --------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `run_id`        | text PK, FK → `runs.id` on delete cascade | one per benchmark run                                                                                                           |
| `owner_id`      | text, not null                            | owner scope                                                                                                                     |
| `model_id`      | text, not null                            | a "provider:model" id, validated with `parseModelId` (max 200 characters)                                                       |
| `suite_version` | integer, not null                         | the version of the check set, so results are only compared within a version                                                     |
| `active`        | boolean, not null, default true           | true while queued or running; `UNIQUE (owner_id) WHERE active` allows one active benchmark per owner; cleared when the run ends |
| `calls_used`    | integer, not null, default 0              | at most 15 (enforced in the workflow)                                                                                           |
| `created_at`    | timestamptz                               |                                                                                                                                 |

Index on `(owner_id, model_id, created_at desc)`, for "latest run per model" and for history.

## `benchmark_results` (new): one row per check per run

| Column       | Type                                                 | Rules                                                            |
| ------------ | ---------------------------------------------------- | ---------------------------------------------------------------- |
| `id`         | text PK                                              |                                                                  |
| `run_id`     | text, FK → `benchmark_runs.run_id` on delete cascade |                                                                  |
| `owner_id`   | text, not null                                       |                                                                  |
| `check_id`   | text, not null                                       | one of the 8 ids in [contracts/checks.md](./contracts/checks.md) |
| `status`     | enum `pass` \| `fail` \| `error`                     | R5                                                               |
| `ms`         | integer, not null                                    | the check's time                                                 |
| `reason`     | text, at most 300 characters                         | why it failed or errored. Empty on pass.                         |
| `excerpt`    | text, at most 300 characters                         | redacted reply excerpt (MB3)                                     |
| `calls`      | integer, not null                                    | calls the check used                                             |
| `created_at` | timestamptz                                          |                                                                  |

Unique `(run_id, check_id)`: a replayed step writes the same row once, as in 003's RN4.

## Derived, not stored

- **Overall score:** passed checks divided by the 8 checks. Core failures are listed separately.
- **Comparison:** for each `model_id`, its latest `benchmark_runs` row with `status = complete` within the current `suite_version`, joined to its results.
- **Change marking:** for each check, compare the latest run with the previous completed run of the same model and suite version. Show `newly failing` or `newly passing`.

## State transitions

`queued` →(workflow starts) `running` →(8 checks stored or the cap reached) `complete`.

- `running` →(the engine fails or can't recover) `failed`: the page shows it as incomplete and never as passed.
- `running` →(the owner deletes the run) `stopped`, then the rows are removed by the delete.
