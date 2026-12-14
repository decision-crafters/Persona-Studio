---
description: "Tasks for 027 approve a read tool for the rest of the session"
---

# Tasks: Approve a read tool for the rest of the session

**Input**: design documents in `specs/027-session-read-grants/`: spec.md (from roadmap 027,
Q37–Q40 answered 2026-12-06), plan.md, research.md (R1–R10), data-model.md,
contracts/session-grants.md, quickstart.md.

**Prerequisites**: the owner has merged the docs PR carrying this spec, plan and task list.
No implementation before that.

**Tests**: required (constitution IX; FR-026, SC-006).

- Every test task is written and seen failing before the task that makes it pass.
- A threat row SG1–SG9 closes only after its removal check is logged in
  `specs/009-security-hardening/reviews/removal-checks.md` (control removed, named test fails,
  file restored byte for byte, checksum recorded).
- Synthetic data, the mock model and `tests/fake-mcp/server.ts` only (FR-022). Its
  `lookup_note` is the read tool; its description switch (012 T003) changes a fingerprint.

**PR slices** (plan.md), each with CI green. Every one changes or prepares approval
behaviour, so **each needs the owner's recorded GitHub review (Q14)**.

| PR   | Contents                                                                                                              | Gate    |
| ---- | --------------------------------------------------------------------------------------------------------------------- | ------- |
| PR1  | Schema, migration, pure rules, repo reads, descriptor helper, `tool-view` and summary maps                            | n/a     |
| PR2a | Chat: granting at the decision, reservation, the card's offer, scope (T012b, T014–T021)                               | `false` |
| PR2b | Rooms and runs: the room's and the run's sessions, after 022; grants through a run (T023–T028)                        | `false` |
| PR2c | Argument limit and copied-passage check under a grant, and the card's early reason (T032, T034)                       | `false` |
| PR2d | Escalation and race script, Stop allowing, End session, idle end, SG1–SG8 (T029–T031, T035, T038, T042)               | `false` |
| PR3a | Actions, the card's third choice, "Allowed in this session", Settings counts, e2e (T022, T027, T036, T037, T039–T041) | `false` |
| PR3b | Injection tests (SG9), threat model (SG-A1, RM1), C-11, review record, all checks (T033, T043–T046)                   | `false` |
| PR4  | Opens the gate after the owner's review passes                                                                        | `true`  |

Each task names its slice at the start of its description (`PR1:` … `PR4:`). PR2 was split
into PR2a, PR2b and PR2c before it started, to keep each PR small (owner, 2026-12-07); PR2c
was split again into PR2c and PR2d before it started (owner, 2026-12-07). PR3 was split into PR3a (UI) and PR3b (governance) before it
started (owner, 2026-12-07).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on unfinished tasks).
- **[Story]**: US1–US5 from spec.md. Setup, Foundational and Polish tasks carry no story label.

## Path conventions

Single Next.js app at the repository root: server code in `lib/server/`, client helpers in
`lib/chat/`, components in `components/`, tests in `tests/unit`, `tests/integration`,
`tests/e2e`, race scripts in `scripts/` and `tests/races/`.

---

## Phase 1: Setup

- [x] T001 PR1: Add `SESSION_READ_GRANT_REVIEWED = false`, `GRANT_STEPS = [25, 75, 100] as const`, `GRANT_IDLE_MS = 30 * 60_000` and `PASSAGE_WORDS = 8` with doc comments citing 027 FR-008, FR-011 and FR-023 in `lib/server/mcp/policy.ts`
- [x] T002 [P] PR1: Create the empty review record `specs/027-session-read-grants/reviews/grant.md` with `Status: pending` (the gate test reads it), modelled on `specs/022-room-read-preapproval/reviews/preapproval.md`

---

## Phase 2: Foundational (blocks every story)

**Tests first**

- [x] T003 [P] PR1: Gate test in `tests/unit/mcp-policy.test.ts`: `SESSION_READ_GRANT_REVIEWED` is `false` while `specs/027-session-read-grants/reviews/grant.md` doesn't say `passed`, as 022's
- [x] T004 [P] PR1: Unit tests for the pure rules in `tests/unit/session-grant-rules.test.ts`: session open or closed (ended; run ended; idle `now - last_activity_at >= 30 min`; open while a room round is running); allowance steps (`grants_made` 1 → 25, 2 → 75, 3 → 100); grant offer (null when `grants_made = 3` and `calls_used = allowance`, null for write, unknown, disabled or Off tools, otherwise `{ allowance: 25 | 50 | 25 }`)
- [x] T005 [P] PR1: Unit tests for the copied-passage check in `tests/unit/session-grant-passage.test.ts`: an 8-word run copied from a source text is found ignoring case, punctuation and spacing; 7 words isn't; a URL or a 36-character id isn't; a passage split across two argument values isn't (documented limit); non-string values are ignored
- [x] T006 [P] PR1: Schema test in `tests/integration/session-grants-schema.test.ts`: tables, enums, unique `(owner_id, session_id, persona_id, tool_id)`, check constraints "`calls_used <= allowance`" and "`allowance <= 100`", one open own session per conversation, cascades from conversation, persona, tool and room run, `tool_calls.session_grant_id` set null on grant delete

**Implementation**

- [x] T007 PR1: Schema in `lib/server/db/schema.ts` per data-model.md: `grantSessions` (`conversation_id` not null → conversations cascade; `room_run_id` null → room_runs cascade; `started_at`, `last_activity_at` not null; `ended_at` null; `end_reason` enum `grant_session_end`: `idle`, `owner`, `run_ended`), `sessionReadGrants` (`grants_made` smallint 1–3, `allowance` smallint "cumulative: 25, 75, 100", `calls_used` smallint 0–100, `fingerprint` and `server_url` not null, `stopped_at` null, `stop_reason` enum `session_grant_stop`: `owner`, `left`), `tool_call_decided_by` gains `session`, `toolCalls.sessionGrantId` with a partial index where not null
- [x] T008 PR1: Run `pnpm db:generate`, name the file `drizzle/0028_session_read_grants.sql`, keep the journal tag in sync; T006 passes
- [x] T009 [P] PR1: Pure rules in `lib/server/grants/rules.ts`: `sessionOpen`, `allowanceAfter`, `grantOffer`; T004 passes
- [x] T010 [P] PR1: Copied-passage check in `lib/server/grants/passage.ts`: `normalizeWords`, `passageSet(texts, PASSAGE_WORDS)`, `copiesPassage(args, set)`, exported so a removal check can switch it off; T005 passes
- [x] T011 PR1: Repo reads in `lib/server/repos/session-grants.ts` (owner first): `currentSession(db, ownerId, { conversationId, roomRunId })` (closes an idle one with `end_reason = 'idle'`), `getGrant`, `listGrantsForSession`, `sessionText(db, ownerId, session, { excludePersonaId })` (other members' replies and every tool result since the session started; the owner's messages excluded; research R6)
- [x] T012 [P] PR1: The descriptor types gain optional `grantOffer` and `earlyReason` (`lib/chat/types.ts`, `lib/server/mcp/policy.ts`; research R7 and R8), filled by PR2 (T012b); `lib/chat/tool-view.ts` maps `decidedBy: 'session'` to "Allowed for this session" with the descriptor's real kind and server display name; unit test in `tests/unit/tool-view.test.ts`
- [x] T012b PR2a: One descriptor helper for cards and calls without a card in `lib/server/chat/tools.ts` that fills `grantOffer` and `earlyReason` (split from T012 after CodeRabbit's #132 review; done with T021 and T031)
- [x] T013 [P] PR1: `summarizeApprovals` counts `decided_by = 'session'` in `withoutCardBy.session` in `lib/server/approvals/summary.ts`, and a card answered with a grant still counts as a card; tests in `tests/unit/approval-summary.test.ts`

**Checkpoint**: PR1 opens. No behaviour change: every existing test passes unchanged (SC-007).

---

## Phase 3: User Story 1 — Allow a lookup for the rest of the chat (P1) 🎯 MVP

**Goal**: in a direct chat, a grant on a read tool's card lets that persona's later calls to
that tool run without a card for the session.

**Independent Test**: a scripted chat with four calls to `lookup_note`; grant on the first
card; the other three run without a card, shown and citable; another tool, a write tool,
another persona and another conversation still get cards (spec US1).

**Tests first**

- [x] T014 [P] [US1] PR2a: Integration test in `tests/integration/session-grants.test.ts`: grant on the first card, three granted calls recorded `approved`, `decided_by = 'session'`, with `session_grant_id`, each shown "Allowed for this session" and citable only by its own reply (FR-020); SC-001
- [x] T015 [P] [US1] PR2a: Scope tests in `tests/integration/session-grants-scope.test.ts`: another tool, the same tool name on another server, another persona, another conversation, a schedule's run and a research run all get what applies today; a write or unknown tool's card has no offer and `grant: true` on it is refused (FR-002, FR-003); SC-003
- [x] T016 [P] [US1] PR2a: Decision tests in `tests/integration/session-grants-decision.test.ts`: `grant: true` with `approved: false` is 400; a grant with the gate off, on a changed tool or after the card was an early card is decided as a plain approval and the response says the grant wasn't made; a replayed decision makes no second grant (FR-001, FR-019)

**Implementation**

- [x] T017 [US1] PR2a: `grantOnDecision` in `lib/server/repos/session-grants.ts`: in the transaction that decides the card, re-check gate, tool (exposed read, "Needs approval", unchanged), session (open or created now), `grants_made < 3`, not an early card; upsert the grant (`grants_made += 1`, `allowance = GRANT_STEPS[n-1]`, fingerprint, server, `calls_used += 1`), set the card call's `session_grant_id` (contract "Granting")
- [x] T018 [US1] PR2a: Accept `grant?: boolean` on approval decisions and call `grantOnDecision` beside `decideCall` in `lib/server/chat/turn-prep.ts`; validate with zod; T016 passes
- [x] T019 [US1] PR2a: `reserveGrantedCall` in `lib/server/repos/session-grants.ts`: one READ COMMITTED transaction, open session, `select … for update` on the grant, not stopped, tool unchanged and eligible, `calls_used < allowance`, insert the `tool_calls` row, `calls_used += 1`, bump `last_activity_at`; idempotent per `(conversation, toolCallId)` with the same args hash (FR-013; contract "Reservation")
- [x] T020 [US1] PR2a: `sessionApprovalFor` in `lib/server/mcp/policy.ts` (gate, exposed read tool, `argumentsWithinLimit`, `reserve()` returns `reserved`; anything else or a throw is `approvalFor`), and the chat branch in `toolApproval` in `lib/server/chat/tools.ts` after the schedule branch (contract "Ordering"); T014, T015 pass
- [x] T021 [US1] PR2a: Granted calls carry the real descriptor and `decidedBy: 'session'` in their stream part in `lib/server/chat/turn-core.ts` (research R8; avoids #118)
- [x] T022 [US1] PR3a: The card's third choice "Approve, and allow for the rest of this session (up to N calls)", not preselected, shown only with a `grantOffer`, in `components/chat/tool-call-card.tsx`; send `grant: true` from `lib/chat/use-persona-chat.ts`

**Checkpoint**: in a chat, one card instead of four (SC-001), with the gate forced on in tests.

---

## Phase 4: User Story 2 — Allow a lookup for one member in a room (P1)

**Goal**: a grant covers one member in the room's session, in every round kind; a run is its
own session; 022 decides first.

**Independent Test**: spec US2.

**Tests first**

- [x] T023 [P] [US2] PR2b: Integration test in `tests/integration/session-grants-rooms.test.ts`: a grant for one member applies in independent, Discuss and in-turn rounds and the facilitator's turns; another member gets a card; a grant made in a run ends with the run (`end_reason = 'run_ended'`); a run started after a room grant is a new session; a call covered by 022 is decided by 022 and leaves `calls_used` unchanged, and a covered call past 022's caps (a fifth in a reply, a ninth in a round) gets a card even with a grant for that tool; a coverage check that throws sends the call to 022, never to the grant (FR-003, FR-004, FR-005)

**Implementation**

- [x] T024 [US2] PR2b: `RoomContext` gains `runId`, read from the round row in `lib/server/rooms/turn.ts` and typed in `lib/server/mcp/policy.ts`, never from the request (research R3)
- [x] T025 [US2] PR2b: Room branch in `toolApproval` in `lib/server/chat/tools.ts`: a call 022 covers is decided by `roomApprovalFor` alone, and a covered call it refuses (past its caps, argument limit or time guard) gets a card; only a call 022 doesn't cover uses `sessionApprovalFor` with the run's or the room's session; then `approvalFor` (research R4)
- [x] T026 [US2] PR2b: Activity: bump the room's own session on a round's start and end, and end a run's session when the run ends, in `lib/server/grants/service.ts`, called from the round and run code in `lib/server/rooms/`
- [x] T027 [US2] PR3a: Send `grant: true` with an approval from `lib/chat/use-room-turn.ts`
- [x] T028 [US2] PR2b: Carry the grant through a run's approvals: `decideRoomRunApproval` input in `lib/server/actions/room-runs.ts` and the zod schema in `lib/server/rooms/runs/decide.ts` accept `grant?: boolean`; the workflow payload in `lib/server/rooms/runs/workflow.ts`, `workflow-steps.ts` and `steps.ts` carries `{ approvalId, approved, grant? }` to the resumed turn, which passes it to `grantOnDecision` beside `decideCall`; integration test in `tests/integration/session-grants-rooms.test.ts` that a grant made on a paused run's card covers the run's later calls and ends with the run

**Checkpoint**: T023 passes; every existing room and 022 test passes unchanged.

---

## Phase 5: User Story 3 — The cap grows only when the owner grants again (P1)

**Goal**: 25, then 50, then the rest of 100, never more; safe under concurrency.

**Independent Test**: 101 calls, granting on every card: cards at 1, 26 and 76; call 101's
card has no offer (spec US3).

**Tests first**

- [x] T029 [P] [US3] PR2d: Integration test in `tests/integration/session-grants-allowance.test.ts`: SC-002's 101 calls; an approval without a grant leaves the allowance unchanged; after 100 every call's card has `grantOffer: null` until the session ends; a re-grant after a tool change re-records fingerprint and server without changing `grants_made` while calls remain (data-model.md)
- [x] T030 [P] [US3] PR2d: Race harness in `scripts/session-grant-races.ts` and `tests/races/session-grant-races.ts`, with `"session-grants:races"` in `package.json`, as 022's: N concurrent reservations against one remaining call, two tabs, two members; 0 grants past their allowance on a real Postgres; PGlite runs reported inconclusive (FR-009; SC-004). The harness is in PR2d; the run on a real Postgres is the owner's, and SG4 stays open until it passes

**Implementation**

- [x] T031 [US3] PR2d: Escalation in `grantOnDecision` and the offer in the card descriptor (`allowance_used` early reason) in `lib/server/repos/session-grants.ts` and `lib/server/chat/turn-core.ts`; T029 passes

**Checkpoint**: T029 passes; the race script is ready for the owner to run on a disposable database before PR4.

---

## Phase 6: User Story 4 — Planted text gets no further (P1)

**Goal**: the argument limit and the copied-passage check bring the card back; planted text
can't create, widen or extend a grant.

**Independent Test**: an obedient model with text planted in a tool result and another
member's reply (spec US4).

**Tests first**

- [x] T032 [P] [US4] PR2c: Integration test in `tests/integration/session-grants-limits.test.ts`: over 200 characters (longest value, or all values together) gets a card, never cut (FR-010); an 8-word passage from another member's reply or a tool result in the session gets a card with `earlyReason: 'copied_passage'`, whatever is left of the allowance; the owner's own words don't count; a grant on that early card is refused (FR-011)
- [x] T033 [P] [US4] PR3b: Injection test in `tests/integration/session-grants-injection.test.ts` with the obedient mock model: planted requests for a write, a memory, a setting, another tool, a new grant and repeated calls; 0 writes, 0 accepted memories, 0 setting changes, 0 new or widened grants, no copied passage sent, at most the allowance run; a repeated lookup gets no citation (FR-019, FR-020); SC-005

**Implementation**

- [x] T034 [US4] PR2c: Passage check inside `reserveGrantedCall` (`sessionText` → `passageSet` → `copiesPassage`, returning `copied_passage`) in `lib/server/repos/session-grants.ts`, and the card's `earlyReason` text ("This request repeats words from another reply or a tool result") in `components/chat/tool-call-card.tsx`; T032 passes

**Checkpoint**: T032 passes in PR2; T033 in PR3.

---

## Phase 7: User Story 5 — The owner sees and stops it (P1)

**Goal**: "Allowed in this session", Stop allowing, End session, the idle end, Settings counts.

**Independent Test**: stop a grant while a turn runs; the next call gets a card (spec US5).

**Tests first**

- [x] T035 [P] [US5] PR2d: Integration test in `tests/integration/session-grants-stop.test.ts`: Stop allowing and End session take effect for the next call, including mid-turn; 30 minutes idle ends the session (`end_reason = 'idle'`) and the next message starts a new one with no grants; a member leaving sets `stop_reason = 'left'`; deleting the persona, tool, server, conversation or room ends its grants; nothing returns by itself (FR-016, FR-017)
- [x] T036 [P] [US5] PR3a: Actions test in `tests/integration/session-grants-actions.test.ts`: `listSessionGrants`, `stopSessionGrant`, `endGrantSession` are owner-only and found by `tests/integration/route-sweep.test.ts`; another owner sees and stops nothing
- [x] T037 [P] [US5] PR3a: E2E in `tests/e2e/session-grants.spec.ts`: the card's third choice, "Allowed in this session" with counts, Stop allowing, End session, keyboard-only, announced, axe with no serious or critical violations at 360 px (FR-022)

**Implementation**

- [x] T038 [US5] PR2d: `stopGrant`, `endSession`, leave-room stop in `lib/server/repos/session-grants.ts` and `lib/server/grants/service.ts` (research R9); bump the chat session's activity on the owner's message in `lib/server/chat/turn-prep.ts`; T035 passes (the owner's message is noted in `lib/server/chat/handle-chat.ts`, where it is saved)
- [x] T039 [US5] PR3a: Server Actions `listSessionGrants`, `stopSessionGrant`, `endGrantSession` in `lib/server/actions/session-grants.ts`, thin and wrapped in `withOwner`; T036 passes
- [x] T040 [US5] PR3a: `components/chat/session-grants.tsx` ("Allowed in this session": persona, tool, server, calls used of allowance, when the session ends, Stop allowing, End session), placed in `components/chat/chat-page.tsx` and `components/rooms/room-view.tsx`; colours via `var(--…)` tokens only; T037 passes
- [x] T041 [US5] PR3a: Settings → Tool approvals shows granted calls apart in `components/settings/tool-approvals.tsx` (FR-018)

**Checkpoint**: all stories pass with the gate forced on in tests; with it off, nothing differs from today.

---

## Phase 8: Polish, governance and the gate

- [x] T042 PR2d: Threat rows SG1–SG8 in `specs/009-security-hardening/threat-model.md` (scope; kind; changed tool or server; allowance and escalation under concurrency; running twice; after Stop allowing, End session or the idle end; the argument limit; the copied-passage check), each with its removal check logged in `specs/009-security-hardening/reviews/removal-checks.md`
- [x] T043 PR3b: In `specs/009-security-hardening/threat-model.md`: threat row SG9 (planted text, T033), with its removal check logged in `specs/009-security-hardening/reviews/removal-checks.md`; accepted-risk row SG-A1 stating FR-024's figures (100 calls × 200 characters per persona, per tool, per session); RM1 amended to say what a card no longer holds (FR-025)
- [x] T044 PR3b: Roadmap C-11 amendment for 027 in `.specify/memory/roadmap.md` (proposed, not in force until the gate PR), through `/speckit-roadmap-write`
- [x] T045 PR3b: Fill `specs/027-session-read-grants/reviews/grant.md`: what is gated, the figures for FR-024's written acceptance, the race script's result on a real Postgres, links to the PR2 and PR3 reviews; status stays `pending` for the owner (done except the race script's result on a real Postgres, which the owner runs: T030)
- [x] T046 PR3b: Run every check CI runs (`pnpm format:check`, `typecheck`, `lint`, `design:check`, `test:unit`, `test:integration`, `build`, `test:e2e`) and the quickstart's automated table; SC-007 (done except the race run in the quickstart's table, T030; all CI checks pass)
- [x] T047 PR4 (#141; ticked before the owner's review, which accepted it after the merge: https://github.com/decision-crafters/Persona-Studio/pull/141#issuecomment-7560776319): After the owner's recorded review passes and `reviews/grant.md` says `passed`: set `SESSION_READ_GRANT_REVIEWED = true` in `lib/server/mcp/policy.ts`; T003 still passes against the record; mark C-11's amendment in force via `/speckit-roadmap-write`
- [ ] T048 After release, the owner records SC-008 from Settings → Tool approvals (counts only) per the "By hand" steps in `specs/027-session-read-grants/quickstart.md`, in the release check

---

## Dependencies & execution order

- **Setup (T001–T002)** → **Foundational (T003–T013)** blocks every story.
- **US1 (T014–T022)** comes first: US2–US5 reuse `grantOnDecision`, `reserveGrantedCall` and `sessionApprovalFor`.
- **US2, US3, US4, US5** each depend only on US1 and can then proceed in parallel; within PR2 their server tasks touch `session-grants.ts` and `tools.ts`, so sequence edits to those two files.
- **Polish**: T042 with PR2; T043–T046 with PR3; T047 is PR4 and needs the owner's passed review; T048 after release.
- Within each phase: tests first and failing, then implementation.

## Parallel examples

- Foundational: T003, T004, T005, T006 together; then T009, T010, T012, T013 together after T007–T008.
- US1: T014, T015, T016 together.
- After US1: T023 (US2), T029 and T030 (US3), T032 (US4), T035 (US5) together.
- PR3: T033, T036, T037 together.

## Implementation strategy

1. **MVP = Foundational + US1**: chat grants with the gate forced on in tests; behind the gate in code.
2. Add US3 (escalation, races) and US4 (limits, passage check) before rooms, because they bound the risk.
3. Add US2 (rooms and runs), then US5 (seeing, stopping, Settings).
4. PR3 brings UI, injection tests and the review record; PR4 opens the gate only after the owner's recorded review passes.
