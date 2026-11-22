---
description: "Tasks for 014 persona generator"
---

# Tasks: Persona Generator

**Input**: Design documents from `/specs/014-persona-generator/`

**Prerequisites**:

- `spec.md`, `plan.md`, `research.md` (R1–R8), `data-model.md`;
- `contracts/persona-proposal-types.ts`, `contracts/server-actions.md`, `contracts/http-routes.md`, `contracts/propose-tool.md`;
- `quickstart.md` (A1–A9, L1–L3).
- 003 is implemented on `main` before implementation PRs start. 002 is verified.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks).
- **[Story]**: `[US1]`–`[US5]` from `spec.md`. Setup, Foundational, and Polish tasks carry no story label.

---

## Phase 1: Setup (PR1)

**Purpose**: Types, validity helper, and docs the later phases need

- [ ] T001 Copy `specs/014-persona-generator/contracts/persona-proposal-types.ts` to `lib/workshop/types.ts` (PR1)
- [ ] T002 [P] Write `tests/unit/persona-draft-valid.test.ts` covering `isPersonaDraftValid` / a wrapper around `parsePersonaFile`: a clean "Piper" draft is valid; unknown keys, `warmth: 150`, Markdown fences or trailing text, a new `instructions` or `systemPrompt` field, an empty name, and oversize fields are invalid (unsupported list non-empty or parse not ok) (PR1)
- [ ] T003 [P] Implement `lib/server/workshop/validate.ts` to pass T002 without loosening `lib/persona-format.ts` (PR1)
- [ ] T004 [P] Document `PERSONA_PROPOSALS_REVIEWED` (default off) and any workshop rate-limit notes in `.env.example` and `docs/deploy.md`, with no new required secret (PR1)

---

## Phase 2: Foundational (PR1) ⚠️ Blocks every user story

**Purpose**: Schema, seed, rate limits, and owner-scoped repos

### Tests first

- [ ] T005 [P] Write `tests/integration/workshop-schema.test.ts` (PGlite) verifying every constraint in `specs/014-persona-generator/data-model.md`: origin `generator`, proposal statuses, one `proposed` row per `run_id`, `workshop_role` unique per owner, vote unique per run/persona/draft (PR1)
- [ ] T006 [P] Write `tests/integration/workshop-seed.test.ts` verifying `ensureWorkshopSeeds` creates the four synthetic roles once, does not overwrite an existing owner persona when a slug is taken, re-seeds only a missing role, and `resetWorkshopSeeds` restores shipped souls only for rows that still have a workshop role (PR1)
- [ ] T007 [P] Write `tests/integration/workshop-scoping.test.ts` verifying every method in `lib/server/repos/workshop.ts` (or equivalent) takes `ownerId` first (PG7) (PR1)

### Implementation

- [ ] T008 Add `generator` to `persona_version_origin`, the new enums and tables from `data-model.md`, `workshop_role` on `personas`, and `'persona_proposal'` plus `'workshop_start'` on `rate_limit_counters_action` in `lib/server/db/schema.ts` (PR1)
- [ ] T009 Generate `drizzle/00xx_persona_generator.sql` at implementation time (after the then-highest migration on `main`) and verify T005 passes (PR1)
- [ ] T010 [P] Add `'persona_proposal'` and `'workshop_start'` to `RateAction` in `lib/server/rate-limit.ts` (PR1)
- [ ] T011 [P] Add persona-proposal Blob path helpers to `lib/server/blob.ts` (PR1)
- [ ] T012 [P] Add `PERSONA_PROPOSALS_REVIEWED = false`, `PROPOSE_PERSONA_TOOL`, and `RECORD_WORKSHOP_VOTE_TOOL` in `lib/server/mcp/policy.ts`, with `propose_persona` offered only while the gate is on (PR1)
- [ ] T013 Implement `lib/server/workshop/seed.ts` with synthetic shipped souls (Workshop Builder, Workshop Spark, Workshop Ground, Workshop Continuity; no "Quill") and a "Persona workshop" template, passing T006 (PR1)
- [ ] T014 Implement owner-scoped proposal, vote, and seed repos, passing T007, including delete drains of `draft_blob_path` into `pending_file_deletions` (PG8, 009 D3) (PR1)

**Checkpoint**: Schema, validity, and seed can be tested without a run or a card.

---

## Phase 3: User Story 1 — Start a workshop from a prompt (P1, PR2) 🎯 MVP start

**Goal**: The owner starts a workshop from a prompt; a 003 run begins; nothing is saved.

### Tests first

- [ ] T015 [P] [US1] Write `tests/integration/workshop-start.test.ts` covering `startPersonaWorkshop`: Rooms off is refused; first start seeds and opens a run with the prompt as goal and opening message; a second start does not mix the previous draft's messages; `maxRounds` 1–20 (default 6); rate limit `workshop_start` (PR2)
- [ ] T016 [P] [US1] Write e2e coverage in `tests/e2e/persona-generator.spec.ts` for quickstart A1 (start, first round, no non-seed persona yet) and A2 (Rooms off hides start) (PR2)

### Implementation

- [ ] T017 [US1] Implement `ensureWorkshopSeeds`, `resetWorkshopSeeds`, and `startPersonaWorkshop` in `lib/server/workshop/service.ts` and `lib/server/actions/workshop.ts` matching `contracts/server-actions.md`, passing T015 (PR2)
- [ ] T018 [P] [US1] Add a "Draft with workshop" entry on the personas library (`components/workshop/start-workshop.tsx`) that takes the prompt and calls `startPersonaWorkshop`, hidden when Rooms is off (PR2)
- [ ] T019 [US1] After start, navigate to the new room with the run visible, reusing the 003 room-run UI; do not show a persona-create confirmation (PR2)

**Checkpoint**: Quickstart A1 and A2 pass. No proposal tool is required yet.

---

## Phase 4: User Stories 2 and 3 — Approval card, validity, and knowledge overflow (P1/P2, PR3) **`[Q14 review]`**

**Goal**: The builder proposes a draft; the owner approves a valid one (fields plus optional knowledge files) or declines. The gate defaults off.

### Tests first

- [ ] T020 [P] [US2] Write `tests/unit/persona-proposals-gate.test.ts` **`[Q14 review]`** asserting `PERSONA_PROPOSALS_REVIEWED` is `false` on this PR and that a later review record will be the only thing allowed to turn it on (same pattern as other `*_REVIEWED` tests) (PR3)
- [ ] T021 [P] [US2] Write `tests/integration/persona-proposals.test.ts` **`[Q14 review]`** covering: gate off refuses the tool and `decidePersonaProposal`; a valid "Piper" propose writes a `proposed` row and creates no persona; approve creates one persona with `origin: 'generator'`; decline creates none; invalid drafts (T002 cases) cannot be approved; owner edits on the card are re-validated before save; a second propose in the same run updates the open row; double approve and approve-after-decline create no second persona (PR3)
- [ ] T022 [P] [US3] Extend T021 (or `tests/integration/persona-proposal-knowledge.test.ts`) so a valid draft with one Markdown overflow file attaches that file as knowledge on approve and attaches nothing on decline; an `instructions` field stays invalid (PR3)
- [ ] T023 [P] [US2] Write `tests/integration/workshop-votes.test.ts` covering `record_workshop_vote` (speaker only, replace, request-changes needs a reason) and `propose_persona` refused in a workshop run until every current member has accepted, unless the run has ended on a limit (PR3)

### Implementation

- [ ] T024 [US2] Implement `record_workshop_vote` and `propose_persona` in `lib/server/workshop/propose-tool.ts` matching `contracts/propose-tool.md`, registered in the turn only for the allowed personas, passing T021 (gate off) and T023 (PR3)
- [ ] T025 [US2] Implement `decidePersonaProposal` and `getPersonaProposal` / `listPersonaProposals` in the workshop service and actions **`[Q14 review]`**, passing T021 (PR3)
- [ ] T026 [US3] On approve, attach `knowledgeFiles` through the existing knowledge ingest path (markdown/text only, existing size and count limits), passing T022 (PR3)
- [ ] T027 [P] [US2] Build the approval card (`components/workshop/persona-proposal-card.tsx`) showing every structured field, unsupported items, disagreements, and knowledge files (as reference, not instructions), with edit, approve (disabled when invalid), and decline (PR3)
- [ ] T028 [P] [US2] Add e2e coverage for A3 (gate off) and, skipped or gated while the literal is false, A4 invalid drafts (PR3)

**Checkpoint**: Q14 slice is reviewable. Gate stays off after merge. A follow-up PR, after the owner's recorded review, turns the gate on and points T020 at the review record.

---

## Phase 5: User Story 4 — Standalone builder (P2, PR4)

**Goal**: The same builder and card work in a one-to-one chat, including when Rooms is off.

### Tests first

- [ ] T029 [P] [US4] Write `tests/integration/workshop-standalone.test.ts` covering: a one-to-one chat with the builder can propose without votes; approve creates a persona; Rooms off does not block this path; helpers are not offered `propose_persona` (PR4)

### Implementation

- [ ] T030 [US4] Offer `propose_persona` in one-to-one turns with the seed builder, seed the builder on first open if missing, and reuse the PR3 card and decide action, passing T029 (PR4)
- [ ] T031 [P] [US4] Add a library entry to chat with Workshop Builder without starting a room, visible when Rooms is off (PR4)
- [ ] T032 [P] [US4] Add e2e coverage for quickstart A7 (standalone create; Rooms off) to `tests/e2e/persona-generator.spec.ts`, gated on the review literal as in other proposal e2e (PR4)

**Checkpoint**: Quickstart A7 is wired. No new write path beyond PR3.

---

## Phase 6: User Story 5 — Recovery when contested, invalid, or at the limit (P3, PR5)

**Goal**: Hitting the limit, a request-changes vote, or an invalid draft does not trap the owner.

### Tests first

- [ ] T033 [P] [US5] Write `tests/integration/workshop-recovery.test.ts` covering: a run that ends on its round limit may propose with disagreements listed; a valid draft in that state can be approved; an invalid draft becomes approvable after the owner edits it clean; decline then a new `startPersonaWorkshop` with the same prompt starts a fresh run and does not apply the declined proposal (PR5)

### Implementation

- [ ] T034 [US5] Surface disagreements and unsupported items on the card and allow a new workshop start from the same prompt after a decline or stop, passing T033 (PR5)
- [ ] T035 [P] [US5] Add e2e or integration coverage for quickstart A8 (PR5)

**Checkpoint**: Quickstart A8 passes.

---

## Phase 7: Polish, Security Hardening & Validation (PR5)

- [ ] T036 Add threat rows `PG1`–`PG8` from `plan.md` to `specs/009-security-hardening/threat-model.md` and log removal checks in `specs/009-security-hardening/reviews/removal-checks.md` (PR5)
- [ ] T037 [P] Write `tests/integration/workshop-injection.test.ts` (planted prompt or helper text cannot skip the card, flip the gate, create a persona, or vote as another member — PG1, PG5, SC-006, quickstart A9) (PR5)
- [ ] T038 [P] Verify `tests/integration/route-sweep.test.ts` covers any new workshop pages, actions, and optional draft route (PR5)
- [ ] T039 [P] Run accessibility checks on the start form and the approval card (SC-007) (PR5)
- [ ] T040 Document the workshop and standalone paths in the README (synthetic names only, C-13) and confirm `docs/persona-format.md` is still the validity contract, with no new instructions field (PR5)
- [ ] T041 Run full CI (`typecheck`, `lint`, `test:unit`, `test:integration`, `test:e2e`, `format:check`) and confirm `quickstart.md` A1–A4, A9 and the automated parts of A5–A8 pass (PR5)
- [ ] T042 Confirm C-13 (no private brand records, deploy URLs, keys, or registry content in seeds, tests, docs, or screenshots). Live checks L1–L3 wait for the owner after the Q14 follow-up turns the gate on (PR5)

---

## Dependencies & Execution Order

- **Phase 1** starts immediately after 003 is on `main`. **Phase 2** depends on Phase 1 and **blocks Phases 3–7**.
- **US1 (Phase 3 / PR2)** depends on Phase 2.
- **US2 + US3 (Phase 4 / PR3)** depend on US1 and Phase 2. This is the **Q14** slice.
- **US4 (Phase 5 / PR4)** depends on PR3's card and decide action; it does not add a new write path.
- **US5 (Phase 6)** depends on PR3 votes and decide.
- **Phase 7** ships with PR5, after US5.

### Parallel opportunities

- T002/T003/T004; T005/T006/T007; T010/T011/T012; T016/T018; T020/T021/T022/T023; T027/T028; T031/T032; T037/T038/T039.

### MVP scope

Phases 1–4 (PR1–PR3): start a workshop from a prompt and create a persona only after the owner approves a valid draft (including overflow knowledge). Standalone (PR4), recovery polish (US5), and live checks follow. The reviewed gate stays off until the owner's Q14 review of PR3 is recorded in a follow-up PR.

### Task count

42 tasks in PR1–PR5. Q14 applies to PR3 only (T020–T028).
