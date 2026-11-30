---
description: "Tasks for 021 mandatory uptake"
---

# Tasks: Mandatory uptake in rooms

**Input**: `specs/021-mandatory-uptake/`

**Prerequisites**: the owner's four answers, confirmed 2026-11-30 (T001).

**Tests**: required; written first and seen failing (constitution IX). All personas, rooms and replies are synthetic (FR-017).

## Phase 1: Setup

- [x] T001 Record the owner's answers in `specs/021-mandatory-uptake/spec.md` (Clarifications). Done 2026-11-30: all four as proposed, with its own switch.
- [ ] T002 Run the CI command set on `main`, record counts in the PR1 description, and run `/speckit-roadmap-brief` into `specs/021-mandatory-uptake/roadmap-reviews/`.

## Phase 2: Foundational (PR1)

- [ ] T003 [P] Unit tests in `tests/unit/room-uptake.test.ts`: the contract's keys, limits and every note; folding; ids stable and collision-safe; header-like text later in a reply ignored; hostile lengths stay quick (FR-003, FR-005).
- [ ] T004 [P] Unit tests in `tests/unit/room-uptake-state.test.ts`: sequence boundaries for owner messages and runs; due or not per turn kind; unconfirmed, uncorrected, corrected; failed and stopped replies confirm nothing (FR-011).
- [ ] T005 [P] Integration tests in `tests/integration/room-uptake-switch.test.ts`: existing rooms off after the migration; the setting is owner-only; a change applies from the next round (FR-001).
- [ ] T006 Add `rooms.uptake` ("not null, default false") to `lib/server/db/schema.ts`; generate and name the migration with the next free number; keep the journal tag in sync.
- [ ] T007 [P] Implement `lib/server/rooms/uptake.ts` (D1).
- [ ] T008 Add the switch to `lib/server/rooms/service.ts`, `lib/server/actions/rooms.ts` and `components/rooms/room-settings.tsx`; new rooms stay off until T030.

**Checkpoint**: PR1, no visible change.

## Phase 3: User Story 3 - Grounding stays true (P1, PR2)

**Independent Test**: V4, V5, V6.

- [ ] T009 [P] [US3] Integration tests in `tests/integration/room-uptake-grounding.test.ts`: quoted `[1]` and `[T1]` give no citation and no grounding, also across an approval; the refusal flag judges prose; unsupported moves (FR-007–FR-009, UP1).
- [ ] T010 [P] [US3] Integration tests in `tests/integration/room-uptake-storage.test.ts`: the stored text, its search index, exports and deletions contain no header; an unreadable header is kept only in metadata; an empty reply after a header still completes its slot (D3, FR-006, FR-007).
- [ ] T011 [P] [US3] Extend `tests/integration/rooms-outcomes.test.ts` and the artifact save tests: drafts and saved replies contain no header.
- [ ] T012 [US3] Check D3's two assumptions in `lib/server/chat/turn-core.ts` and record them in `research.md`; if either fails, stop and revise the plan.
- [ ] T013 [US3] Add `splitHeader` to `lib/server/chat/turn-core.ts` (D2, D4): applied before `buildCitations`, the refusal check and saving.

**Checkpoint**: PR2, before any model is asked for a header.

## Phase 4: User Story 1 - Uptake (P1, PR3)

**Independent Test**: V2, V3, V9.

- [ ] T014 [P] [US1] Extend `tests/unit/rooms-history-view.test.ts`: identical output with the switch off; ids, request and escaping with it on; nothing asked in round 1 or of an opening turn (FR-002–FR-004, UP3, UP6).
- [ ] T015 [P] [US1] Integration tests in `tests/integration/room-uptake.test.ts`: valid and each invalid header; approval resume; deleted author; addressed members; a run's later rounds (FR-005, FR-006, UP2).
- [ ] T016 [P] [US1] Extend `tests/integration/rooms-round-close.test.ts` and `room-run-steps.test.ts`: no header outcome holds, fails, ends or extends a round or run (SC-002, UP5).
- [ ] T017 [US1] Add ids, the request and the switch to `lib/server/rooms/history-view.ts`.
- [ ] T018 [US1] Pass `splitHeader` with validation from `lib/server/rooms/turn.ts`; add the metadata to `lib/chat/types.ts`.
- [ ] T019 [US1] Show labels, links, notes and the streaming header in `components/rooms/room-view.tsx` and `components/chat/message-item.tsx`.
- [ ] T020 [US1] e2e in `tests/e2e/rooms-uptake.spec.ts`: label, link, note, keyboard, axe, 360 px (FR-013, FR-014).

**Checkpoint**: PR3.

## Phase 5: User Story 2 - Corrections (P1, PR4)

**Independent Test**: V7.

- [ ] T021 [P] [US2] Integration tests in `tests/integration/room-uptake-corrections.test.ts`: shown to the author only; corrected; another member's ignored; never replied stays unconfirmed (FR-010, FR-011, UP4).
- [ ] T022 [US2] Show pending restatements in `lib/server/rooms/history-view.ts`.
- [ ] T023 [US2] Validate and store corrections in `lib/server/rooms/turn.ts`.
- [ ] T024 [US2] Show state and corrections in `components/rooms/room-view.tsx`.

**Checkpoint**: PR4.

## Phase 6: Release (PR5)

- [ ] T025 Integration test `tests/integration/room-uptake-injection.test.ts` with an obedient mock (FR-012, UP3).
- [ ] T026 Replay `tests/integration/room-uptake-replay.test.ts`: scripted outline room, on and off; SC-001; same number of model calls (FR-015).
- [ ] T027 Add UP1–UP6 to `specs/009-security-hardening/threat-model.md` with removal checks (FR-016).
- [ ] T028 [P] Help text, `README.md`, `CHANGELOG.md`.
- [ ] T029 Run every CI command; record counts in `specs/021-mandatory-uptake/checklists/release-check.md`.
- [ ] T030 Turn the switch on for new rooms in `lib/server/rooms/service.ts`; run the room tests both ways.
- [ ] T031 **Owner, live (V13)**; record in `release-check.md`.
- [ ] T032 `/speckit-roadmap-debrief`; close #25; propose the status.

## Dependencies

T001–T002 → Phase 2 → Phase 3 → Phase 4 → Phase 5 → Phase 6. Phase 3 before 4 is required (plan, Delivery).

**Parallel**: T003–T005; T009–T011; T014–T016. T017, T022 share `history-view.ts`; T018, T023 share `turn.ts`.

**MVP**: Phases 1–4.
