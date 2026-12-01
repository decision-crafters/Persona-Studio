---
description: "Tasks for 020 room conversation mechanics"
---

# Tasks: Room conversation mechanics

**Input**: Design documents from `specs/020-room-conversation-mechanics/` ([plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/turn-blocks.md](./contracts/turn-blocks.md), [quickstart.md](./quickstart.md))

**Prerequisites**: 021 (#25) merged (FR-001); the owner's answers to FR-003, FR-010 and FR-040, recorded in the spec on 2026-11-29 (T001).

**Tests**: required (constitution IX, AGENTS.md "Tests first"). Each test task is written first and seen failing before its implementation.

**Organization**: grouped by user story. PR slices follow [plan.md](./plan.md):

- **PR0:** 021 (#25; not in this task list)
- **PR1:** Phases 1–2
- **PR2:** Phase 3 (US1)
- **PR3:** Phase 4 (US2)
- **PR4:** Phase 5 (US3)
- **PR5:** Phase 6 (US4)
- **PR6:** Phase 7 (US5)
- **PR7:** Phase 8 (US6)
- **PR8:** Phase 9 (US7)
- **PR9:** Phase 10 (threat rows, replay, docs, live run)

No task installs a dependency. All personas, rooms and topics in tests are synthetic. Tasks follow the owner's decisions: FR-003 C (on for new rooms, existing rooms unchanged), FR-010 B (fixed-rule answer turns), FR-040 A (each member's own model).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1–US7 from spec.md

---

## Phase 1: Setup

- [x] T001 Record the owner's answers to FR-003, FR-010 and FR-040 in `specs/020-room-conversation-mechanics/spec.md` (Clarifications) and update the affected tasks. Done 2026-11-29: C, B, A; no amendment to 002 or 003 FR-005/FR-019 is needed.
- [ ] T002 Confirm 021 (#25) is merged and its turn ids, uptake header, correction and states are on `main`; run the full CI command set from `AGENTS.md` and record baseline counts in the PR1 description; run `/speckit-roadmap-brief` and save its report under `specs/020-room-conversation-mechanics/roadmap-reviews/`.

---

## Phase 2: Foundational (blocks every story)

### Tests first

- [ ] T003 [P] Unit tests in `tests/unit/room-blocks.test.ts`: each key in the contract parsed; more than 3 claims, over-long values, unknown keys, ids the speaker couldn't see, spans not in the turn, and a missing `---room---` line all yield notes and no blocks; escaped and planted text stays inert (FR-005, FR-006, RC1, RC2). Also every contract shape and V19, as a table written first (the 17 prototype cases among them), for `lib/chat/turn-blocks.ts`; for each, the prose and citations kept (RC9).
- [ ] T004 [P] Integration tests in `tests/integration/room-ledger-schema.test.ts`: state check constraints; one open obligation per member per round; events append-only; `grounded` refused without `citation_ids`; everything cascades with the room; a persona export contains none of it (FR-021 of 002); every table has a non-null `owner_id` and another owner reads nothing (C-03).
- [ ] T005 [P] Unit test in `tests/unit/room-ledger-boundary.test.ts`, modelled on `tests/unit/mock-model-boundary.test.ts`: only `lib/server/rooms/ledger.ts` writes the ledger tables (FR-026, RC3).
- [ ] T006 [P] Integration tests in `tests/integration/room-mechanics-off.test.ts`: with mechanics off, every round, turn, view and run behaves as before, and no ledger row is written; rooms that exist before the migration have mechanics off after it, and rooms created once the default is on (T032) have it on (FR-003, FR-004) A room made after 021 has mechanics off after the migration; mechanics can't be on without uptake (D10).

### Implementation

- [ ] T007 Add the columns and tables in data-model.md to `lib/server/db/schema.ts`; `pnpm db:generate`; name the file `drizzle/NNNN_room_conversation_mechanics.sql` with the next free number and keep the journal tag in sync.
- [ ] T008 [P] Implement `lib/server/rooms/blocks.ts` (pure) per the contract. Reading is `lib/chat/turn-blocks.ts` (pure, shared with the page). Merge it with 021's splitter in `lib/server/chat/turn-core.ts`, with the metadata in `lib/chat/types.ts` and `MessageMetadataJson`; run 021's removal checks again.
- [ ] T009 Implement `lib/server/rooms/ledger.ts` skeleton: idempotent per message id, called after a room turn's message is saved in `lib/server/rooms/turn.ts` when mechanics are on (depends on T007, T008). Every write is in a `READ_COMMITTED` transaction that first locks the round's row (D4).
- [ ] T010 Add the mechanics, facilitation and backchannel settings to `components/rooms/room-settings.tsx` and the room actions, with the rule that mechanics need uptake; the migration leaves existing rooms off, and the new-room default stays off until T032 (plan D10).

**Checkpoint**: PR1. No visible change with mechanics off. CI green.

---

## Phase 3: User Story 1 - Questions get answered before a round closes (Priority: P1)

**Goal**: obligations and added answer turns, without ever locking a room.

**Independent Test**: spec US1 (quickstart V2).

### Tests first

- [ ] T011 [P] [US1] Unit tests in `tests/unit/rooms-speakers.test.ts`: added slots run directly after their cause; planned and added slots form one sequence; the added-turn cap; independent round 1 unchanged (FR-002, FR-009–FR-011). Slot ids: inserting one moves nothing, ids aren't reused, two answers by one member are two slots (V20).
- [ ] T012 [P] [US1] Integration tests in `tests/integration/room-obligations.test.ts`: valid ask creates an obligation and answer slot; self, non-member and second-open asks refused with notes; per-pair limit carries; a supported answer, a decline, an empty answer and an unanswered one end as FR-012 says (V22); an answer turn is asked for an uptake in round 1 too; owner-named members win (FR-011, FR-012).
- [ ] T013 [P] [US1] Integration tests in `tests/integration/rooms-round-close.test.ts` (extend): with mechanics on, every #15 path (refused, failed, stopped, member left) lapses owed obligations and releases the room; a round with an open obligation stays running until its answer finishes (FR-013, SC-002, RC5); an added turn that never starts lapses as `not_started` after two minutes and the room unlocks on the next read and the next start; nothing that waits for the owner holds a round (F5). The clock doesn't run while an approval waits or in a run; a run paused for an approval or for typing drops nothing (V16, RC11).

### Implementation

- [ ] T014 [US1] Extend `lib/server/rooms/speakers.ts` (`slotReady`) and `lib/server/rooms/rounds.ts` for `added_slots`, slot ids and the new turn kinds (D2; FR-010 B): `slotMessages`, `lib/server/rooms/turn.ts`, the claims, `roomSlot` and turn kinds in `lib/chat/types.ts`, `lib/chat/use-room-turn.ts` and `components/rooms/room-view.tsx`. In `lib/server/rooms/runs/workflow.ts`, `workflow-steps.ts` and `steps.ts`, take slots by id until none is left, checking limits before each, and make `finishRunRound` follow the close rule (D3, D11; N1). Tests first in `tests/integration/room-run-steps.test.ts` and `tests/workflow/room-run.test.ts`: a run takes an added answer, also across an approval pause and a replay.
- [ ] T015 [US1] In `lib/server/rooms/ledger.ts`, create obligations from `ask` blocks and append answer slots in one transaction; end them as FR-012 says. In `lib/server/rooms/uptake.ts` `uptakeDue`, an answer turn is always due.
- [ ] T016 [US1] In `lib/server/rooms/rounds.ts`, require non-open obligations in `completeRoundIfDone`, and lapse owed obligations in every slot-ending path, including `endRefusedSlot` in `turn.ts` and `stopRound` (D3). Add `settleRound` for turns that never start, using the same conditional claim as a turn. Add `tests/races/room-ledger-races.ts` and its script: concurrent saves, and lapse against start (V21, RC12). **The owner runs it on a Neon branch, as 019's T053.**
- [ ] T017 [US1] In `lib/server/rooms/history-view.ts`, add the owed-turn instruction for answer slots and open obligations addressed to the speaker.
- [ ] T018 [US1] In `components/rooms/room-view.tsx`, render ask blocks as labels and obligation status on the asking turn.

**Checkpoint**: PR2. CI green, including every existing room test.

---

## Phase 4: User Story 2 - A visible ledger (Priority: P1)

**Goal**: claims move only on evidence; only settled claims reach conclusions; dissent verbatim.

**Independent Test**: spec US2 (quickstart V3, V4).

### Tests first

- [ ] T019 [P] [US2] Unit tests in `tests/unit/room-claim-rules.test.ts`: every FR-015 transition and every refused one; silence never advances; load-bearing needs use; author correction blocks settled (FR-015–FR-017, SC-003); an unconfirmed restatement (author failed, stopped or with no further reply) never settles; grounding is fixed and never inherited (FR-014). Unsupported uptakes and `clarify` move nothing; an empty reply moves nothing; a claim is grounded only by marks it names that its reply was saved with (RC10).
- [ ] T020 [P] [US2] Integration tests in `tests/integration/room-ledger.test.ts`: claims recorded with turn and author; events carry evidence; reload restores states.
- [ ] T021 [P] [US2] Integration tests in `tests/integration/rooms-outcomes.test.ts` (extend): conclusions cite only settled claims; disputed claims appear verbatim with authors; proposed listed as unaddressed; a disputed load-bearing claim forces HOLD (FR-036). Also: a lone member's conceded position still shows, marked conceded, with its reason. A settled claim from a turn with no citations appears under "Agreed, with no source" and in no conclusion, and a room where no member has sources produces no conclusions (FR-036, constitution III). A conclusion shows its claim's own citations, and they open (V18).
- [ ] T022 [P] [US2] Integration test in `tests/integration/rooms-grounding.test.ts` (extend): with mechanics on and a settled peer claim, the member still cites only its own sources (FR-018, RC7).

### Implementation

- [ ] T023 [US2] Implement `lib/server/rooms/claim-rules.ts` (pure) and wire it into `ledger.ts`.
- [ ] T024 [US2] Add the bounded settled-claims summary to `history-view.ts` (FR-020).
- [ ] T025 [US2] Change `lib/server/rooms/outcomes.ts` and `outcome-rules.ts` for settled-only conclusions, a dissent section and the HOLD rule, and the "Agreed, with no source" section.
- [ ] T026 [US2] Add `components/rooms/ledger-panel.tsx`: claims by state, evidence turns, open obligations and repairs; "Settled" wording; announced and keyboard-operable (FR-019).

**Checkpoint**: PR3.

---

## Phase 5: User Story 3 - Hear from everyone, with a devil's advocate (Priority: P1)

**Goal**: quiet members are asked for what only they hold, and someone pushes back each round (research R8, E11).

**Independent Test**: spec US3 (quickstart V14).

### Tests first

- [ ] T027 [P] [US3] Unit tests in `tests/unit/room-heard-from.test.ts`: members whose cited sources nobody else cited; members with no turn; nudge clears on citing one of those sources or a first turn; deleted personas excluded; no model call (FR-028).
- [ ] T028 [P] [US3] Unit tests in `tests/unit/room-phases.test.ts`: devil's advocate rotation from round 2, excluding the facilitator, no repeat before everyone has held it, two-member rooms (FR-031). Members that haven't cited their own sources in the sequence are never chosen; none eligible records "no challenge possible".
- [ ] T029 [P] [US3] Integration tests in `tests/integration/room-hear-everyone.test.ts`: the nudge reaches only that member's next view and shows in the room; the devil's advocate is named on the round and its view asks for a challenge; no challenge records "no challenge raised"; works with facilitation `function`, `persona` and `layered` (SC-010).

### Implementation

- [ ] T030 [US3] Implement `lib/server/rooms/heard-from.ts` (pure, from stored citations and turns), add the nudge to `history-view.ts`, and show "not yet heard from" in `components/rooms/room-view.tsx`.
- [ ] T031 [US3] Implement devil's-advocate rotation in `lib/server/rooms/phases.ts` (rotation only; phases come with US6), store it on `room_rounds.devils_advocate` at round start, and add its instruction to `history-view.ts`.
- [ ] T032 Switch the new-room default to on (FR-003, plan D10), now that every P1 story has landed.

**Checkpoint**: PR4. MVP complete.

---

## Phase 6: User Story 4 - Repair (Priority: P2)

**Independent Test**: spec US4 (quickstart V5).

- [ ] T033 [P] [US4] Integration tests in `tests/integration/room-repair.test.ts`: repair block opens a repair, claim in repair, repair slot then close slot; resolved restores state; two still-broken cycles leave it in repair and unaddressed; owner flag with owner closing; repair turns can't add new claims (FR-021–FR-023). A round completes with an owner repair left open, which stays `awaiting_owner`.
- [ ] T034 [P] [US4] Unit test in `tests/unit/room-claim-rules.test.ts` (extend): self-correction counted positive (FR-024).
- [ ] T035 [US4] Implement repairs in `ledger.ts`, the repair and close slots, and their owed-turn instructions.
- [ ] T036 [US4] Add the owner's "flag this span" control to `room-view.tsx`, keyboard-operable.

**Checkpoint**: PR5.

---

## Phase 7: User Story 5 - Facilitation modes (Priority: P2)

**Independent Test**: spec US5 (quickstart V6).

- [ ] T037 [P] [US5] Unit tests in `tests/unit/room-state-note.test.ts`: exact fields and order; not-yet-heard-from from citations; no model call (FR-026–FR-028).
- [ ] T038 [P] [US5] Integration tests in `tests/integration/room-facilitation.test.ts`: defaults per FR-025; user-built chair works; chair synthesis enters as proposed claims; chair settle request refused; owner override logged and shown; no double chairing (FR-029, FR-030, FR-032, RC3, RC4). Also: every synthesis line cites a claim, and the state note lists members whose claims it omits.
- [ ] T039 [US5] Implement `lib/server/rooms/state-note.ts` and render it in `components/rooms/state-note.tsx` and as `<room_state>` in `history-view.ts`.
- [ ] T040 [US5] Implement facilitation mode handling and overrides (`room_overrides`) in `ledger.ts` and the room actions (D8).

**Checkpoint**: PR6.

---

## Phase 8: User Story 6 - Phases and adaptive stop (Priority: P2)

**Independent Test**: spec US6 (quickstart V7, V8).

- [ ] T041 [P] [US6] Unit tests in `tests/unit/room-run-plan.test.ts` (extend): phases by position; `settled` after two unchanged rounds with nothing open; limits still first-class; `settled` never extends (FR-033, FR-037, FR-038, RC6). A run with no settled, grounded claim never ends as settled; a repair awaiting the owner doesn't block it; added turns stop at the token and time limits.
- [ ] T042 [P] [US6] Integration tests in `tests/integration/room-phases.test.ts`: building-round challenge parked; convergence position change without `concede_because` not a concession, with it a concession; devil's advocate challenge or "no challenge raised" (FR-034, FR-035, SC-004).
- [ ] T043 [US6] Implement `lib/server/rooms/phases.ts`, the phase on each round, and the owner's "convergence round" option in the room (D6).
- [ ] T044 [US6] Add `settled` to `lib/server/rooms/runs/plan.ts` and the run workflow; draft as on goal met (D7).

**Checkpoint**: PR7.

---

## Phase 9: User Story 7 - Backchannel (Priority: P3)

- [ ] T045 [P] [US7] Integration tests in `tests/integration/room-backchannel.test.ts`: one reaction per claim per other member; `lost` opens a repair; `doubt`/`disagree` adds that member's turn directly after the current one; each reaction comes from that member's own model with its own view; calls run in parallel and a late one is dropped and noted; budget skip shown; off by default (FR-039, FR-041, RC8). Also: no member's reaction call sees other members' reactions to the same claim, and members' views show tallies as counts only. A member that hasn't cited its own sources owes nothing for a doubt or disagreement.
- [ ] T046 [US7] Implement `lib/server/rooms/backchannel.ts` using each member's own chat model (FR-040, plan D9), charged to the reply allowance and the run budget; off by default.
- [ ] T047 [US7] Show the health figure with the honest-limits note (FR-042, FR-046).

**Checkpoint**: PR8.

---

## Phase 10: Polish and release

- [ ] T048 Add RC1–RC12 to `specs/009-security-hardening/threat-model.md` and removal checks to `specs/009-security-hardening/reviews/removal-checks.md` (FR-044, SC-007).
- [ ] T049 Add the synthetic replay `tests/integration/room-mechanics-replay.test.ts`: a four-member outline-drafting room with scripted mock replies, mechanics on and off; assert 0 duplicate outlines, settled-only conclusions and the 1.5× token ceiling (SC-001, SC-005). Also report each member's share of turns, claims and settled claims (SC-009).
- [ ] T050 [P] Playwright with axe: ledger panel, state notes, settings, flag control, keyboard and 360 px (FR-043).
- [ ] T051 [P] Help text and docs with the honest-limits note (FR-046); update `README.md` and `CHANGELOG.md`.
- [ ] T052 Run every CI command in `AGENTS.md` plus `pnpm threat-model:status`; record counts in `specs/020-room-conversation-mechanics/checklists/release-check.md`.
- [ ] T053 **Owner, live (V13)**: one run of the synthetic scenario with real models; record it as directional only in `release-check.md` (SC-008).
- [ ] T054 Run `/speckit-roadmap-debrief` and propose the roadmap status through `/speckit-roadmap-write`.

---

## Dependencies & Execution Order

```text
021 ─▶ T001–T002 ─▶ Phase 2 (PR1) ─┬─▶ US1 (PR2) ─┬─▶ US3 (PR4) ─┬─▶ US4 (PR5) ─┐
                                   └─▶ US2 (PR3) ─┘              └─▶ US5 (PR6) ─▶ US6 (PR7) ─▶ Phase 10 (PR9)
                                                                                  US4 ─▶ US7 (PR8)
```

- **US3** needs US1 (sequential rounds after round 1). It reads citations, not the ledger, so it can also land beside US2; PR4 comes after PR3 so the new-room default (T032) switches on with all P1 stories in place.
- **US4** needs US1 (added slots) and US2 (claims).
- **US5** needs US2 (the note reads the ledger) and US1 (obligations in the note) and US3 (its fields in the note).
- **US5** shows US3's nudges and devil's advocate in the state note.
- **US6** uses US3's rotation for convergence rounds.
- **US7** needs US4 (lost opens a repair). Dropping it removes Phase 9 only.

## Parallel Opportunities

- **Phase 2**: T003–T006 together; T008 beside T007.
- **US1 / US2**: their test tasks together; US2's T023–T026 can proceed beside US1 except `history-view.ts` (T017, T024).
- **US3**: T027–T029 together; T030 beside T031 except `history-view.ts`.
- **US5**: T037 and T038 together.

## Implementation Strategy

1. **MVP**: 021, then Phases 1–5 (PR1–PR4): questions get answered, outcomes use only settled claims, quiet members are asked for what only they hold, and someone pushes back each round.
2. **Guardrails**: PR5–PR7 add repair, facilitation modes and the adaptive stop.
3. **Optional**: PR8, backchannel, off by default.
4. Each PR is small, has green CI and is merged by the owner. Stop at each checkpoint.
