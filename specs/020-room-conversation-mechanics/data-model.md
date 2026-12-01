# Data Model: Room conversation mechanics

One migration (the next free number, named `room_conversation_mechanics`) adds six tables, three columns on `rooms` and three on `room_rounds`. Every row carries `owner_id` (C-03) and cascades with its room (002 FR-021). None is exported with a persona, and none holds secrets.

## `rooms` (new columns)

| Column         | Type    | Rules                                                                                                                                      |
| -------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `mechanics`    | boolean | not null, default false, so existing rooms stay off; room creation sets true once the new-room default is on (plan D10). Requires `uptake` |
| `facilitation` | text    | check in `function`, `persona`, `layered`; null means the FR-025 default                                                                   |
| `backchannel`  | boolean | not null, default false                                                                                                                    |

`rooms.uptake` is added by 021.

## `room_rounds` (changed use)

`speakers` stays the planned slots. A new `added_slots` jsonb (default `[]`) holds slots appended while the round runs: `{ id, personaId, turn: "answer" | "repair" | "repair_close", ref, after, dueAt }`: `id` is `a<n>`, `ref` the obligation or repair id, `after` the slot it follows, and `dueAt` null until it is due. Written only under the round's lock (plan D4). `claimed` holds slot ids. A reply's metadata gains `roomSlot`, its slot's id, and the turn kinds above. A new `phase` text (`independent`, `building`, `convergence`, null when mechanics are off) records the phase. A new `devils_advocate` text (persona id, nullable) records the round's devil's advocate (FR-031).

## `room_claims`

| Column         | Type        | Rules                                                                                       |
| -------------- | ----------- | ------------------------------------------------------------------------------------------- |
| `id`           | text        | primary key                                                                                 |
| `owner_id`     | text        | not null                                                                                    |
| `room_id`      | text        | references `rooms.id`, cascade                                                              |
| `round_id`     | text        | references `room_rounds.id`, cascade                                                        |
| `message_id`   | text        | the declaring turn; not null                                                                |
| `author_id`    | text        | persona id; null after the persona is deleted                                               |
| `text`         | text        | at most 280 characters                                                                      |
| `load_bearing` | boolean     | not null                                                                                    |
| `citation_ids` | jsonb       | not null, default `[]`: the ids of its reply's citations that the claim names (FR-014)      |
| `grounded`     | boolean     | not null; true only when `citation_ids` isn't empty (check constraint); fixed when recorded |
| `state`        | text        | check in `proposed`, `acknowledged`, `settled`, `disputed`, `in_repair`                     |
| `created_at`   | timestamptz | not null                                                                                    |

## `room_claim_events` (append-only)

| Column             | Type        | Rules                                                        |
| ------------------ | ----------- | ------------------------------------------------------------ |
| `id`               | text        | primary key                                                  |
| `owner_id`         | text        | not null; the claim's owner                                  |
| `claim_id`         | text        | references `room_claims.id`, cascade                         |
| `from_state`       | text        | not null                                                     |
| `to_state`         | text        | not null                                                     |
| `rule`             | text        | which FR-015 rule applied, or `override`                     |
| `evidence_message` | text        | not null unless `rule = 'override'`                          |
| `actor`            | text        | check in `function`, `chair`, `owner`                        |
| `reason`           | text        | required when `rule = 'override'`                            |
| `parked`           | boolean     | a building-round challenge that didn't change state (FR-034) |
| `created_at`       | timestamptz | not null                                                     |

`room_claims.state` is updated only in the transaction that inserts its event.

```text
proposed ──supported uptake (agree/answer/concede)──▶ acknowledged ──use, uncorrected──▶ settled
   │                                             │
   └────────challenge (not building)─────────────┴──▶ disputed ──challenger concedes with reason──▶ settled
any ──repair opened──▶ in_repair ──resolved──▶ previous state
                                  └─still broken ×2──▶ stays in_repair (unaddressed)
```

## `room_obligations`

| Column                            | Type | Rules                                                                               |
| --------------------------------- | ---- | ----------------------------------------------------------------------------------- |
| `id`                              | text | primary key                                                                         |
| `room_id`, `round_id`, `owner_id` | text | as above                                                                            |
| `from_message`                    | text | the asking turn                                                                     |
| `to_persona`                      | text | a member at creation                                                                |
| `kind`                            | text | `question` or `challenge`                                                           |
| `text`                            | text | at most 500 characters                                                              |
| `status`                          | text | `open`, `answered`, `declined`, `lapsed`, `carried`                                 |
| `lapse_reason`                    | text | `failed`, `refused`, `left`, `stopped`, `unanswered`, `not_started`; null otherwise |
| `answer_message`                  | text | null until answered                                                                 |

Unique open obligation per (`round_id`, `to_persona`).

## `room_repairs`

| Column                            | Type    | Rules                                                                                               |
| --------------------------------- | ------- | --------------------------------------------------------------------------------------------------- |
| `id`                              | text    | primary key                                                                                         |
| `room_id`, `round_id`, `owner_id` | text    | as above                                                                                            |
| `target_message`                  | text    | the repaired turn                                                                                   |
| `span`                            | text    | exact quote from it, at most 300 characters                                                         |
| `type`                            | text    | `unclear`, `ambiguous`, `misheard`, `wrong_reference`                                               |
| `initiator`                       | text    | persona id, or `owner`                                                                              |
| `claim_id`                        | text    | the claim whose turn and span match, if any                                                         |
| `cycles`                          | integer | 0–2                                                                                                 |
| `status`                          | text    | `open`, `awaiting_owner`, `resolved`, `still_broken`; `awaiting_owner` never holds a round (FR-022) |

## `room_reactions` (US7 only)

`owner_id` not null; (`claim_id`, `persona_id`) unique; `signal` in `ack_follow`, `agree`, `doubt`, `disagree`, `lost`; `round_id`; `created_at`.

## `room_overrides`

Chair or owner overrides (FR-030): `id`, `owner_id` (not null), `round_id`, `actor`, `action`, `target`, `reason`, `created_at`. Never updated or deleted except with the room.

State notes are not stored as messages: they are rebuilt from the tables above, so they can't drift from the ledger.
