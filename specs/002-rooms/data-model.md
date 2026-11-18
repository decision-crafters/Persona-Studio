# Data Model: Rooms (002)

Migration `0010_rooms`. Every table carries `owner_id` (C-03) and every repo query is scoped
by it. See research R3.

## Changes to existing tables

### `conversations`

| Change                   | Detail                                                                                                                                                                                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `conversation_kind` enum | adds `room`                                                                                                                                                                                                                                              |
| `persona_id`             | becomes nullable; check `(kind = 'direct') = (persona_id IS NOT NULL)`                                                                                                                                                                                   |
| `room_id`                | gains a foreign key to `rooms.id` `ON DELETE CASCADE`; check `(kind::text = 'room') = (room_id IS NOT NULL)` (the `::text` cast: Postgres can't use a new enum value in the transaction that adds it); unique where not null (one conversation per room) |

Direct conversations are unchanged (the check keeps `persona_id` set for them). Repos that
list a persona's conversations already filter by `persona_id`, so room conversations never
appear there.

### `messages`

No column change. A member reply is an `assistant` row with `author_persona_id` set; an
owner message is a `user` row. `metadata` gains optional `roomRoundId` (string) so replies
can be grouped by round on reload.

### `tool_calls`

No change: `persona_id` already names the requesting persona, and `conversation_id` /
`message_id` point at the room conversation and the member's message. Note: `persona_id`
cascades, so deleting a persona removes its tool-call rows; its messages keep their tool
parts for display.

## New tables

### `rooms`

| Column                                         | Type                                               | Rules                                                                                     |
| ---------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `id`                                           | text PK                                            |                                                                                           |
| `owner_id`                                     | text                                               | FK `user`, cascade                                                                        |
| `name`                                         | text                                               | 1–80 chars, trimmed                                                                       |
| `round_style`                                  | enum `room_round_style` (`independent`, `in_turn`) | default `independent` (FR-005a)                                                           |
| `facilitator_persona_id`                       | text, nullable                                     | FK `personas` `ON DELETE SET NULL`; must be a current member (checked in the service)     |
| `active_round_id`                              | text, nullable                                     | the running round; set and cleared with conditional updates (one round at a time, FR-008) |
| `created_at`, `updated_at`, `last_activity_at` | timestamptz                                        |                                                                                           |

Index `(owner_id, last_activity_at)` for the room list.

### `room_members`

| Column       | Type        | Rules                                                              |
| ------------ | ----------- | ------------------------------------------------------------------ |
| `room_id`    | text        | FK `rooms`, cascade                                                |
| `persona_id` | text        | FK `personas`, cascade (a deleted persona leaves the room, FR-003) |
| `owner_id`   | text        | FK `user`, cascade                                                 |
| `position`   | integer     | member order, 0-based, unique per room                             |
| `joined_at`  | timestamptz | a member replies only to rounds started after it joined            |

Primary key `(room_id, persona_id)` (a persona at most once per room). The service keeps 2–5
members (FR-001, FR-002); a room left with fewer than 2 refuses new rounds.

### `room_rounds`

| Column                      | Type                                                        | Rules                                                                                                                                      |
| --------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`                        | text PK                                                     |                                                                                                                                            |
| `owner_id`, `room_id`       | text                                                        | FKs, cascade                                                                                                                               |
| `kind`                      | enum `room_round_kind` (`message`, `discuss`)               |                                                                                                                                            |
| `style`                     | enum `room_round_style`                                     | copied from the room at start (a style change affects later rounds only)                                                                   |
| `owner_message_id`          | text, nullable                                              | the owner message that started a `message` round                                                                                           |
| `speakers`                  | jsonb `{ personaId, turn }[]`                               | the ordered speaker slots, fixed at start: facilitator `open` first and `close` last when set; named members only when the owner named any |
| `claimed`                   | jsonb `string[]`                                            | slot indexes already claimed; a conditional update claims each slot once (RM5); migration `0011_room_turn_claims`                          |
| `addressed`                 | jsonb `string[]`                                            | the persona ids the owner named (empty = everyone)                                                                                         |
| `status`                    | enum `room_round_status` (`running`, `complete`, `stopped`) |                                                                                                                                            |
| `created_at`, `finished_at` | timestamptz                                                 |                                                                                                                                            |

Turn state per speaker is derived from the messages carrying `metadata.roomRoundId` and
`author_persona_id` (complete, stopped, failed, or waiting on approval), so there is one
source of truth. The facilitator's two turns are distinguished by `metadata.roomTurn`
(`open` | `close`).

**State transitions**: `running → complete` when every speaker's turn has finished;
`running → stopped` on the owner's stop. Only a `running` round accepts turns.

### `room_outcomes`

| Column                      | Type                                                          | Rules                                                               |
| --------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------- |
| `id`                        | text PK                                                       |                                                                     |
| `owner_id`, `room_id`       | text                                                          | FKs, cascade                                                        |
| `status`                    | enum `room_outcome_status` (`draft`, `accepted`, `discarded`) |                                                                     |
| `revision`                  | integer, nullable                                             | set on accept: 1 + the room's highest; unique `(room_id, revision)` |
| `drafted_by_persona_id`     | text, nullable                                                | FK `personas` `ON DELETE SET NULL`                                  |
| `summary`                   | text                                                          | 1–4000 chars; the owner may edit before accepting                   |
| `positions`                 | jsonb                                                         | `[{ personaId, name, position }]` extracted by the drafter          |
| `agreement`                 | enum (`agree`, `disagree`, `unclear`)                         |                                                                     |
| `hold_reason`               | text, nullable                                                | set when agreement isn't `agree` or confidence is low (FR-019)      |
| `judged_from`               | jsonb `string[]`                                              | message ids the draft judged agreement from                         |
| `cited_message_ids`         | jsonb `string[]`                                              | room messages the summary draws on                                  |
| `resolution_note`           | text, nullable                                                | required to accept a draft with `hold_reason`                       |
| `edited`                    | boolean                                                       | true when the owner changed the summary before accepting            |
| `created_at`, `accepted_at` | timestamptz                                                   |                                                                     |

Accepted rows are never updated (SC-006): accept is
`UPDATE … SET status='accepted', revision=… WHERE id=… AND status='draft'`, and the service
refuses any later change to an accepted row.

## Validation summary

| Rule                                                 | Where                                         |
| ---------------------------------------------------- | --------------------------------------------- |
| 2–5 members, unique personas, all owned by the owner | service + PK                                  |
| Facilitator is a member                              | service                                       |
| One running round per room                           | conditional update on `rooms.active_round_id` |
| Turn order (in turn, discuss, facilitator)           | turn service, from `room_rounds.speakers`     |
| Independence of the history view                     | history-view builder (SC-008 test)            |
| HOLD draft needs a resolution note to accept         | service                                       |
| Accepted outcomes immutable                          | service + conditional update                  |
