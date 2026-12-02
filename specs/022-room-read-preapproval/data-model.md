# Data model: Read tools without a card in a room's rounds (022)

One migration, `drizzle/0027_room_read_preapproval.sql`. Every table has `owner_id` and is read
through owner-scoped repos (`lib/server/repos/room-preapprovals.ts`, new).

## room_read_preapprovals (the switch)

| Column         | Type        | Notes                                                 |
| -------------- | ----------- | ----------------------------------------------------- |
| `room_id`      | text, PK    | `rooms.id`, `ON DELETE CASCADE`                       |
| `owner_id`     | text        |                                                       |
| `enabled`      | boolean     | default `false`; the off switch for the whole room    |
| `confirmed_at` | timestamptz | when the owner last confirmed the list; null if never |

- No row means off. Only the owner's own action writes it: never a migration, an import, a
  template, a persona, a model or another request (FR-001).
- Turning it off keeps the list, so turning it back on shows the same list to confirm again.
  The list is replaced by each confirmation.

## room_read_preapproval_tools (the confirmed list)

| Column        | Type        | Notes                                                                  |
| ------------- | ----------- | ---------------------------------------------------------------------- |
| `room_id`     | text        | PK part                                                                |
| `persona_id`  | text        | PK part; `(room_id, persona_id)` → `room_members`, `ON DELETE CASCADE` |
| `tool_id`     | text        | PK part; `tools.id`, `ON DELETE CASCADE`                               |
| `owner_id`    | text        |                                                                        |
| `fingerprint` | text        | the tool's fingerprint at confirmation; not empty                      |
| `server_url`  | text        | `tool_sources.url` at confirmation                                     |
| `created_at`  | timestamptz |                                                                        |

- An entry applies only while the tool is read, exposed (enabled, not drifted, set to "Needs
  approval"), its fingerprint and source URL are unchanged, the room's switch is on, and the
  gate is open (FR-002, FR-004). Checked at every call, not only at confirmation.
- `room_members` needs a unique key on `(room_id, persona_id)` for the reference; it has it as
  its primary key.

## tool_calls (changed)

| Change                                   | Notes                                                                 |
| ---------------------------------------- | --------------------------------------------------------------------- |
| `tool_call_decided_by` enum gains `room` | who decided the call (FR-009)                                         |
| `room_round_id` text, null               | `room_rounds.id`, `ON DELETE SET NULL`; set for `decided_by = 'room'` |
| index `(room_round_id)` where not null   | the round's count and list                                            |

- A row with `decided_by = 'room'` is inserted **as `approved`, before the call is sent**, in
  the transaction that counts the caps (research R2). `execute` claims it
  (`approved → running`). It is never inserted for a call that gets a card.
- A failed or timed-out call stays counted (edge case).

## State of a room's pre-approval

```text
off (no row) ──turn on + confirm list──▶ on ──turn off──▶ off (list kept)
                                          │
                          eligible list differs from stored
                                          ▼
                                    on, "Needs review"
                     (new or changed entries not covered; others still apply)
                                          │
                                  confirm again ──▶ on
```

## Counted per call (all under the round's lock)

| Count                                 | Limit | Source                                                |
| ------------------------------------- | ----- | ----------------------------------------------------- |
| `decided_by = 'room'` rows in round   | 8     | `tool_calls.room_round_id = round`                    |
| `decided_by = 'room'` rows in reply   | 4     | `tool_calls.message_id = reply` (same across resumes) |
| longest string argument / all strings | 200   | the call's input (research R6)                        |
| time into the turn's request          | 180 s | the request's start (research R7)                     |
