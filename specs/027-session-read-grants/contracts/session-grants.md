# Contract: session read grants

Server-side contracts for 027. Every function is owner-scoped. Arguments and results never
leave in logs (FR-021).

## The decision (`sessionApprovalFor`, `lib/server/mcp/policy.ts`)

```ts
export const SESSION_READ_GRANT_REVIEWED = false; // tied to specs/027-session-read-grants/reviews/grant.md
export const GRANT_STEPS = [25, 75, 100] as const; // cumulative allowance after each grant
export const GRANT_IDLE_MS = 30 * 60_000;
export const PASSAGE_WORDS = 8;

export async function sessionApprovalFor(
  t: PolicyTool | undefined,
  call: { input: unknown },
  reviewed: boolean,
  reserve: () => Promise<ReserveResult>, // reserveGrantedCall, under the grant's lock
): Promise<ToolApprovalStatus>;
```

Approved without a card only when: the gate is on; `t` is an exposed read tool;
`argumentsWithinLimit(input)` (022's 200 characters); and `reserve()` returned `reserved`.
Otherwise exactly `approvalFor(t)`. A check that throws gives a card, never approval.

`ReserveResult` is `reserved`, `replayed`, or one of `no_grant`, `stopped`, `session_closed`,
`tool_changed`, `allowance_used`, `copied_passage`; the last two feed the card's
`grantOffer` and `earlyReason`.

## Ordering in `toolApproval` (`lib/server/chat/tools.ts`)

1. A tool with a schedule pre-approval (`entry.preapproval`): unchanged (012).
2. A call 022 covers (the turn is covered, the room's switch is on and this persona's tool is
   on its confirmed list): `roomApprovalFor` decides it, **terminally**. Approved, or a card
   past 022's caps, argument limit or time guard; the session grant is never tried for it
   (FR-005).
3. Any other chat or room turn with a call id: `sessionApprovalFor`.
4. Otherwise `chatApprovalFor` / `approvalFor`: a card or denied.

## Reservation (`reserveGrantedCall`, `lib/server/repos/session-grants.ts`)

Input: `{ conversationId, roomRunId | null, messageId, personaId, toolId, toolCallId, args }`.
In one READ COMMITTED transaction: find the open session for the conversation (or the run),
closing it if idle; lock the grant row `for update`; check not stopped, tool unchanged and
eligible, `calls_used < allowance`, no copied passage in `args` against the session's text;
insert the `tool_calls` row (`approved`, `decided_by = 'session'`, `session_grant_id`);
`calls_used += 1`; bump the session's activity; return `reserved`. Per
`(conversation, toolCallId)`: an existing row decided by the same grant with the same args
hash returns `replayed`, without counting again. **Only a fresh `reserved` lets the call be
sent**: `execute` claims the row by moving it from `approved` to `running` in one update and
sends only if that update changed a row. A `replayed` call whose row is already `running`,
`completed` or `failed` is never sent again; it is answered from the stored row (FR-013).

## Granting (`grantOnDecision`, called by `turn-prep`)

The approval decision body gains an optional field:

```ts
type ApprovalDecision = {
  approvalId: string;
  approved: boolean;
  reason?: string;
  grant?: boolean; // only meaningful with approved: true
};
```

With `grant: true` and `approved: true`, in the transaction that decides the card: re-check
the gate, the tool (exposed read, "Needs approval"), the session (open or created now), and
that the card wasn't an early card (`copied_passage` or over the argument limit), and that the
offer computed now has the same allowance as the stored card's `grantOffer` (a card that showed
no offer, or showed another figure because the session or grant changed meanwhile, makes no
grant; CodeRabbit, #138). Then, under
the grant row's lock, one of three cases:

- **No grant yet**: insert it with `grants_made = 1`, `allowance = 25`.
- **Allowance used** (`calls_used = allowance`) and `grants_made < 3`: `grants_made += 1`,
  `allowance = GRANT_STEPS[grants_made - 1]`.
- **Tool or server changed while calls remain** (`calls_used < allowance`): leave
  `grants_made` and `allowance` unchanged; no `grants_made < 3` check applies.

In every case: record the current fingerprint and server, `calls_used += 1` for the card's
call, and set its `session_grant_id`. A grant with `calls_used = allowance = 100` is refused. If any check fails, the card is decided as a plain approval and the
response says the grant wasn't made. `grant: true` with `approved: false` is rejected (400).

## Card descriptor (`ApprovalDescriptor`)

Gains `grantOffer: { allowance: number } | null` and `earlyReason?: 'copied_passage' |
'too_long' | 'allowance_used'`. Display only; the server re-checks on decision. A run's card
offers nothing once the run's one session has ended (End session or the run's end), as the
decision would refuse it (owner, #137 and #138 reviews).

## Server Actions (`lib/server/actions/session-grants.ts`, `withOwner`)

| Action                                  | Result                                                                                                                                                                                    |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `listSessionGrants({ conversationId })` | the open session (or none): its kind, when it ends if idle, and each grant's persona, tool, server display name, calls used, allowance, stopped                                           |
| `stopSessionGrant({ grantId })`         | sets `stopped_at`, reason `owner`; next call gets a card                                                                                                                                  |
| `endGrantSession({ conversationId })`   | ends **every** open session of the conversation in one action: its own session and, during a room run, the run's session (`ended_at`, reason `owner`); the next call gets a card (FR-016) |

`listSessionGrants` and `endGrantSession` also take `{ roomId }`, read as the room's
conversation (PR3a). With the gate off, or for another owner's conversation, the list is empty
and End session ends nothing; Stop allowing refuses. The view carries names and counts only:
no arguments, results or argument hashes.

All three are discovered by the owner-only route sweep (`tests/integration/route-sweep.test.ts`).

## Display (`lib/chat/tool-view.ts`)

`decidedBy: 'session'` → label "Allowed for this session", with the real kind and server
display name from the descriptor (research R8).
