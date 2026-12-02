# Research: Read tools without a card in a room's rounds (022)

**Date**: 2026-12-02 | **Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

Every decision below is read from the code on `main` (`5093596`) unless it says otherwise.

## R1. Where the decision is made

- **Decision**: a new policy function, `roomApprovalFor`, next to `scheduleApprovalFor` in
  `lib/server/mcp/policy.ts`, called from `loadChatTools`' `toolApproval`
  (`lib/server/chat/tools.ts:334`) when the turn carries a room context. With no context, or
  the gate off, it returns exactly `approvalFor` (FR-005).
- **Rationale**: 012 already put its exception there, with the review literal passed in and
  the set built on the server from the run's own row (SR5). Reusing that shape keeps one place
  where "no card" can be decided.
- **Alternatives**: a wrapper in `runRoomTurn` around the tool set (two places decide approval,
  and the chat path could drift from it); a per-tool `needsApproval` (scattered, and it can't
  see the round).

## R2. Counting the caps without a race

- **Decision**: the decision is **async** and **reserves** the call. AI SDK 7's
  `toolApproval` may return a promise (`GenericToolApprovalFunction` returns
  `MaybePromiseLike<ToolApprovalStatus>`, `node_modules/ai/dist/index.d.ts`) and receives the
  tool call with its id and input. In one transaction at READ COMMITTED, the decision locks
  the room and then the round `FOR UPDATE` (the order #78's `endOverdueRound` uses, so they
  can't deadlock), re-reads the switch, the entry and the round, counts the round's and the
  reply's `decided_by = 'room'` rows, and inserts the call's `tool_calls` row as `approved`
  with `decided_by = 'room'`, `room_round_id`, the args and their hash. Only then does it
  return `approved`. Past a cap, it returns `user-approval` (a card), never a failure.
- `execute` then claims that row (`approved → running`) as it does for an owner-approved
  card, so a call runs at most once (FR-009) and an argument change after approval is still
  refused (`argsHash`).
- **Rationale**: 012's `insertAutoCall` inserts at `execute`, after the SDK already treated
  the call as approved. A cap checked there could only fail the call, not give it a card. The
  spec wants a card (US2-1).
- **Alternatives**: an advisory lock per round (fine, but the round row lock already exists and
  is what #78 uses); a counter column on the round (a second source of truth beside the rows).
- **Real Postgres**: PGlite has one connection, so the race tests pass whatever the locks do
  (019 found the same: `tests/integration/account-races.test.ts`). The concurrency proof is a
  race script on a real database, like `pnpm account:races` (019 T053), run by the owner or in
  CI against a disposable database. FR-006 and SC-003 are not verified by PGlite alone.

## R3. Which turns are covered

- **Decision**: decided in `runRoomTurn` (`lib/server/rooms/turn.ts:80`) from the round row,
  never from the request, and passed down as `roomContext`:
  - `round.kind === "message"`, `round.style === "independent"`, `round.runId === null`,
    `round.status === "running"` (all stored when the round started; FR-003);
  - and the turn can't see another member's reply from this round (FR-015): with no facilitator,
    every `reply`; with a facilitator, only its `open` turn.
- `roomContext` = `{ roomId, roundId, messageId, covered }`. `covered: false` still records
  nothing new; it just means `approvalFor`.
- A resumed reply (after a card) keeps its message id (`resumingMessage.id = own.id`), so its
  earlier automatic calls still count towards its 4 (edge case, #69).
- **Rationale**: `round.kind`, `style`, `runId` and `speakers` are fixed at start
  (`rooms/speakers.ts`), so changing the room's style can't widen a round.

## R4. The room switch and its list

- **Decision**: two tables (see [data-model.md](./data-model.md)). `room_read_preapprovals`
  holds the switch and when it was confirmed. `room_read_preapproval_tools` holds the confirmed
  list: room, persona, tool, the tool's fingerprint and its source URL at confirmation.
- Turning it on is one server action that computes the list on the server (each member's tools
  that are `read`, exposed and set to "Needs approval"), returns it for the confirmation, and
  stores exactly the list the owner confirmed, checked again against the server's own list
  (a tool the client adds is refused).
- **Needs review**: the room is "Needs review" when today's eligible list differs from the
  stored one (a member joined, a tool appeared, a fingerprint or URL changed). New items aren't
  covered; changed ones stop applying (FR-004). It never fixes itself.
- **Rationale**: the constitution allows automatic read tools "only when the user has
  allow-listed them for that persona" (`constitution.md:92`). Each row is one tool of one
  persona, so the room switch is still a per-persona allow-list, confirmed in one action.
- Leaving and deleting: rows reference `room_members (room_id, persona_id)` and `tools` with
  `ON DELETE CASCADE`, so a member who leaves, or a deleted tool, persona or room, takes its
  rows with it (FR-014). A member who returns has none.

## R5. Server address

- **Decision**: store `tool_sources.url` at confirmation, and compare it at every call. A
  source whose URL changed is not covered, even if its tools' fingerprints match.
- **Rationale**: FR-004. The fingerprint covers the tool's definition, not where it is served.

## R6. Argument length

- **Decision**: a pure function measures the call's input: the longest string value, and the
  total of all string values, both ≤ 200 characters (Q4). Numbers and booleans count by their
  text. Anything longer gets a card, never trimmed (FR-007). Measured before the row is
  reserved.

## R7. Context window and the turn's time limit (spec edge case, 2026-12-02)

- **Finding**: the app has no record of a model's context window (no field in models or
  settings). Each tool result is cut at 8,000 characters (`MAX_RESULT_CHARS`,
  `lib/server/chat/tools.ts:92`), and a turn takes at most 5 steps (`stopWhen:
isStepCount(5)`, `lib/server/chat/turn-core.ts`).
- **Decision**:
  1. **Context**: the reply cap bounds it. At most 4 automatic results, so at most 32,000
     characters (about 8,000 tokens) of automatic results in one reply. No per-model check in
     v1. Recorded as a risk in the review; if a small model fails on it in a live round, a
     per-model limit is its own change.
  2. **Time**: past **180 seconds** into the turn's request (of its 280, `ROOM_TURN_LIMIT_MS`),
     a call gets a card instead of running automatically. A card ends the request; the resumed
     reply gets a fresh 280 seconds. So an automatic chain can't by itself carry a reply into
     the time limit (#83).
- **Spec follow-up**: the edge case says "tested with a small-context model setting". No such
  setting exists. The plan tests the bound instead (a 5th call in a reply gets a card) and the
  time guard (a call at 181 s gets a card). The owner decides whether that's enough or whether
  a per-model setting is wanted.

## R8. How it shows

- **Decision**: `decided_by = 'room'` on `tool_calls`; the approval reason is
  "Pre-approved for this room", which `tool-view.ts` maps as it does schedules
  (`/^Pre-approved by schedule /`). The card shows the persona, tool, server, exact arguments
  and result (FR-010), the same component as an owner-decided card.
- The room shows "N of 8 lookups ran without a card" for the current round and a list (persona,
  tool, server, arguments), read from `tool_calls` by `room_round_id` (FR-011). It stays with
  the round.
- Logs: ids and counts only; never arguments or results (FR-017, the redacting logger).

## R9. The gate

- **Decision**: `ROOM_READ_PREAPPROVAL_REVIEWED = false` in `policy.ts`, tied by a unit test to
  `specs/022-room-read-preapproval/reviews/preapproval.md` (may be `true` only while that record
  says `passed`), as 012's literal is (FR-018). With it false: no switch is shown, the action
  refuses, and `roomApprovalFor` returns `approvalFor`.

## R10. Threat model

- **Decision**: new rows RP1–RP8 in `specs/009-security-hardening/threat-model.md`, one per
  FR-021 item, each with a removal check logged in `reviews/removal-checks.md`; an accepted
  risk RP-A1 for FR-019 (1,600 characters a round); RM1 and C-11 amended (FR-020).
