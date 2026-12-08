# Research: Approve a read tool for the rest of the session

Decisions taken while planning 027. Each names what was chosen, why, and what else was
considered. Code references are to `main` at 23b2c5d.

## R1. Where the grant is made: at the owner's decision, not at the next call

- **Decision**: the owner's approval response carries `grant: true`. `turn-prep` (which
  already checks each decision against its pending row, `lib/server/chat/turn-prep.ts:122`)
  calls `grantOnDecision` in the same transaction as `decideCall`. It re-checks the gate,
  that the tool is still grantable, the session and the allowance, then creates the grant (or
  escalates it) and counts the card's own call as its first.
- **Rationale**: the decision is the only moment the owner's intent exists. Making it there
  means a model, a replayed request or a later call can never create a grant (FR-001,
  FR-019). Counting the card's call makes three grants cover exactly 100 (spec, Assumptions).
- **Alternatives**: a separate "allow" action after approval (two clicks, and a window
  where the next call already got a card); creating the grant lazily at the next call from a
  flag on the decided row (the next call would have to trust stored intent across requests).

## R2. Sessions: a row, ended lazily

- **Decision**: a `grant_sessions` row per session, created by the first grant in it. A chat's
  or a room's session is open while `ended_at` is null and either its last activity is less
  than 30 minutes old or (in a room) a round is running. A room run's session is keyed by the
  run and is open while the run hasn't ended. Activity is bumped on the owner's message, a
  round's start and end, a turn's start and end, and each tool call. The idle rule applies
  only to own sessions; a run's session ends exactly when its run does. A check that finds a
  session closed sets `ended_at` and the reason before answering (data-model.md, "Open").
- **Rationale**: serverless (constitution VII): no timer has to fire. "Starts with the owner's
  first message" (spec, Terms) needs no row until something depends on it. A running round
  counts as activity, so a long round waiting on cards doesn't end a session under the owner
  (spec, Edge Cases).
- **Alternatives**: `conversations.last_message_at` alone (doesn't see a running round, and
  can't record End session); a scheduled sweeper (a new moving part for no gain).

## R3. Which sessions a call belongs to

- **Decision**: `RoomContext` gains `runId`, read from the round row in `runRoomTurn`
  (`lib/server/rooms/turn.ts:262`), never from the request. A room turn with a `runId`
  belongs to that run's session; without one, to the room's current session. A direct chat
  turn belongs to its conversation's current session. A schedule's own run (`entry.preapproval`
  set) and research runs never consult session grants.
- **Rationale**: FR-003 and FR-004 need the server to decide the session from its own rows.
  A room run started by a schedule is still a room run: its cards are the owner's, so a grant
  made on one lasts for that run.
- **Alternatives**: one session per conversation for ever (the problem Q39 resolved).

## R4. Order of decisions in a room

- **Decision**: in `toolApproval` (`lib/server/chat/tools.ts:346`), a call 022 covers (covered
  turn, switch on, this persona's tool on the confirmed list) is decided by 022 alone: approved,
  or a card past its caps, argument limit or time guard. The session grant is tried only for
  calls 022 doesn't cover; then `approvalFor` (a card). A schedule's pre-approval keeps its
  own branch, unchanged. _Corrected 2026-12-06 after CodeRabbit's review of #130: falling
  through to the grant would have let a grant approve a fifth call in a reply that 022's cap
  sent to a card._
- **Rationale**: FR-005: 022 decides what it covers, under its limits, and doesn't use the
  grant's allowance. Trying 022 first keeps every existing 022 test unchanged.
- **Alternatives**: grant first (would drain the allowance on calls 022 would have run).

## R5. Counting under concurrency

- **Decision**: `reserveGrantedCall` locks the grant row (`select … for update`) at READ
  COMMITTED, re-reads `calls_used` and `allowance`, checks everything else, inserts the
  `tool_calls` row (`approved`, `decided_by = 'session'`, `session_grant_id`) and increments
  `calls_used`, in one transaction. A unique `(session_id, persona_id, tool_id)` makes
  `grantOnDecision` an upsert under the same lock. A real-Postgres race script (as 022's
  `scripts/rooms-preapproval-races.ts`) runs N concurrent reservations against one remaining
  call.
- **Rationale**: one counter per grant, one lock; two members never share a grant, so rooms
  don't contend. PGlite serializes, so it can't prove this (019, 022).
- **Alternatives**: counting `tool_calls` rows under a lock (022's way; a stored counter is
  simpler here because there is one grant row to lock).

## R6. The copied-passage check

- **Decision**: a pure function. Normalize text (lowercase, strip punctuation, collapse
  spacing) into words; build the set of 8-word sequences from the session's other members'
  replies and from every tool result in the session; reject the call if any of its argument
  string values contains one. The session's text is read from the session's conversation:
  messages and `tool_calls` results from the session's actual start (data-model.md, "Passage
  window"), which may be before its first grant.
  The owner's messages are left out. Exported so a removal check can switch it off.
  After the owner's #136 review and CodeRabbit's of #137 (PR2d): words are compared in two
  readings, on both sides: split at any mark between letters (commas, underscores, hyphens,
  slashes, dots, zero-width characters), and with marks inside a word dropped, so
  `tran-script` still matches `transcript`. Apostrophes join; a URL stays one word, even in
  quotes; object keys are read as well as values; each Chinese or Japanese character counts as
  a word. What it still misses is
  recorded in threat row SG8.
- **Rationale**: the planted-text pattern is copying a reply's or result's words into a
  request (RM1, Q37). Eight words keeps identifiers and URLs, single tokens, out (spec,
  Assumptions). With at most 200 characters of arguments, the check is cheap; the session's
  text is bounded by the idle end and a run's limits.
- **Alternatives**: a minimum character count (trips on URLs and ids); a model judging the
  request (untestable, and steerable); the burst check (not adopted, Q40).

## R7. The grant offer on the card

- **Decision**: when a card is created (`turn-core.ts:425` attaches `approvalDescriptor`), the
  descriptor gains `grantOffer`: `{ allowance: 25 | 50 | 25 }` or null. Null for a write,
  unknown, disabled or Off tool, with the gate off, after 100 calls, or for a call that
  reached a card because of the argument limit or the copied-passage check; then the card
  also carries `earlyReason`. `grantOnDecision` re-checks all of it; the offer is display
  only.
- **Rationale**: the owner sees what the grant gives before choosing it (FR-001). The server
  never trusts the offer it rendered.

## R8. Displaying granted calls

- **Decision**: a granted call's stream part carries the real descriptor (persona, tool,
  server display name, kind) and `decidedBy: 'session'`, and `tool-view` shows "Allowed for
  this session". The same helper builds descriptors for cards and for granted calls.
- **Rationale**: avoids #118, where calls without a card show `write` and the internal server
  name because only approval-request chunks carry a descriptor
  (`lib/chat/tool-view.ts:72`).

## R9. Stopping

- **Decision**: **Stop allowing** sets `stopped_at` on one grant; **End session** sets the
  session's `ended_at` with `end_reason = 'owner'`. Both are owner-scoped Server Actions;
  the next reservation reads them under the grant's lock, so they take effect for the next
  call, including in a running turn. Deleting a persona, tool, server, conversation or room
  cascades; leaving a room sets `stopped_at` with `stop_reason = 'left'` (FR-017).
- **Rationale**: FR-016, FR-017; mirrors 022's turn-off.

## R10. Settings → Tool approvals

- **Decision**: `summarizeApprovals` counts `decided_by = 'session'` in `withoutCardBy.session`,
  and a card the owner answered with a grant still counts as a card. Repeat reads after a
  grant fall to zero by construction, which is SC-008's measure.
- **Rationale**: the evidence for 027 came from this section; it should show the change.
