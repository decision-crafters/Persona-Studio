---
description: "Tasks for 021 mandatory uptake"
---

# Tasks: Mandatory uptake in rooms

**Input**: `specs/021-mandatory-uptake/`

**Prerequisites**: the owner's four answers, confirmed 2026-11-30 (T001).

**Tests**: required; written first and seen failing (constitution IX). All personas, rooms and replies are synthetic (FR-017).

## Phase 1: Setup

- [x] T001 Record the owner's answers in `specs/021-mandatory-uptake/spec.md` (Clarifications). Done 2026-11-30: all four as proposed, with its own switch. A1 and the Discuss suggestion (option B) confirmed 2026-11-30.
- [x] T002 Run the CI command set on `main`, record counts in the PR1 description, and run `/speckit-roadmap-brief` into `specs/021-mandatory-uptake/roadmap-reviews/`. Then check D3 with a throwaway test, not committed: a header removed in `persist` is absent from the saved row, and what the page shows between the end of streaming and a reload. Record both in `research.md`; if either differs from D3, stop and revise the plan.

## Phase 2: Foundational (PR1)

- [x] T003 [P] Unit tests in `tests/unit/room-uptake.test.ts`: the contract's keys, limits and every note; folding; ids stable, 16 characters; the exact-shape rule, as a table written first: every V17 case, short and missing ids, CRLF, inner quotation marks, prose straight after a header, repeats, exact-shape lines mid-part; for each, the characters and citations kept; hostile lengths stay quick (FR-003, FR-005); text in several parts never joined; a header in a part after a tool call read; `stripMarkers` removes every form `normalizeMarkers` and `extractMarkers` accept, from a shared table of cases, and leaves none behind when marks are nested or split (`[[1]1]`) (D7).
- [x] T004 [P] Unit tests in `tests/unit/room-uptake-state.test.ts`: sequence boundaries for owner messages and runs, and none for a message added during a run; due or not for every round kind, style and turn kind, including in-turn round 1; unconfirmed, uncorrected, corrected; decided by the first completed reply it was shown in and never again; not shown, failed, stopped and unreadable corrections stay unconfirmed (FR-010, FR-011).
- [x] T005 [P] Integration tests in `tests/integration/room-uptake-switch.test.ts`: existing rooms and rounds off after the migration; the setting is owner-only; each round, owner's or run's, keeps its starting setting when the room's changes (FR-001, FR-002, D8). Turns don't read it until PR2, so "across an approval" (V15) is tested in T009.
- [x] T006 Add `rooms.uptake` and `room_rounds.uptake` ("not null, default false") to `lib/server/db/schema.ts`; generate and name the migration with the next free number; keep the journal tag in sync. Copy the setting in `lib/server/rooms/rounds.ts` `startRound` (D8).
- [x] T007 [P] Implement `lib/chat/uptake-header.ts` and `lib/server/rooms/uptake.ts` (D1) and `stripMarkers` in `lib/chat/markers.ts` (D7).
- [x] T008 Add `setRoomUptake` to `lib/server/rooms/service.ts` and `lib/server/actions/rooms.ts`. `ROOM_UPTAKE_READY` (false) in `lib/server/rooms/uptake.ts` refuses it, and T024 turns it on, so nobody can use half of this. New rooms stay off until T030.

**Checkpoint**: PR1, no visible change.

## Phase 3: User Story 3 - Grounding stays true (P1, PR2)

**Independent Test**: V4, V5, V14, V17, V18.

- [x] T009 [P] [US3] Integration tests in `tests/integration/room-uptake-grounding.test.ts`: every V4 shape, V14, V17 and V18; peer marks absent from the view of a round with uptake on and unchanged with it off; none of the reply's own citations lost, also across an approval; V15 across an approval; the refusal flag judges prose (FR-003, FR-005, FR-007, FR-008, UP1).
- [x] T010 [P] [US3] Integration tests in `tests/integration/room-uptake-grounding.test.ts`: the stored text contains no header (messages have no search index and aren't exported with a persona); an unreadable header is kept only in metadata; an empty reply after a header still completes its slot (D3, FR-006, FR-007); a stopped and a failed reply, with a whole and a cut-off header, save no header and record nothing; every metadata field survives an approval; a header after an approval is read, a repeat is removed, and a waiting reply has no notes (D4).
- [x] T011 [P] [US3] Extend `tests/integration/rooms-outcomes.test.ts`: drafts contain no header. (A room reply can't be saved as an artifact: that needs a one-persona conversation.)
- [x] T012 [US3] Add the contract's metadata fields to `metadataSchema` and its type in `lib/chat/types.ts`, which drops unknown fields, and to `MessageMetadataJson` in `lib/server/db/schema.ts`, and copy them on resume in `lib/server/chat/turn-core.ts` (D4).
- [x] T013 [US3] Add `splitHeader` to `lib/server/chat/turn-core.ts` (D2, D4): applied before `buildCitations`, the refusal check and saving, including stopped and failed replies in `persist`, reading text parts separately (D2) and resumed replies as D4 says. Remove peers' marks in `lib/server/rooms/history-view.ts` (D7). Pass it from `lib/server/rooms/turn.ts` for rounds with uptake on; validation against the room comes in T018.

**Checkpoint**: PR2, before any model is asked for a header.

## Phase 4: User Story 1 - Uptake (P1, PR3)

**Independent Test**: V2, V3, V6, V9.

- [x] T014 [P] [US1] Extend `tests/unit/rooms-history-view.test.ts`: identical output with the switch off; ids, request and escaping with it on; nothing asked in an independent round or of an opening turn; asked in an in-turn round 1 from the first speaker who sees another's reply (FR-002–FR-004, UP3, UP6).
- [x] T015 [P] [US1] Integration tests in `tests/integration/room-uptake.test.ts`: valid and each invalid header; approval resume; deleted author; addressed members; a run's later rounds; unsupported moves (V6) (FR-005, FR-006, FR-009, UP2). Also a unit test, `tests/unit/room-discuss-suggestion.test.ts`, for every V16 case (FR-018, D9).
- [x] T016 [P] [US1] Extend `tests/integration/rooms-round-close.test.ts` and `room-run-steps.test.ts`: no header outcome holds, fails, ends or extends a round or run (SC-002, UP5).
- [x] T017 [US1] Add ids, the request and the switch to `lib/server/rooms/history-view.ts`.
- [x] T018 [US1] Validate uptakes against the room in `lib/server/rooms/turn.ts` (FR-005).
- [x] T019 [US1] Show labels, links, notes and the streaming header in `components/rooms/room-view.tsx` and `components/chat/message-item.tsx`. Add the Discuss suggestion (FR-018, D9) beside the existing button.
- [x] T020 [US1] **After T024** (uptake can't be turned on before it): e2e in `tests/e2e/rooms-uptake.spec.ts`: label, link, note, keyboard, axe, 360 px; the Discuss suggestion announced once, focus unmoved, gone after Discuss (FR-013, FR-014, FR-018). Written in PR4b and skipped while `ROOM_UPTAKE_READY` is false; passed once with it flipped (2026-11-30). **Done in PR4c**, with the notes and the default off checked too.

**Checkpoint**: PR3.

## Phase 5: User Story 2 - Corrections (P1, PR4)

**Independent Test**: V7.

- [x] T021 [P] [US2] Integration tests in `tests/integration/room-uptake-corrections.test.ts`: every V7 case; shown to the author only, oldest first, at most three, the rest next turn; shown ids recorded; another member's ignored (FR-010, FR-011, UP4).
- [x] T022 [US2] Show pending restatements in `lib/server/rooms/history-view.ts`, at most three, returning which were shown.
- [x] T023 [US2] Validate and store corrections in `lib/server/rooms/turn.ts`, with `restatementsShown` and `correctionsUnread`.
- [x] T024 [US2] Show state and corrections in `components/rooms/room-view.tsx`. Add the switch and its help to `components/rooms/room-settings.tsx` and set `ROOM_UPTAKE_READY` (FR-014). **Before this: the owner's recorded review of #54** (owner decision 2026-11-30; it was merged without one). Also the #18 banner (FR-019), tests first; **it needs the owner's recorded review in PR4b.** Built in PR4b except `ROOM_UPTAKE_READY`, still false: that one line is PR4c, after the review of #54 and of PR4b. **Done in PR4c.** The owner's recorded reviews: #54 and #58, both 2026-11-30.

**Checkpoint**: PR4.

## Phase 6: Release (PR5)

- [x] T025 Integration test `tests/integration/room-uptake-injection.test.ts` with an obedient mock (FR-012, UP3).
- [x] T026 Replay `tests/integration/room-uptake-replay.test.ts`: scripted outline room, on and off; SC-001; same number of model calls (FR-015).
- [x] T027 Add UP1–UP6 to `specs/009-security-hardening/threat-model.md` with removal checks (FR-016). UP1 needs two: D7 removed alone, and D2 removed alone, each failing a named test.
- [x] T028 [P] Help text, `README.md`, `CHANGELOG.md`.
- [x] T029 Run every CI command; record counts in `specs/021-mandatory-uptake/checklists/release-check.md`.
- [x] T030 Turn the switch on for new rooms in `lib/server/rooms/service.ts`; run the room tests both ways. **After the owner has tried uptake with real models** (it changes every new room). **Done 2026-12-01**, by the owner's decision after the second trial. Room tests run both ways with `ROOM_TEST_UPTAKE=on`.
- [x] T031 **Owner, live (V13)**; record in `release-check.md`. First trial recorded 2026-12-01 (run by an agent for the owner). A second, with sources, comes before T030.
- [x] T032 `/speckit-roadmap-debrief`; ~~close #25~~; propose the status. **Done 2026-12-01**: `implemented`, not verified. #25 stays open, by the owner's decision, until a live comparison of on and off and a staged correction.

## Dependencies

T001–T002 → Phase 2 → Phase 3 → Phase 4 → Phase 5 → Phase 6. Phase 3 before 4 is required (plan, Delivery).

**Parallel**: T003–T005; T009–T011; T014–T016. T013, T017, T022 share `history-view.ts`; T013, T018, T023 share `turn.ts`.

**MVP**: Phases 1–4.
