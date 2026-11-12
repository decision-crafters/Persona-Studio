# Data Model: Scheduled Persona Runs

Migration `0007_scheduled_runs`. Every table has `owner_id` first (C-03). All times are
`timestamptz`, stored in UTC; cadence times are local to the schedule's IANA zone.

## persona_schedules

| Column                       | Type                                                 | Rules                                                     |
| ---------------------------- | ---------------------------------------------------- | --------------------------------------------------------- |
| `id`                         | text pk                                              |                                                           |
| `owner_id`                   | text, fk `user`, cascade                             |                                                           |
| `target_kind`                | enum `persona` \| `room`                             | Only `persona` is accepted until R7 (FR-007)              |
| `persona_id`                 | text, fk personas, cascade, nullable                 | Required when `target_kind = 'persona'` (check)           |
| `room_id`                    | text, nullable, no fk yet                            | Reserved; must be null until rooms exist (check)          |
| `name`                       | text, 1–80 chars                                     | Unique per persona (case-insensitive)                     |
| `instructions`               | text, 1–4,000 chars                                  | The first message of each run                             |
| `cadence`                    | jsonb                                                | One of the shapes below (validated with zod on write)     |
| `time_zone`                  | text                                                 | A valid IANA zone (checked with `Intl.supportedValuesOf`) |
| `approval_deadline_hours`    | integer, 1–168, default 24                           | FR-002                                                    |
| `max_runs_per_day`           | integer, nullable, 1–24                              | Null means no daily cap                                   |
| `enabled`                    | boolean, default true                                |                                                           |
| `paused_reason`              | enum `failures` \| null                              | Set when auto-paused (FR-016); cleared on enable          |
| `consecutive_failures`       | integer, default 0                                   | Reset on any completed run or on enable                   |
| `next_run_at`                | timestamptz, nullable                                | Null for a past `once` or a disabled schedule             |
| `created_at`, `updated_at`   | timestamptz                                          | `every_hours` is anchored at `created_at`                 |
| `mode`                       | enum `recurring` \| `goal`, default `recurring`      | US10                                                      |
| `goal_text`                  | text, 1–2,000, nullable                              | Required when `mode = 'goal'` (check)                     |
| `max_runs`                   | integer, 1–20, nullable                              | Required when `mode = 'goal'` (check)                     |
| `ends_at`                    | timestamptz, nullable                                | Goal mode only                                            |
| `runs_count`                 | integer, default 0                                   | Counts started runs in goal mode, including Run now       |
| `goal_outcome`               | enum `met` \| `max_runs` \| `ended`, nullable        | Set when goal mode stops the schedule                     |
| `delivery_url_ciphertext`    | text, nullable                                       | Encrypted webhook URL (`SECRET_COLUMNS`)                  |
| `delivery_secret_ciphertext` | text, nullable                                       | Encrypted signing secret (`SECRET_COLUMNS`)               |
| `delivery_events`            | text[], subset of `completed`, `needs_you`, `failed` | Empty means no delivery                                   |
| `delivery_content`           | enum `link` \| `summary`, default `link`             | FR-032                                                    |

**Cadence shapes**:

```text
{ kind: "every_hours", hours: 1..24 }
{ kind: "daily", at: "HH:MM" }
{ kind: "weekdays", at: "HH:MM" }                       # Monday–Friday
{ kind: "weekly", days: [0..6, …≥1], at: "HH:MM" }      # 0 = Sunday
{ kind: "once", at: "YYYY-MM-DDTHH:MM" }                # local date-time, must be in the future
```

## schedule_tool_preapprovals

| Column        | Type                                | Rules                                                                                    |
| ------------- | ----------------------------------- | ---------------------------------------------------------------------------------------- |
| `owner_id`    | text                                |                                                                                          |
| `schedule_id` | text, fk persona_schedules, cascade |                                                                                          |
| `tool_id`     | text, fk tools, cascade             | The tool must be `kind = 'read'` and belong to the schedule's persona (checked on write) |
| `fingerprint` | text                                | The tool's fingerprint when it was granted (T080 fingerprint)                            |
| pk            | (`schedule_id`, `tool_id`)          |                                                                                          |

A pre-approval **applies** only if, at call time:

- the tool is still `read`;
- it is exposed;
- its fingerprint equals the stored one;
- `SCHEDULE_PREAPPROVAL_REVIEWED` is true.

Otherwise the Schedules tab shows "Needs review".

## scheduled_runs

| Column                      | Type                                                                                                                                                                                                          | Rules                                                                             |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `id`                        | text pk                                                                                                                                                                                                       |                                                                                   |
| `owner_id`                  | text                                                                                                                                                                                                          |                                                                                   |
| `schedule_id`               | text, fk persona_schedules, **set null** on delete                                                                                                                                                            | Past runs keep their conversation (FR-030)                                        |
| `schedule_name`             | text                                                                                                                                                                                                          | Copied at claim time, so history reads well after the schedule is deleted         |
| `persona_id`                | text, fk personas, cascade                                                                                                                                                                                    | Deleting the persona deletes its runs                                             |
| `occurrence`                | text                                                                                                                                                                                                          | The scheduled UTC instant (ISO), or `manual:{id}` for Run now                     |
| unique                      | (`schedule_id`, `occurrence`)                                                                                                                                                                                 | FR-012 (R4)                                                                       |
| `status`                    | enum (below)                                                                                                                                                                                                  |                                                                                   |
| `reason`                    | enum `missed` \| `previous_active` \| `daily_limit` \| `rate_limited` \| `did_not_finish` \| `needs_sign_in` \| `provider_not_configured` \| `model_error` \| `deadline_passed` \| `schedule_deleted` \| null | Required for skipped, failed, expired, cancelled                                  |
| `reason_detail`             | text, nullable                                                                                                                                                                                                | E.g. the source name for `needs_sign_in`. Fixed strings only, never provider text |
| `conversation_id`           | text, fk conversations, nullable, cascade                                                                                                                                                                     | Set when the run starts                                                           |
| `scheduled_for`             | timestamptz                                                                                                                                                                                                   | The occurrence time (Run now: the click time)                                     |
| `started_at`, `finished_at` | timestamptz, nullable                                                                                                                                                                                         |                                                                                   |
| `lease_until`               | timestamptz, nullable                                                                                                                                                                                         | Set while `running` (R6)                                                          |
| `approval_deadline`         | timestamptz, nullable                                                                                                                                                                                         | Set while `awaiting_approval` (R8)                                                |
| `run_number`                | integer                                                                                                                                                                                                       | 1-based per schedule, shown to the persona (FR-036)                               |
| `summary`                   | text, at most 1,000, nullable                                                                                                                                                                                 | From `record_run_notes`, else the reply's first 500 characters                    |
| `next_note`                 | text, at most 1,000, nullable                                                                                                                                                                                 | The owner can edit or clear it before the next run (FR-037)                       |
| `delivery_status`           | enum `none` \| `pending` \| `sent` \| `failed`, default `none`                                                                                                                                                | Never changes the run status (FR-034)                                             |
| `delivery_attempts`         | integer, default 0, at most 3                                                                                                                                                                                 |                                                                                   |

Indexes:

- (`owner_id`, `status`), for the inbox and badge;
- (`schedule_id`, `scheduled_for` desc), for recent runs.

## schedule_proposals

| Column                          | Type                                          | Rules                                                                                   |
| ------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------- |
| `id`                            | text pk                                       |                                                                                         |
| `owner_id`                      | text                                          |                                                                                         |
| `persona_id`                    | text, fk personas, cascade                    | The proposing persona                                                                   |
| `conversation_id`, `message_id` | text, fk, cascade                             | Where the card appears                                                                  |
| `action`                        | enum `create` \| `update`                     |                                                                                         |
| `schedule_id`                   | text, fk persona_schedules, cascade, nullable | Required for `update`; must belong to the persona                                       |
| `proposed`                      | jsonb                                         | Settings validated like `createSchedule`, with no pre-approvals and no webhook (FR-040) |
| `status`                        | enum `proposed` \| `accepted` \| `rejected`   | Terminal once decided                                                                   |
| `created_at`, `decided_at`      | timestamptz                                   |                                                                                         |

## Changes to existing tables

- **`tool_calls`**:
  - `decided_by` enum `owner` \| `schedule`, nullable;
  - `schedule_id` text, nullable, fk persona_schedules, set null.

  A pre-approved call is inserted as `running` with `decided_by = 'schedule'`. Owner decisions
  set `decided_by = 'owner'`.

- **`conversations`**: unchanged. A run's conversation is found through the unique
  `scheduled_runs.conversation_id` (set null when the conversation is deleted, so the run's
  history stays). One link avoids a circular foreign key (decided in PR1).
- **`rate_limit_counters`** action check: add `scheduled_run` and `schedule_proposal`.

## Run state machine

```text
                 (tick claims or Run now)
                          │
                       queued ──────────────► cancelled (schedule deleted before start)
                          │ conditional start
                          ▼
                       running ─────────────► failed (did_not_finish via lease,
                          │                            needs_sign_in, provider_not_configured,
                          │                            model_error)
                          │ turn ends with a pending call
                          ▼
                 awaiting_approval ────────► expired (deadline passed: calls declined,
                          │                            cards "Expired, not run")
                          │ owner answers every card; resumed turn ends
                          ▼
                      completed / failed

  skipped: recorded at claim time instead of queued (missed, previous_active,
  daily_limit, rate_limited). Terminal.
```

Rules:

- **Terminal states** (`completed`, `failed`, `skipped`, `expired`, `cancelled`) never change
  again.
- **Goal mode**: when a run ends, `goalMet` from `record_run_notes`, `max_runs` reached or
  `ends_at` passed disables the schedule with `goal_outcome` set; re-enabling keeps
  `runs_count`.
- **Failure streak**: `failed` and `expired` increment `consecutive_failures`, `completed`
  resets it, `skipped` and `cancelled` leave it unchanged. At 3, the schedule is disabled with
  `paused_reason = 'failures'`.
- **Active** means `queued`, `running` or `awaiting_approval`. While a schedule has an active
  run, new occurrences are `skipped: previous_active` (FR-013).

## Deletion (FR-030)

| Deleted             | Effect                                                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Persona             | Its schedules, pre-approvals, runs and run conversations are deleted (cascade; `persona-delete.ts`)                                         |
| Schedule            | Pre-approvals deleted. Queued runs become `cancelled` (`schedule_deleted`). Past runs and their conversations stay, with `schedule_id` null |
| Tool or tool source | Its pre-approvals are deleted (cascade)                                                                                                     |
