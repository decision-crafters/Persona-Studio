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
| `started_at`       | timestamptz, not null                                  | the first grant in the session                                    |
| `last_activity_at` | timestamptz, not null                                  | owner's message, round start or end, a granted call (research R2) |
| `ended_at`         | timestamptz, null                                      |                                                                   |
| `end_reason`       | enum `grant_session_end`: `idle`, `owner`, `run_ended` | null while open                                                   |

Indexes: `(owner_id, conversation_id) where ended_at is null and room_run_id is null`
unique (one open own session per conversation); `(owner_id, room_run_id)` unique where not
null.

**Open** (rules, pure): `ended_at` is null, and either a run's session whose run hasn't
ended, or `now - last_activity_at < 30 min`, or (a room) a round is running. A check that
finds it closed records `ended_at` and the reason.

## `session_read_grants`

| Column                     | Type                                       | Notes                                   |
| -------------------------- | ------------------------------------------ | --------------------------------------- |
| `id`                       | text, pk                                   |                                         |
| `owner_id`                 | text, not null                             |                                         |
| `session_id`               | text, not null, → grant_sessions (cascade) |                                         |
| `persona_id`               | text, not null, → personas (cascade)       |                                         |
| `tool_id`                  | text, not null, → tools (cascade)          | a tool belongs to one server            |
| `fingerprint`              | text, not null                             | the tool's definition when last granted |
| `server_url`               | text, not null                             | its server's address when last granted  |
| `grants_made`              | smallint, not null, 1–3                    |                                         |
| `allowance`                | smallint, not null                         | cumulative: 25, 75, 100                 |
| `calls_used`               | smallint, not null, 0–100                  | includes the card's call of each grant  |
| `stopped_at`               | timestamptz, null                          |                                         |
| `stop_reason`              | enum `session_grant_stop`: `owner`, `left` |                                         |
| `created_at`, `updated_at` | timestamptz                                |                                         |

Unique `(owner_id, session_id, persona_id, tool_id)`. Check constraints:
`calls_used <= allowance`, `allowance <= 100`.

**Allowance steps** (rules, pure): `grants_made` 1 → 25, 2 → 75, 3 → 100. A grant is
offered only while `grants_made < 3` and `calls_used = allowance` (or no grant yet). Each
grant made counts the card's call: `calls_used += 1`.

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
