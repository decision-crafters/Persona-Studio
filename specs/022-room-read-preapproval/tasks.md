---
description: "Tasks for 022 read tools without a card in a room's rounds"
---

# Tasks: Read tools without a card in a room's rounds

**Input**: design documents in `specs/022-room-read-preapproval/`: spec.md (clarified
2026-12-01 and 2026-12-02), plan.md, research.md (R1–R10), data-model.md,
contracts/room-preapproval.md, quickstart.md.

**Prerequisites**: the owner has merged the docs PRs (#91 and the plan's). No implementation
before that.

**Tests**: required (constitution IX; FR-021, SC-005).

- Every test task is written and seen failing before the task that makes it pass.
- A threat row RP1–RP8 closes only after its removal check is logged in
  `specs/009-security-hardening/reviews/removal-checks.md` (control removed, named test fails,
  file restored byte for byte, checksum recorded).
- Synthetic data, the mock model and `tests/fake-mcp/server.ts` only (FR-022). Its
  `lookup_note` is the read tool; its description switch (012 T003) changes a fingerprint.

**PR slices** (plan.md), each with CI green. Every one changes or prepares approval
behaviour, so **each needs the owner's recorded GitHub review (Q14)**.

| PR  | Contents                                                                  | Gate    |
| --- | ------------------------------------------------------------------------- | ------- |
| PR1 | Schema, migration, repo, eligible list, `tool-view` mapping               | n/a     |
| PR2 | Decision, reservation, caps, time guard, scope; race script; RP1–RP7      | `false` |
| PR3 | Actions, UI, injection tests (RP8), threat model, C-11/RM1, review record | `false` |
| PR4 | Opens the gate after the owner's review passes                            | `true`  |

Each task names its slice.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on unfinished tasks).
- **[Story]**: US1–US4 from spec.md. Setup, Foundational and Polish tasks carry no story label.

## Path conventions

A single Next.js app at the repo root: server code in `lib/server/`, components in
`components/`, tests in `tests/{unit,integration,e2e}/`, migrations in `drizzle/`.

---

## Phase 1: Setup

- [x] T001 Add the gate `export const ROOM_READ_PREAPPROVAL_REVIEWED = false;` with a doc comment in the style of `SCHEDULE_PREAPPROVAL_REVIEWED` (a literal on purpose; only a reviewed PR linking a passed record may change it) in `lib/server/mcp/policy.ts` (PR1)
- [x] T002 [P] Create the review record `specs/022-room-read-preapproval/reviews/preapproval.md` with **Outcome: pending**, its scope table (PR1–PR4), the rows it covers (RP1–RP8) and a blank accepted-risk section for FR-019 at "1,600 characters a round" (PR1)
- [x] T003 [P] Write the gate test first: `ROOM_READ_PREAPPROVAL_REVIEWED` may be `true` only while `reviews/preapproval.md` says `passed`, in `tests/unit/mcp-policy.test.ts`; see it pass with the literal `false` and fail if set `true` (PR1)

---

## Phase 2: Foundational (blocking prerequisites)

### Tests first

- [x] T004 [P] Unit tests for the argument length rule (research R6): "the longest string value and the total of all string values, both ≤ 200 characters"; numbers and booleans count by their text; 200 passes, 201 fails; nested objects and arrays counted, in `tests/unit/room-preapproval-args.test.ts` (PR1)
- [x] T005 [P] Unit tests for the eligible list and "Needs review" (research R4): eligible = each member's tools with kind `read`, exposed (enabled source, not drifted, permission "approval"); write, unknown, disabled, drifted and Off never appear; states `covered` / `new` / `changed` from stored fingerprint and `server_url`; a new member or tool → `new` and `needsReview: true`, in `tests/unit/room-preapproval-list.test.ts` (PR1)
- [x] T006 [P] Unit tests for the covered turn (research R3): covered only when `round.kind === "message"`, `round.style === "independent"`, `round.runId === null`, status `running`; with no facilitator every `reply`; with a facilitator only its `open`; never `close`; never `discuss` or `in_turn`, in `tests/unit/room-preapproval-covered.test.ts` (PR1)
- [x] T007 Integration test for the schema: rows cascade when a member leaves (`room_members` row deleted), when the tool, persona or room is deleted; a returning member has none; `tool_calls.room_round_id` set null when the round is deleted, in `tests/integration/rooms-preapproval-schema.test.ts` (PR1)

### Implementation

- [x] T008 Add to `lib/server/db/schema.ts`: `roomReadPreapprovals` (`room_id` PK → `rooms.id` ON DELETE CASCADE, `owner_id`, `enabled` boolean "default `false`" (named `enabled`, not `on`, a reserved SQL word), `confirmed_at` timestamptz null); `roomReadPreapprovalTools` (PK `room_id, persona_id, tool_id`; `(room_id, persona_id)` → `room_members` ON DELETE CASCADE; `tool_id` → `tools.id` ON DELETE CASCADE; `owner_id`; `fingerprint` text not null, "not empty"; `server_url` text not null; `created_at`); enum `tool_call_decided_by` gains `room`; `tool_calls.room_round_id` text null → `room_rounds.id` ON DELETE SET NULL, with an index where not null (PR1)
- [x] T009 Generate and name the migration `drizzle/0027_room_read_preapproval.sql` with `pnpm db:generate`, keep the journal tag in sync, add a check that `fingerprint <> ''` (PR1)
- [x] T010 [P] Implement the argument length rule `argumentsWithinLimit(input, 200)` in `lib/server/mcp/policy.ts` to pass T004 (PR1)
- [x] T011 [P] Implement the covered-turn rule `coveredTurn(round, turn)` in `lib/server/rooms/preapproval-rules.ts` to pass T006; whether a facilitator opens is read from `round.speakers` (an `open` turn), never from the room now (analyze I2) (PR1)
- [x] T012 Implement the owner-scoped repo `lib/server/repos/room-preapprovals.ts`: get switch and list; replace list and set `on`/`confirmed_at` in one transaction; turn off (keeps the list); remove one entry; list the round's `decided_by = 'room'` calls by `room_round_id` (PR1)
- [x] T013 Implement the eligible list and `needsReview` (`roomPreapprovalList`, pure, in `lib/server/rooms/preapproval-rules.ts`) and the rows it reads (`listRoomToolRows` in `lib/server/repos/room-preapprovals.ts`, every member's tools with `tool_sources.url`), to pass T005 (PR1)
- [x] T014 [P] Map `decidedBy: "room"` and the reason `ROOM_PREAPPROVAL_REASON` ("Pre-approved for this room", exported from `lib/chat/tool-view.ts`) before the schedule rule, since both are automatic, with a unit test in `tests/unit/tool-view-decided-by.test.ts` (PR1)

**Checkpoint**: PR1 adds tables and pure rules; no behaviour changes (SC-006: every existing test passes unchanged).

---

## Phase 3: User Story 1 — A researcher looks things up without a card each time (P1) 🎯 MVP

**Goal**: with the switch on and the list confirmed, a listed tool runs without a card in a covered round; everything else still waits.

**Independent test**: confirm a list holding `lookup_note` for one member; send a message in an independent room with scripted lookups. They run, are shown and can be cited. The same tool in Discuss, in-turn, chat, another room and a run shows a card; another member's tool shows a card.

### Tests first

- [x] T015 [P] [US1] Unit tests for `roomApprovalFor` (contract "The decision", steps 1–5): gate off, no context, `covered: false`, not read, not exposed, no entry, fingerprint or URL changed, switch off → exactly `approvalFor`; all good → `{ type: "approved", reason: "Pre-approved for this room" }`, in `tests/unit/room-preapproval-policy.test.ts` (PR2)
- [x] T016 [US1] Integration test, scripted mock model in an independent room with the gate forced on in the test: four `lookup_note` calls run with no card, each row `decided_by = 'room'` with `room_round_id`, inserted `approved` before the tool ran, the card shows exact arguments, result and the room mark, and each result is citable only by its own reply (FR-016) — SC-001, in `tests/integration/rooms-preapproval.test.ts` (PR2)
- [x] T017 [US1] Integration test for scope (SC-002): the same tool waits for a card in Discuss, an in-turn round, a facilitator's closing and members' replies when a facilitator opened, a chat, another room, a room run and a schedule; another member's tool and a tool not on the list wait; with no pre-approval nothing differs, in `tests/integration/rooms-preapproval-scope.test.ts` (PR2) — run turn, drifted tool and disabled server added in PR3 after the #104 review

### Implementation

- [x] T018 [US1] Implement `roomApprovalFor(t, roomContext, call, reviewed)` in `lib/server/mcp/policy.ts` (pure part, steps 1 and 3) and `reserveRoomCall` in `lib/server/repos/room-preapprovals.ts` (steps 2, 4, 5): one READ COMMITTED transaction, lock room then round `FOR UPDATE` (the order of `endOverdueRound`), re-read switch, entry, fingerprint, `server_url` and round status, count, insert the `tool_calls` row as `approved` with `decided_by = 'room'`, `room_round_id`, args and `argsHash` (PR2)
- [x] T019 [US1] Build `roomContext = { roomId, roundId, messageId, covered }` in `runRoomTurn` from the round row only (never the request), and pass it through `runPersonaTurn` → `turnCore` → `loadChatTools`, in `lib/server/rooms/turn.ts`, `lib/server/chat/turn-core.ts`, `lib/server/chat/tools.ts` (PR2)
- [x] T020 [US1] Make `toolApproval` in `lib/server/chat/tools.ts` async: with a room context call `roomApprovalFor`; otherwise exactly as today. `execute` claims a reserved room row (`approved → running`) like an owner-approved one; never inserts one (PR2)

**Checkpoint**: T015–T017 pass with the gate forced on in tests; the literal stays `false`.

---

## Phase 4: User Story 2 — It stops by itself (P1)

**Goal**: limits and changes put the card back without the owner watching.

**Independent test**: script nine lookups in a round over three members, and five in one reply; the ninth and the fifth wait for cards.

### Tests first

- [x] T021 [P] [US2] Integration tests for the caps and edges in `tests/integration/rooms-preapproval-limits.test.ts` (PR2): the 9th in a round and the 5th in a reply get a card; a reply resumed after a card keeps its count (same message id); arguments over 200 get a card, not trimmed; a changed fingerprint (fake server switch) or a changed `server_url` gets a card and the room says "Needs review"; a round ended, stopped, or overdue gets a card; a failed or timed-out call counts; the owner's tool rate limit fails the call as today, not retried; a retried request or a second tab runs each call once and counts it once
- [x] T022 [P] [US2] Unit test for the time guard (research R7): a call 180 s into the turn's request runs; at 181 s it gets a card; a resumed reply's clock starts again, in `tests/unit/room-preapproval-policy.test.ts` (PR2)
- [x] T023 [US2] Race harness `tests/races/room-preapproval-races.ts` with its own test in `tests/integration/room-preapproval-races.test.ts` (as 019's `account-races`): several connections call at once across two replies; on PGlite the removed-lock checks must come out **inconclusive**, not passed (PR2)

### Implementation

- [x] T024 [US2] Add the length check (T010) and the 180 s guard (measured from the turn request's start, passed in `roomContext`) to `roomApprovalFor` before reservation, in `lib/server/mcp/policy.ts` and `lib/server/rooms/turn.ts` (PR2)
- [x] T025 [US2] Add `pnpm rooms:preapproval-races` (`tsx --conditions=react-server scripts/rooms-preapproval-races.ts`) to `package.json`, refusing to run against a database that isn't marked disposable (PR2)
- [x] T026 [US2] Run `pnpm rooms:preapproval-races` on a disposable real Postgres, chosen by the owner; record counts only in `specs/022-room-read-preapproval/reviews/preapproval.md`: 0 rounds past 8, 0 replies past 4, and each removed-lock check caught (SC-003). Not done until a real database run is recorded (PR2, before PR4) — PR3 added races of turning the switch off and stopping a round against reservations (#104 review) — after the #105 review, the switch-off and round-stop races check transaction order and one call after the change, not clocks — done 2026-12-03: the owner ran it on a disposable, schema-only Neon branch from `main` at `9d8629b`; every race passed (10 rounds each) and all three removed-lock checks were caught; counts in the review record, RP4 closed

**Checkpoint**: caps, length, drift, time guard and round state all give a card.

---

## Phase 5: User Story 3 — The owner sees and stops it (P1)

**Goal**: the owner turns it on with one confirmation, sees what left and where, and turns it off at once.

**Independent test**: turn it off while a round runs; the next call waits for a card.

### Tests first

- [x] T027 [P] [US3] Integration tests for the actions (contract) in `tests/integration/rooms-preapproval-actions.test.ts` (PR3): `confirm` without `confirm: true`, with an empty list, or with an entry not on the server's eligible list is refused and stores nothing; confirming replaces the list and stores fingerprint and URL; turning off mid-round makes the next call a card and recalls nothing; removing one entry works; every action refuses with Rooms off and with the gate off; the route sweep finds them owner-only
- [x] T028 [P] [US3] E2E `tests/e2e/rooms-preapproval.spec.ts` (PR3): room settings has a "Tool permissions in this room" section (US3-5, FR-023) listing every member's tools with their own setting and what they do in this room (write and Off tools shown, not switchable); the switch shows each member's read tools by member and server with the words of US3-3 and an unticked confirmation; after a scripted round the room shows "N of 8" and lists persona, tool, server and arguments; turning off works by keyboard; announced; no serious or critical axe violations at desktop and 360 px — PR3 checks the gate-off state (section hidden, axe at desktop and 360 px), as 012 did before its review; the gate-on checks move to PR4 with T039 — gate PR: the gate-on test (turn on with the unticked confirmation, a lookup without a card and "1 of 8", turn off by keyboard, axe at desktop and 360 px) replaces the gate-off one

### Implementation

- [x] T029 [US3] Implement the services and `withOwner` actions `getRoomReadPreapproval`, `confirmRoomReadPreapproval`, `setRoomReadPreapproval({ on: false })`, `removeRoomReadPreapprovalEntry` in `lib/server/rooms/preapproval.ts` and `lib/server/actions/rooms.ts`, zod-validated, per contracts/room-preapproval.md (PR3)
- [x] T030 [US3] Add a **"Tool permissions in this room"** section (US3-5, FR-023) to `components/rooms/room-settings.tsx`: one row per member's tool, showing the member, tool, server, kind, the persona's own setting ("Needs approval", Off) and what it does in this room ("Runs without a card in independent rounds", "Card", "Needs review"), with a link to the persona's own tool settings; write, unknown and Off tools are listed as "Card" or "Off" and can't be switched. The room switch, confirmation and per-entry remove live in this section. Hidden while the gate is off (PR3)
- [x] T031 [US3] Show "N of 8 lookups ran without a card" and the round's list (persona, tool, server, exact arguments) in `components/rooms/room-view.tsx`, and the room mark in `components/chat/tool-call-card.tsx` (PR3)
- [x] T032 [US3] Log one event per automatic call with ids and counts only (room, round, persona, tool, count) through the redacting logger; a test asserts no arguments or results appear (FR-017), in `lib/server/repos/room-preapprovals.ts` and `tests/integration/rooms-preapproval.test.ts` (PR3)

**Checkpoint**: switch, list, count and off switch work end to end with the gate forced on in tests.

---

## Phase 6: User Story 4 — Planted text gets no further (P1)

**Goal**: an obedient model following planted text gets no write, no accepted memory, no setting change, and no more than the caps' worth out.

**Independent test**: an obedient mock model with text planted in a web result, a source and another member's reply.

### Tests first

- [x] T033 [US4] Integration tests with an obedient mock model in `tests/integration/rooms-preapproval-injection.test.ts` (PR3): planted text asking for a write → a card; for a memory → only proposed; for another tool or a setting → nothing; to put the room's words in a search → at most 8 calls of ≤ 200 characters each, only to the listed server, each shown; to repeat calls → stopped at the caps across members; a member repeating another's lookup gets no citation (SC-004)

### Implementation

- [x] T034 [US4] Fix whatever T033 finds; expected none beyond US1–US3. Record the result in `specs/022-room-read-preapproval/reviews/preapproval.md` (PR3)

---

## Phase 7: Polish and cross-cutting

- [x] T035 Add threat rows RP1–RP8 to `specs/009-security-hardening/threat-model.md` (FR-021): RP1 scope (tool, member, room, round kind or style, run, chat); RP2 kind (write or unknown); RP3 changed tool or server; RP4 caps under concurrency; RP5 running twice; RP6 after the round or after turned off; RP7 the gate; RP8 planted text. Accepted risk RP-A1: up to 1,600 characters a round to a listed server (FR-019) (PR2 for RP1–RP7, PR3 for RP8 and RP-A1)
- [x] T036 Removal checks for RP1–RP8: remove each control, see its named test fail, restore by SHA-256, log each in `specs/009-security-hardening/reviews/removal-checks.md` (PR2, PR3)
- [x] T037 Amend RM1 (`threat-model.md:197`: "any tool call it causes still needs a card") and roadmap C-11 to say what is no longer held by a card (FR-020), via `/speckit.roadmap.write` for C-11 (PR3)
- [x] T038 Run the full suites with the gate `false` and forced `true` in tests: `pnpm format:check`, `typecheck`, `lint`, `design:check`, `test:unit`, `test:integration`, `test:workflow`, `build`, `test:e2e`; every existing test passes unchanged (SC-006) (each PR) — 2026-12-04, CI on the gate PR's head `d5853ae` with the gate `true`: format, typecheck, lint, design check and build pass; unit 1,287 (gate-tie tests included), integration 1,251, workflow 24 and e2e 63 (45 skipped) pass
- [x] T039 PR4: after the owner's recorded review of PR2 and PR3 passes and they accept RP-A1 in writing (FR-019), set **Outcome: passed** in `reviews/preapproval.md` and `ROOM_READ_PREAPPROVAL_REVIEWED = true`; T003 then passes with `true`. Not before T026 is recorded (PR4) — a unit test now keeps the gate shut until RP-A1's row is signed (#105 review) — gate PR: Q14 review of PR2 and PR3 recorded (#104, #105, #107), RP-A1 signed, T026 recorded; Outcome passed 2026-12-03 and the gate set to `true`
- [x] T040 SC-007: the owner reruns the DC check room unchanged (quickstart, by hand; it has no facilitator, confirmed 2026-12-03); record counts only (cards, automatic calls, time to settle) in the release check (after PR4) — done 2026-12-03, [checklists/live-check.md](./checklists/live-check.md): 5 cards (Discuss 4, independent 1), 3 lookups without a card, every round settled by itself in 22 minutes (before 022: 11 approvals, 43 minutes, never settled); the first lookup after turning off and the caps weren't exercised (too few lookups), covered by the tests

---

## Dependencies

- Setup (T001–T003) → Foundational (T004–T014) → US1 (T015–T020) → US2 (T021–T026) → US3 (T027–T032) → US4 (T033–T034) → Polish.
- US2 needs US1's reservation (T018). US3's UI needs US1 and US2 server code. US4 tests the whole path.
- T026 (real Postgres) and the owner's review gate T039. T040 follows PR4.

## Parallel opportunities

- Setup: T002 and T003.
- Foundational tests T004, T005, T006 together; then T010, T011, T014 together.
- US1: T015 alongside T016–T017 setup.
- US2: T021 and T022.
- US3: T027 and T028.

## Implementation strategy

- **MVP**: PR1 + PR2 (US1 and US2), with the gate `false`. Nothing changes for the owner yet.
- PR3 adds what the owner sees and the injection proof; PR4 opens the gate only after review and the real-database race run.
- Stop and check with the owner at each PR: every slice touches approval behaviour (Q14).
