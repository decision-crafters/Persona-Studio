# HTTP routes: Rooms (002)

All routes are owner-only (`requireOwner`, the route sweep covers them), return `404` for a
room that doesn't exist or isn't the owner's, and `404` for every route while
`features.rooms` is off (FR-004). Errors use the chat shape
`{ error: { code, message } }`. See research R5.

## `POST /api/rooms/{roomId}/rounds`

Starts a round.

```ts
// request
{
  kind: "message" | "discuss";
  message?: { id: string /* ≤100 */; text: string /* 1–8000 */ }; // required for "message"
  addressed?: string[]; // persona ids from the composer's member picker (message rounds)
}
// 200
{ roundId: string; style: "independent" | "in_turn"; speakers: { personaId: string; turn: "open" | "reply" | "close" }[] }
```

| Status | Code                 | When                                                                |
| ------ | -------------------- | ------------------------------------------------------------------- |
| 400    | `invalid_input`      | bad shape; `discuss` with a message; `addressed` holds a non-member |
| 409    | `round_running`      | the room already has a running round                                |
| 409    | `too_few_members`    | fewer than 2 members                                                |
| 409    | `nothing_to_discuss` | a `discuss` round in a room with no replies yet                     |

Writes the owner message (message rounds) and the round row in one transaction. `speakers`
is fixed here: the facilitator as `open` and `close` when set; the addressed members (or all)
as `reply`, in member order. A discuss round's style is always sequential.

## `POST /api/rooms/{roomId}/turn`

Runs one speaker's turn, or resumes it after approvals. The response is a UI message stream
for exactly one assistant message (the same transport and parts as `POST /api/chat`).

```ts
// request: exactly one of start or approvals
{
  roundId: string;
  personaId: string;
  turn: "open" | "reply" | "close";
  approvals?: { approvalId: string; approved: boolean; reason?: string }[]; // 1–10
}
```

| Status | Code                 | When                                                                                                                                                                             |
| ------ | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | `invalid_input`      | bad shape, or the persona/turn isn't in the round's speakers                                                                                                                     |
| 409    | `round_not_running`  | the round is complete or stopped                                                                                                                                                 |
| 409    | `not_your_turn`      | in-turn or discuss: the previous speaker's turn isn't finished (including a pending approval); any style: `reply` before the facilitator's `open`, or `close` before all replies |
| 409    | `turn_already_taken` | the speaker already has a message for this turn (approvals resume it instead)                                                                                                    |
| 429    | `rate_limited`       | the chat-reply allowance is used up                                                                                                                                              |

Server behaviour:

- Builds the member's history view (research R4) from the database, never from the client;
  in an independent round it leaves out other speakers' `reply` messages from the round.
- Approvals follow the chat rules exactly: each `approvalId` must belong to this speaker's
  pending message, arguments re-checked, a decline never runs, an approval runs once.
- When the last speaker finishes, the round becomes `complete` and the room's
  `active_round_id` is cleared, in one conditional update.

## `POST /api/rooms/{roomId}/rounds/{roundId}/stop`

Marks a running round `stopped` (idempotent) and clears `active_round_id`. Turns not yet
started are refused; a turn streaming now is aborted by its own request and saved as
`stopped`. `200 { status: "stopped" }`.

## `POST /api/rooms/{roomId}/outcome-draft`

```ts
// request
{ drafterPersonaId?: string } // default: the facilitator; required when there is none
// 200
{ outcomeId: string; summary: string; positions: { personaId: string; name: string; position: string }[];
  agreement: "agree" | "disagree" | "unclear"; holdReason: string | null;
  judgedFrom: string[]; citedMessageIds: string[] }
```

| Status | Code                   | When                                                         |
| ------ | ---------------------- | ------------------------------------------------------------ |
| 400    | `invalid_input`        | the drafter isn't a member, or no drafter and no facilitator |
| 409    | `round_running`        | a round is running                                           |
| 409    | `nothing_to_summarize` | the room has no member replies                               |
| 429    | `rate_limited`         | chat-reply allowance used up                                 |

Uses the drafter's model and instructions with a structured output; the members' replies are
given as untrusted, attributed text (research R4). Writes a `draft` row only.
