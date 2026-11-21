# Data model: room runs (003)

These build on the 002 tables (`rooms`, `room_members`, `room_rounds`, `room_outcomes`) and
the 012 tables (`persona_schedules`, `scheduled_runs`). Every new row carries `owner_id`
(C-03), and every repo function takes `ownerId` first.

## Shared run table (007): `runs`

**Aligned 2026-11-19 with 007 PR1:** a room run is a row in 007's generic `runs` table with
`kind = 'room'` and `persona_id` NULL. 007 keeps `runs` generic: owner, kind, status,
`workflow_run_id`, `stop_requested`, error and times. 003's migration adds `room` to
`run_kind` and `awaiting_approval` to `run_status`.

In the table below, `id`, `owner_id`, `status`, `workflow_run_id`, `stop_requested` and
the times are on `runs`. The rest is the room-specific child table, **`room_runs`**, keyed by
`run_id` (1:1, like 007's `research_runs`). `end_reason` stays on `room_runs`, because the
`runs` terminal states (complete, stopped, failed) are coarser than 003's end reasons.

**Built in PR1 (2026-11-21, migration `0018_room_runs`), with these adjustments:**

- `status`, `workflow_run_id` and `stop_requested` are on `runs` (above), not repeated on
  `room_runs`; `run_status` gains `awaiting_approval`, and an ended run's shared status is
  `complete` (goal met or a limit), `stopped` (stop, too few members, Rooms off) or
  `failed` (failed, expired).
- `room_runs` is keyed by `run_id` and adds `ended_at`. **One active run per room** is the
  partial unique index on `room_id` where `ended_at IS NULL` (status lives on another
  table), and the check is "`end_reason` is set exactly when `ended_at` is".
- `scheduled_runs` allows **at most one** target, not exactly one: its room key is
  `on delete set null`, so a deleted room leaves the run's history with neither.
- `persona_schedules`' target check now lets a room target lose its room (`room_id` null),
  so deleting the room isn't blocked; the schedule then pauses with `target_missing`.
- Deleting a room deletes its runs' shared `runs` rows first (`deleteRoomRunsForRoom`),
  since they have no room key to cascade.

The table below is the original design; read it with the adjustments above.

## New table: `room_runs`

| Column                                               | Type                                                                                                                        | Notes                                          |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `id`                                                 | text pk                                                                                                                     |                                                |
| `owner_id`                                           | text, not null                                                                                                              |                                                |
| `room_id`                                            | text → `rooms.id`, on delete cascade                                                                                        |                                                |
| `goal`                                               | text, not null                                                                                                              | 1–1,000 characters                             |
| `start_kind`                                         | enum `manual \| schedule`                                                                                                   |                                                |
| `scheduled_run_id`                                   | text → `scheduled_runs.id`, on delete set null                                                                              | set when `start_kind = schedule`               |
| `limits`                                             | jsonb `{ rounds, minutes, tokens }`                                                                                         | bounds in research R7                          |
| `status`                                             | enum `queued \| running \| awaiting_approval \| ended`                                                                      |                                                |
| `end_reason`                                         | enum `goal_met \| round_limit \| time_limit \| token_limit \| stopped \| expired \| failed \| too_few_members \| rooms_off` | not null iff `status = ended` (check)          |
| `rounds_done`                                        | int, default 0                                                                                                              |                                                |
| `tokens_used`                                        | int, default 0                                                                                                              |                                                |
| `active_ms`                                          | bigint, default 0                                                                                                           | wall time that counts (excludes pauses; R7)    |
| `typing_until`                                       | timestamptz, null                                                                                                           | typing pause (R5)                              |
| `approval_deadline`                                  | timestamptz, null                                                                                                           | while `awaiting_approval`                      |
| `pending_tool_call_id`                               | text, null                                                                                                                  | the call the run waits on                      |
| `stop_requested`                                     | boolean, default false                                                                                                      | the owner's stop                               |
| `workflow_run_id`                                    | text, null                                                                                                                  | the engine's run id (never sent to the client) |
| `outcome_id`                                         | text → `room_outcomes.id`, on delete set null                                                                               | the draft this run produced                    |
| `started_at`, `ended_at`, `created_at`, `updated_at` | timestamptz                                                                                                                 |                                                |

Indexes:

- `(owner_id, room_id, created_at desc)` for the history;
- a partial unique index on `(room_id)` where `status <> 'ended'`, so a room has one active
  run (FR-003).

## Changed tables

- **`rooms`**: `active_run_id` text, null. It's set and cleared by conditional updates, like
  `active_round_id`. Starting an owner round is refused while it's set, and starting a run is
  refused while `active_round_id` is set (FR-003).
- **`room_rounds`**: `run_id` (→ `room_runs.id`, on delete set null) and `run_position` int.
  A run's rounds are ordinary 002 rounds, so history, independence (002 SC-008) and outcome
  judging (`pickJudgedFrom`) work unchanged.
- **`persona_schedules`**: `room_id` gets a foreign key to `rooms.id` (on delete set null).
  A room schedule left without a room pauses with reason `target_missing`, a new value in
  `schedule_paused_reason`.
- **`scheduled_runs`**:
  - `persona_id` becomes nullable;
  - a new `room_id` (→ `rooms.id`, on delete set null);
  - a check that exactly one target is set;
  - a new reason value `room_busy` in `scheduled_run_reason`.

## State machine (`room_runs.status`)

```text
queued ──start──▶ running ──tool needs approval──▶ awaiting_approval
                    ▲  │                              │  approve/decline ─▶ running
                    │  │                              └─ deadline ─▶ ended(expired)
                    │  ├─ limit reached ─▶ ended(round_limit|time_limit|token_limit) ─▶ draft
                    │  ├─ facilitator report_goal_met (closing turn) ─▶ ended(goal_met) ─▶ draft
                    │  ├─ owner stop ─▶ ended(stopped)
                    │  ├─ < 2 members ─▶ ended(too_few_members)
                    │  ├─ every turn in a round failed ─▶ ended(failed)
                    │  └─ Rooms turned off ─▶ ended(rooms_off)
                    └── typing: no status change; turns wait while typing_until > now
```

Every transition is a conditional update on the current status, so a replayed step can't
apply it twice (RN4).

## DTOs (never include `workflow_run_id`, secrets or other owners' data)

- `RoomRunDTO`: `id`, `goal`, `startKind`, `limits`, `status`, `endReason`, `roundsDone`,
  `tokensUsed`, `activeMinutes`, `approvalDeadline`, `startedAt`, `endedAt` and `outcomeId`.
- `RoomRunEventDTO` (stream): `{ type: 'turn' | 'state', runId, roundId?, personaId?,
status? }`.
