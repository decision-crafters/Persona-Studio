# Data model: Approve a read tool for the rest of the session

Migration `drizzle/0028_session_read_grants.sql`. Every table is owner-scoped (`owner_id`
first in indexes and repo calls). No secrets: no `*_ciphertext` column, nothing for
`SECRET_COLUMNS`.

## `grant_sessions`

| Column             | Type                                                   | Notes                                                             |
| ------------------ | ------------------------------------------------------ | ----------------------------------------------------------------- |
| `id`               | text, pk                                               |                                                                   |
| `owner_id`         | text, not null                                         |                                                                   |
| `conversation_id`  | text, not null, → conversations (cascade)              | the chat or the room's conversation                               |
| `room_run_id`      | text, null, → room_runs (cascade)                      | set for a run's session; null for a chat's or room's own session  |
| `started_at`       | timestamptz, not null                                  | the span's actual start (see Passage window), not the first grant |
| `last_activity_at` | timestamptz, not null                                  | owner's message, round start or end, a granted call (research R2) |
| `ended_at`         | timestamptz, null                                      |                                                                   |
| `end_reason`       | enum `grant_session_end`: `idle`, `owner`, `run_ended` | null while open                                                   |

Indexes: `(owner_id, conversation_id) where ended_at is null and room_run_id is null`
unique (one open own session per conversation); `(owner_id, room_run_id) where room_run_id is not null`
unique (one session per run, ever: End session during a run ends grants for the rest of the
run, so its cap can't start over; owner, 2026-12-06).

**Open** (rules, pure), by kind:

- **A run's session**: `ended_at` is null and the run hasn't ended. No idle rule: a run that
  ends closes its session at once (`run_ended`), however recent its activity.
- **A chat's or a room's own session**: `ended_at` is null and either
  `now - last_activity_at < 30 min` or (a room) a round is running. Activity is bumped at a
  turn's start, at each tool call and at its end; a chat turn lasts at most 280 s, so a
  running chat turn always has activity well inside 30 minutes.

A check that finds it closed records `ended_at` and the reason.

**Passage window**: the copied-passage check reads text from `started_at`. On creation,
`started_at` is the span's actual start, not the first grant: a run's start for a run's
session; for an own session, the previous own session's `last_activity_at` (or the
conversation's first message if there was none). That over-covers rather than under-covers:
a tool result read before the first grant is in the window (FR-011).

## `session_read_grants`

| Column                     | Type                                             | Notes                                   |
| -------------------------- | ------------------------------------------------ | --------------------------------------- |
| `id`                       | text, pk                                         |                                         |
| `owner_id`                 | text, not null                                   |                                         |
| `session_id`               | text, not null, → grant_sessions (cascade)       |                                         |
| `persona_id`               | text, not null, → personas (cascade)             |                                         |
| `tool_id`                  | text, not null, → tools (cascade)                | a tool belongs to one server            |
| `fingerprint`              | text, not null                                   | the tool's definition when last granted |
| `server_url`               | text, not null                                   | its server's address when last granted  |
| `grants_made`              | smallint, not null, 1–3; paired with `allowance` |                                         |
| `allowance`                | smallint, not null                               | cumulative: 25, 75, 100                 |
| `calls_used`               | smallint, not null, 0–100                        | includes the card's call of each grant  |
| `stopped_at`               | timestamptz, null                                |                                         |
| `stop_reason`              | enum `session_grant_stop`: `owner`, `left`       |                                         |
| `created_at`, `updated_at` | timestamptz                                      |                                         |

Unique `(owner_id, session_id, persona_id, tool_id)`. Check constraints:
`0 <= calls_used <= allowance`; `(grants_made, allowance)` is one of `(1, 25)`, `(2, 75)`, `(3, 100)`.

**Allowance steps** (rules, pure): `grants_made` 1 → 25, 2 → 75, 3 → 100. A grant is
offered when there is no grant yet; when `calls_used = allowance` and `grants_made < 3`
(escalation); or when the tool or server changed while `calls_used < allowance` (a
re-grant, below, with no `grants_made < 3` check). Each grant made counts the card's call:
`calls_used += 1`.

**Stopped or changed**: no reservation when `stopped_at` is set, or the tool's current
fingerprint or server address differs, or it is no longer an exposed read tool set to
"Needs approval". After a change, the next card offers a grant again; choosing it re-records both without
changing `grants_made` or `allowance` while calls remain, and counts its card's call (the 100
is per persona, per tool, per session, whatever changed).

## `tool_calls` (changed)

- `decided_by` enum `tool_call_decided_by` gains `session`.
- New `session_grant_id` text, null, → `session_read_grants` (set null). Set on a granted call
  and on the card call that made or escalated a grant. Partial index where not null.

## State transitions

```text
grant_sessions:   (none) --first grant--> open --idle 30 min | End session | run ended--> ended
session_read_grants:
  (none) --grant on card--> active(25) --25 used--> exhausted --grant--> active(75)
         --75 used--> exhausted --grant--> active(100) --100 used--> spent (no offer)
  any --Stop allowing | persona left--> stopped
  any --session ended--> inert (session closed)
```
