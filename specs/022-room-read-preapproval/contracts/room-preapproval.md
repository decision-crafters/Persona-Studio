# Contract: a room's read-tool pre-approval (022)

Server Actions in `lib/server/actions/rooms.ts`, wrapped in `withOwner`, and found by the
owner-only sweep (`tests/integration/route-sweep.test.ts`). Services take
`(db, ownerId, input)` and validate with zod. All refuse with `404` when Rooms is off and with
`409 "not_available"` while `ROOM_READ_PREAPPROVAL_REVIEWED` is false.

## getRoomReadPreapproval({ roomId })

Returns the switch and the list as it would be confirmed now:

```ts
type Entry = {
  personaId: string;
  personaName: string;
  toolId: string;
  toolName: string;
  serverName: string;
  serverUrl: string;
  state: "covered" | "new" | "changed";
};

type RoomReadPreapproval = {
  on: boolean;
  confirmedAt: string | null;
  /** Today's eligible list differs from the stored one. */
  needsReview: boolean;
  /** Today's eligible list. */
  entries: Entry[];
  /** Every member's tools, for "Tool permissions in this room": read-only display. */
  permissions: {
    personaId: string;
    toolId: string;
    toolName: string;
    serverName: string;
    kind: "read" | "write" | "unknown";
    personaSetting: "approval" | "off";
    inThisRoom: "no-card" | "card" | "needs-review" | "off";
  }[];
  limits: { perRound: 8; perReply: 4; argChars: 200; perRoundChars: 1600 };
};
```

Eligible: each member's tools that are `read`, exposed, and set to "Needs approval". Write,
unknown, disabled, drifted and Off tools never appear (FR-002).

## confirmRoomReadPreapproval({ roomId, entries: { personaId, toolId }[], confirm: true })

- `confirm` must be `true`; the UI never preselects it (FR-013).
- The server recomputes the eligible list. Any entry not on it is refused (`400`) and nothing
  is stored. An empty list is refused.
- Stores the list with each tool's fingerprint and source URL, replaces any earlier list,
  sets `enabled = true` and `confirmed_at = now`.

## setRoomReadPreapproval({ roomId, on: false })

- Turns the room's switch off. Effective for the next call, including in a running round
  (FR-012). A call already sent isn't recalled. Turning it on again goes through
  `confirmRoomReadPreapproval`.

## removeRoomReadPreapprovalEntry({ roomId, personaId, toolId })

- Removes one entry. Effective for the next call.

## The decision (internal, `roomApprovalFor`)

Input: the policy tool, the room context from `runRoomTurn` (research R3), the call's id and
input, and the review literal. Output, in this order:

1. Gate off, no context, `covered: false`, or not `read` + exposed → `approvalFor(t)`.
2. In one READ COMMITTED transaction: lock room, then round. Switch on; entry present; its
   fingerprint and URL match; round still `running` → else a card.
3. Arguments over 200 → a card. Request past 180 s → a card.
4. Round has 8, or reply has 4 → a card.
5. Insert the `tool_calls` row as `approved`, `decided_by = 'room'`, `room_round_id`; return
   `{ type: "approved", reason: "Pre-approved for this room" }`.

A card here is the ordinary `user-approval`: the reply waits for the owner, as today.
