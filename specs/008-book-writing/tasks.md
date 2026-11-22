---
description: "Tasks for 008 book writing"
---

# Tasks: Book Writing

**Input**: design documents from `specs/008-book-writing/`:

- `spec.md`, `plan.md`, `research.md` (R1–R11), `data-model.md`;
- `contracts/book-types.ts`, `contracts/server-actions.md`, `contracts/http-routes.md`, `contracts/draft-workflow.md`;
- `reviews/chapter-draft-proposals.md`, `reviews/bible-change-proposals.md`, `reviews/scene-drafts.md`;
- `quickstart.md` (automated checks + A1–A10 + L1–L4).

**Planning defaults (PQ1–PQ11)** are recorded in `plan.md`. They are recommended defaults, not silent owner decisions; implement them as written unless a later review changes them.

**Migration numbering note**: The highest migration on `main` as of `#186` (`951001f`) is `drizzle/0020_artifacts.sql`. 011 PR5–PR6 and 013 may claim later numbers. Assign 008's migration (`drizzle/00xx_books.sql`) at implementation time from then-current `main`.

**Tests**: required (Constitution IX). Write every test task first and verify it fails before implementing the code that makes it pass. Threat rows `BW1`–`BW10` close only after their removal checks are logged in `specs/009-security-hardening/reviews/removal-checks.md`.

**Q14 review gates**: Tasks and PR slices touching **approvals, memory, or tool execution** require **Tosin's recorded GitHub review (Q14)** and are marked `**[Q14 review]**` below. Each such slice ships with its `*_REVIEWED` literal **false** and a `reviews/` checklist whose Outcome is not `passed`. A follow-up PR after the owner's comment review links the comment, sets Outcome to `passed`, and flips the literal (011 #185 after #182).

**PR slices**, each with CI green:

| PR  | Contents                                                                                                                                                                                     | Review                                         |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| PR1 | Setup, schema & migration (`00xx_books.sql`), origin-ref helper, repo, rate-limit action, Blob path helpers, persona-delete RESTRICT, 011 hook verification                                  | normal                                         |
| PR2 | US1 workspace: create book, link material, write and reorder the outline, `/books` and `/books/[bookId]` UI, sidebar                                                                         | normal                                         |
| PR3 | US1 drafting: `book_draft` workflow, section assembly, `propose_chapter_draft` / `propose_chapter_revision`, `decideBookProposal`, citations and gaps, stop/keep-partial, stale base version | **`[Q14 review]`** (approval & tool execution) |
| PR4 | US2 history, restore, owner edit, Markdown export, typed-title delete                                                                                                                        | normal                                         |
| PR5 | US3 story bible, continuity flags, persona import snapshot, `propose_bible_change`                                                                                                           | **`[Q14 review]`** (approval)                  |
| PR6 | US4 character-persona dialogue via a book-bound 003 room run, one assembled proposal                                                                                                         | **`[Q14 review]`** (approval & tool execution) |
| PR7 | Threat rows `BW1`–`BW10` + removal checks, `quickstart.md` A1–A10 / L1–L4 validation, docs                                                                                                   | normal                                         |

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks).
- **[Story]**: `[US1]`–`[US4]` from `spec.md`. Setup, Foundational, and Polish tasks carry no story label.

---

## Phase 1: Setup (PR1)

**Purpose**: Shared types, pure helpers, and environment documentation with zero new npm dependencies.

- [ ] T001 Copy `specs/008-book-writing/contracts/book-types.ts` to `lib/books/types.ts` and verify imports against `lib/artifacts/types.ts` and `lib/types.ts` (PR1)
- [ ] T002 [P] Write `tests/unit/book-origin-ref.test.ts` covering `chapterRef(chapterId)` format `chapter:{uuid}`, rejection of empty or whitespace ids, and parsing back to the chapter id (PR1)
- [ ] T003 [P] Implement `chapterRef()` and `parseChapterRef()` in `lib/books/origin-ref.ts` to pass `tests/unit/book-origin-ref.test.ts` (PR1)
- [ ] T004 [P] Add optional `BOOK_MAX_PER_OWNER` (default 20), `BOOK_MAX_CHAPTERS` (default 50), and `BOOK_MAX_MATERIALS` (default 40) documentation rows to `.env.example` and `docs/deploy.md` (no new required secret) (PR1)

---

## Phase 2: Foundational (PR1) ⚠️ Blocks every user story

**Purpose**: Schema, owner-scoped repository, rate limits, Blob helpers, and deletion hooks. No product UI and no proposal tools yet.

- [ ] T005 [P] Write `tests/integration/books-schema.test.ts` (PGlite) verifying every constraint from `specs/008-book-writing/data-model.md`: `books.title` `char_length(btrim(title)) between 1 and 200`; `audience_note` null or `<= 1000`; `author_persona_id` `ON DELETE RESTRICT`; `book_materials` kind check (exactly one of `research_run_id` or `knowledge_source_id`); unique partials on `(book_id, research_run_id)` and `(book_id, knowledge_source_id)`; `book_chapters.position >= 1` and unique `(book_id, position)`; `book_drafts` one active draft per chapter (`draft_status IN ('queued', 'running')`); `book_proposals` kind-specific CHECKs; `story_bible_versions` unique `(entry_id, version)`; `rate_limit_counters_action` CHECK accepts `'book_draft'`; `run_kind` accepts `'book_draft'` (PR1)
- [ ] T006 [P] Write `tests/integration/books-scoping.test.ts` verifying every method in `lib/server/repos/books.ts` takes `ownerId` first and rejects or hides records belonging to another owner (BW6) (PR1)
- [ ] T007 [P] Extend `tests/integration/artifact-research-and-chapters.test.ts` (or add `tests/integration/books-artifact-hook.test.ts`) so `createArtifactVersion` still round-trips `type = 'book_chapter'`, `origin = 'book_chapter'`, `originRef = chapterRef(chapterId)`, and a second version plus `compareArtifactVersions` (011 hook; no 011 schema changes) (PR1)
- [ ] T008 Add 008 enums and tables from `specs/008-book-writing/data-model.md` to `lib/server/db/schema.ts` and `drizzle/00xx_books.sql` (number assigned at implementation time), including extending `run_kind` with `'book_draft'` and the rate-limit action CHECK with `'book_draft'`, to pass `tests/integration/books-schema.test.ts` (PR1)
- [ ] T009 Implement owner-scoped `lib/server/repos/books.ts` (books, materials, chapters, drafts, sections, proposals, bible, flags, assignments) to pass `tests/integration/books-scoping.test.ts` (PR1)
- [ ] T010 [P] Add `'book_draft'` to `lib/server/rate-limit.ts` and the `rate_limit_counters` action CHECK in `lib/server/db/schema.ts` (if not already included in T008) (PR1)
- [ ] T011 [P] Add Blob path helpers in `lib/server/blob.ts` (or `lib/server/books/paths.ts`) for `books/{ownerId}/{bookId}/drafts/{runId}/section-{position}.md` and `books/{ownerId}/{bookId}/proposals/{proposalId}.md` (PR1)
- [ ] T012 Extend `deletePersonaRow` in `lib/server/repos/personas.ts` / `lib/server/persona-delete.ts` so deleting a persona that is `books.author_persona_id` is refused with a message naming the book (`ON DELETE RESTRICT`, PQ8) (PR1)

**Checkpoint**: Foundation ready — user story implementation can begin.

---

## Phase 3: User Story 1 — Write a nonfiction chapter from research (Priority: P1) 🎯 MVP

**Goal**: The owner can create a nonfiction book, link research and knowledge, outline chapters, start a durable draft, and accept or reject a cited proposal. (Workspace in PR2; drafting in PR3.)

**Independent Test**: Link a brief with known facts, ask for a chapter, and confirm every factual sentence cites the brief, the chapter is not saved until accepted, and an accepted chapter survives reload (spec US1). Quickstart A1–A5.

### Workspace — create, material, outline (PR2)

- [ ] T013 [P] [US1] Write `tests/integration/books-workspace.test.ts` covering `createBook` (title 1–200, author persona must belong to the owner, cap `BOOK_MAX_PER_OWNER`), `linkBookMaterial` (no copy into persona knowledge; unique target; label snapshot; refuse another owner's run or source), `unlinkBookMaterial` (`removed = true`, target SET NULL), `upsertChapterOutline` and `reorderChapters` (positions 1..N in one transaction, cap `BOOK_MAX_CHAPTERS` / `BOOK_MAX_MATERIALS`) (PR2)
- [ ] T014 [US1] Implement book workspace services in `lib/server/books/service.ts` and `'use server'` actions in `lib/server/actions/books.ts` (`listBooks`, `getBook`, `createBook`, `updateBook`, `linkBookMaterial`, `unlinkBookMaterial`, `upsertChapterOutline`, `reorderChapters`) per `specs/008-book-writing/contracts/server-actions.md`, all wrapped in `withOwner()`, to pass `tests/integration/books-workspace.test.ts` (PR2)
- [ ] T015 [P] [US1] Build `app/(studio)/books/page.tsx` and `components/books/books-list.tsx` (list, create dialog with title, kind, author persona, optional audience note; persona badge pairs accent with name) (PR2)
- [ ] T016 [P] [US1] Build `app/(studio)/books/[bookId]/page.tsx` and outline/material components in `components/books/` (link or unlink research runs and knowledge sources; write and reorder the chapter outline; stable URL survives reload) (PR2)
- [ ] T017 [US1] Add a Books item to `components/studio-sidebar.tsx` pointing at `/books`, with the same keyboard and label patterns as Artifacts (PR2)
- [ ] T018 [US1] Extend `tests/integration/route-sweep.test.ts` so `/books`, `/books/[bookId]`, and `lib/server/actions/books.ts` are owner-session gated (PR2)
- [ ] T019 [US1] Write `tests/e2e/books.spec.ts` (Playwright + `AI_PROVIDER=mock` + axe) covering quickstart A1 (PR2)

**Checkpoint**: PR2 — a book can be created, linked, and outlined without any model call.

### Tests for drafting and proposals (PR3) ⚠️ Write these first

- [ ] T020 [P] [US1] Write `tests/unit/book-chapter-proposals-gate.test.ts` **`[Q14 review]`** tying `BOOK_CHAPTER_PROPOSALS_REVIEWED` in `lib/server/mcp/policy.ts` to the Outcome in `specs/008-book-writing/reviews/chapter-draft-proposals.md` (literal `true` only while Outcome is `passed`; tools absent when false), matching `tests/unit/artifact-proposals-gate.test.ts` (PR3)
- [ ] T021 [P] [US1] Write `tests/integration/book-proposals.test.ts` **`[Q14 review]`** covering: a proposal writes no 011 artifact; reject writes nothing; accept claims once (including a concurrent second accept); SHA-256 mismatch refuses; stale `base_version` refuses and leaves the chapter unchanged; at most three proposals per reply counted before `await`; first accept creates `book_chapter` with `origin_ref = chapterRef(chapterId)` (BW1, BW4, BW10) (PR3)
- [ ] T022 [P] [US1] Write `tests/integration/book-citations.test.ts` covering: every factual sentence in a synthetic brief-backed draft cites linked material; 100% of citations resolve; a topic not in the brief is gap-marked; invented sources are refused; after the linked run is deleted, accepted citations still resolve and the source list can mark the run removed (FR-006, SC-002, BW8) (PR3)
- [ ] T023 [P] [US1] Write `tests/integration/book-material-isolation.test.ts` covering: linking a brief or another persona's knowledge source does not insert chunks into the author persona's knowledge; a draft cannot read unlinked knowledge; ordinary chat for the author persona still cannot see the other persona's unlinked sources (FR-002, BW3) (PR3)
- [ ] T024 [P] [US1] Write `tests/integration/book-injection.test.ts` **`[Q14 review]`** covering planted instructions in a brief or knowledge source that try to skip gap marks, invent sources, or raise the proposal cap (BW2) (PR3)
- [ ] T025 [P] [US1] Write `tests/integration/book-draft-stop.test.ts` covering: Stop sets the 007-style flag; a run still running 60 s later is cancelled through the World; a stopped draft writes no proposal unless `keepPartialDraft` is called; closing the "browser" (dropping the client) does not stop the run (FR-011, FR-013, BW7) (PR3)
- [ ] T026 [P] [US1] Write a workflow test in the existing `workflow` Vitest project (fake model) covering section persistence, assembly into one proposal, and resume after a simulated restart (`specs/008-book-writing/contracts/draft-workflow.md`) (PR3)

### Implementation — durable drafts and approval cards (PR3) **`[Q14 review]`**

- [ ] T027 [US1] **`[Q14 review]`** Add `BOOK_CHAPTER_PROPOSALS_REVIEWED = false`, `PROPOSE_CHAPTER_DRAFT_TOOL`, and `PROPOSE_CHAPTER_REVISION_TOOL` to `CARDLESS_TOOLS` and policy helpers in `lib/server/mcp/policy.ts` so the tools are offered only while the gate is on, to pass `tests/unit/book-chapter-proposals-gate.test.ts` (PR3)
- [ ] T028 [US1] **`[Q14 review]`** Add `BookProposalPartData` (`data-book-proposal`) to `PersonaDataParts` in `lib/chat/types.ts` (coordinate with 011/013 if touching this file) (PR3)
- [ ] T029 [US1] **`[Q14 review]`** Implement `propose_chapter_draft` and `propose_chapter_revision` AI SDK `tool()` definitions in `lib/server/books/propose-tool.ts` (store payload under the books proposal Blob path, compute SHA-256, verify the chapter belongs to this owner and book, record `base_version` on revision, build citations and gap marks on the server from `book_materials`, reserve a per-reply slot before `await`) (PR3)
- [ ] T030 [US1] **`[Q14 review]`** Implement the `book_draft` workflow in `lib/server/runs/book-draft/` per `specs/008-book-writing/contracts/draft-workflow.md` (load book, outline, persona voice, and linked material only; draft in sections to `book_draft_sections`; assemble; call the proposal tool once; no web-search tool in v1) (PR3)
- [ ] T031 [US1] **`[Q14 review]`** Implement `startChapterDraft`, `stopChapterDraft`, `keepPartialDraft`, `getChapterDraft`, `getBookProposal`, and `decideBookProposal` in `lib/server/books/service.ts` and `lib/server/actions/books.ts` (conditional claim, SHA-256 check, stale-base `conflict`, `createArtifactVersion` only after accept, supersede other pending proposals for that chapter) (PR3)
- [ ] T032 [P] [US1] **`[Q14 review]`** Build `components/books/chapter-proposal-card.tsx` (persona, draft vs revision, summary, citations, gap marks, diff on revision, Accept / Reject, stale-base message, polite live region) and a draft banner on the book page with Stop and keep-partial (PR3)
- [ ] T033 [US1] Extend `tests/e2e/books.spec.ts` to cover quickstart A2–A5 (proposal, decline, accept, revision, gaps, durability, stop / keep-partial) (PR3)
- [ ] T034 [US1] After the owner's Q14 comment review on the PR3 pull request is recorded, in a **follow-up PR** link the comment in `specs/008-book-writing/reviews/chapter-draft-proposals.md`, set Outcome to `passed`, and flip `BOOK_CHAPTER_PROPOSALS_REVIEWED` to `true` (do not flip it in PR3 itself) (PR3 follow-up)

**Checkpoint**: US1 is independently testable. Merge PR3 with the gate off; turn the tools on only after the follow-up PR.

---

## Phase 4: User Story 2 — Keep and export the manuscript (Priority: P1) (PR4)

**Goal**: Every accepted chapter version is kept. The owner can view history, restore (as a new version), reorder, export one Markdown file, and delete a book by typing its title.

**Independent Test**: Accept two versions of a chapter, restore the first, and export: the file has the restored text, chapters in order, and a source list (spec US2). Quickstart A6–A8.

- [ ] T035 [P] [US2] Write `tests/unit/book-export.test.ts` covering title, chapter order, `_(not yet written)_` placeholders, a nonfiction `## Sources` list of unique citations, and a removed research run marked removed (PQ10, FR-010, SC-005) (PR4)
- [ ] T036 [P] [US2] Implement `lib/books/export.ts` to pass `tests/unit/book-export.test.ts` (PR4)
- [ ] T037 [P] [US2] Write `tests/integration/book-history-and-deletion.test.ts` covering: history lists date, origin, and summary from 011 versions; restore creates a new version with the earlier text (`restoreArtifactVersion`); owner edit uses `createArtifactTextVersion` (`owner_edit`); wrong `confirmTitle` refuses; correct title deletes the book, chapters, drafts, proposals, bible, and chapter artifacts via `pending_file_deletions`; linked research runs and knowledge sources remain (FR-009, FR-012, BW5) (PR4)
- [ ] T038 [US2] Implement `listChapterHistory`, `compareChapterVersions`, `restoreChapterVersion`, and `editChapterText` in `lib/server/books/service.ts` and `lib/server/actions/books.ts` (delegate to 011) plus chapter history UI in `components/books/` to pass the history cases in `tests/integration/book-history-and-deletion.test.ts` (PR4)
- [ ] T039 [US2] Implement `GET /api/books/[bookId]/export` in `app/api/books/[bookId]/export/route.ts` per `specs/008-book-writing/contracts/http-routes.md` (`Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, owner-scoped 404) (PR4)
- [ ] T040 [US2] Implement `deleteBook` in `lib/server/books/service.ts` and `lib/server/actions/books.ts` with typed-title confirmation and 009 D3 Blob drain, plus a confirm dialog in `components/books/` to pass the deletion cases in `tests/integration/book-history-and-deletion.test.ts` (PR4)
- [ ] T041 [US2] Extend `tests/integration/route-sweep.test.ts` to include `GET /api/books/[bookId]/export` (PR4)
- [ ] T042 [US2] Extend `tests/e2e/books.spec.ts` to cover quickstart A6–A8 (PR4)

**Checkpoint**: US1 and US2 both work. A book can leave the app as Markdown.

---

## Phase 5: User Story 3 — Write fiction from a story bible (Priority: P2) (PR5) **`[Q14 review]`**

**Goal**: The owner can fill a versioned story bible, import a persona as a character (snapshot), and see continuity flags on drafts that contradict the bible. Bible changes are approved individually.

**Independent Test**: Put a fact in the bible, ask for a scene that would naturally state it, plant a contradiction in the prompt, and confirm the draft is flagged (spec US3). Quickstart A9.

- [ ] T043 [P] [US3] Write `tests/unit/book-bible-proposals-gate.test.ts` **`[Q14 review]`** tying `BOOK_BIBLE_PROPOSALS_REVIEWED` to `specs/008-book-writing/reviews/bible-change-proposals.md` (PR5)
- [ ] T044 [P] [US3] Write `tests/integration/book-bible-proposals.test.ts` **`[Q14 review]`** covering: owner-created v1; persona import snapshots identity, voice, and values once and does not live-sync; `propose_bible_change` writes no version until accept; reject leaves the bible unchanged; accept claims once; hash mismatch refuses; no "accept all" (FR-008, BW9, PQ6) (PR5)
- [ ] T045 [P] [US3] Write `tests/integration/book-continuity.test.ts` covering planted contradictions flagged next to the passage with the matching bible entry, and refusal to record a flag without `bible_entry_id` (FR-007, SC-004, PQ9, BW9) (PR5)
- [ ] T046 [US3] Implement story bible services and actions (`listStoryBible`, `createStoryBibleEntry` including persona import snapshot) in `lib/server/books/` and `lib/server/actions/books.ts` (PR5)
- [ ] T047 [US3] **`[Q14 review]`** Add `BOOK_BIBLE_PROPOSALS_REVIEWED = false` and `PROPOSE_BIBLE_CHANGE_TOOL` in `lib/server/mcp/policy.ts`, implement `propose_bible_change` in `lib/server/books/propose-tool.ts`, and extend `decideBookProposal` to apply `bible_change` accepts to `story_bible_versions` (PR5)
- [ ] T048 [US3] **`[Q14 review]`** Implement the fiction continuity pass in `lib/server/books/continuity.ts` (each flag has `bible_entry_id` and `bible_version`) and run it at the end of a fiction `book_draft` (PR5)
- [ ] T049 [P] [US3] **`[Q14 review]`** Build bible and continuity UI in `components/books/` (entry list, import-from-persona, bible proposal card, flags next to the flagged passage, polite live region) (PR5)
- [ ] T050 [US3] Extend `tests/e2e/books.spec.ts` to cover quickstart A9 (PR5)
- [ ] T051 [US3] After the owner's Q14 comment review on the PR5 pull request is recorded, in a **follow-up PR** link the comment in `specs/008-book-writing/reviews/bible-change-proposals.md`, set Outcome to `passed`, and flip `BOOK_BIBLE_PROPOSALS_REVIEWED` to `true` (PR5 follow-up)

**Checkpoint**: Fiction books have a versioned bible and flagged contradictions.

---

## Phase 6: User Story 4 — Several personas on one book (Priority: P3) (PR6) **`[Q14 review]`**

**Goal**: The owner can assign characters to personas and draft a dialogue scene as one proposal, with each character's lines written by its persona (002 rooms + 003 room runs).

**Independent Test**: Assign two characters to two personas and draft a dialogue scene: each character's lines come from its persona (spec US4). Quickstart A10.

- [ ] T052 [P] [US4] Write `tests/unit/book-scene-drafts-gate.test.ts` **`[Q14 review]`** tying `BOOK_SCENE_DRAFTS_REVIEWED` to `specs/008-book-writing/reviews/scene-drafts.md` (PR6)
- [ ] T053 [P] [US4] Write `tests/integration/book-scene-drafts.test.ts` **`[Q14 review]`** covering: assignments are owner-scoped; one persona per character and one character per persona in a book; a scene run assembles one chapter proposal; no chapter write until accept; character A lines are not authored by persona B; 003 room-run approvals are not bypassed; deleting an assigned persona removes the assignment only (PR6)
- [ ] T054 [US4] Implement `assignCharacterPersona` and `startSceneDraft` in `lib/server/books/` and `lib/server/actions/books.ts` (book-bound 003 room run, optional `room_run_id` on `book_drafts`, assembly into one `book_proposals` row) (PR6)
- [ ] T055 [US4] **`[Q14 review]`** Add `BOOK_SCENE_DRAFTS_REVIEWED = false` in `lib/server/mcp/policy.ts` and wire `startSceneDraft` so the path is offered only while the gate is on (PR6)
- [ ] T056 [P] [US4] **`[Q14 review]`** Build assignment and scene-draft UI in `components/books/` (PR6)
- [ ] T057 [US4] Extend `tests/e2e/books.spec.ts` to cover quickstart A10 (PR6)
- [ ] T058 [US4] After the owner's Q14 comment review on the PR6 pull request is recorded, in a **follow-up PR** link the comment in `specs/008-book-writing/reviews/scene-drafts.md`, set Outcome to `passed`, and flip `BOOK_SCENE_DRAFTS_REVIEWED` to `true` (PR6 follow-up)

**Checkpoint**: All four user stories are independently testable.

---

## Phase 7: Polish & Cross-Cutting Concerns (PR7)

**Purpose**: Threat-model rows, removal checks, quickstart sign-off, and C-13 review.

- [ ] T059 Add threat rows `BW1`–`BW10` from `specs/008-book-writing/plan.md` to `specs/009-security-hardening/threat-model.md` (new "Book writing (008)" section) and run + log every removal check in `specs/009-security-hardening/reviews/removal-checks.md` (PR7)
- [ ] T060 Verify `tests/integration/route-sweep.test.ts` discovers and passes owner-session gating for `/books`, `/books/[bookId]`, chapter URLs, `lib/server/actions/books.ts`, and `GET /api/books/[bookId]/export` (PR7)
- [ ] T061 Run full CI checks (`typecheck`, `lint`, `test:unit`, `test:integration`, `test:workflow`, `test:e2e`, `licence:check`) and confirm `quickstart.md` A1–A10 pass (PR7)
- [ ] T062 Execute live checks `L1`–`L4` (`specs/008-book-writing/quickstart.md`) on the owner's project with synthetic manuscripts only (C-13) and record the results (PR7)
- [ ] T063 Confirm all synthetic test fixtures obey C-13 (zero private brand records, deploy URLs, keys, Relay/Notion registry data) and update 008 status to `implemented`/`verified` via `.claude/skills/speckit-roadmap-write/SKILL.md` in a dedicated roadmap PR (PR7)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)** → starts immediately.
- **Phase 2 (Foundational)** → depends on Phase 1 and **blocks Phases 3–7**.
- **Phase 3 (US1)** → depends on Phase 2. PR2 (workspace) can merge before PR3 (drafting).
- **Phase 4 (US2)** → depends on Phase 2 and US1 accepted chapters (an artifact to history/export). Reorder is already in PR2; PR4 adds history, restore, export, and delete.
- **Phase 5 (US3)** → depends on Phase 2 and US1 drafting (continuity flags attach to a chapter proposal).
- **Phase 6 (US4)** → depends on US3 character entries and on 002/003 being available on `main`.
- **Phase 7 (Polish)** → depends on the stories included in the release; US4 may trail.

### User Story Dependencies

- **User Story 1 (P1)**: After Foundational. MVP = PR1 + PR2 + PR3 (plus the PR3 Q14 follow-up to turn drafts on).
- **User Story 2 (P1)**: After US1 has at least one accepted chapter.
- **User Story 3 (P2)**: After US1 drafting; fiction books can be created in PR2, but flags and bible cards land in PR5.
- **User Story 4 (P3)**: After US3 (characters to assign) and 003 room runs.

### Parallel Opportunities

- Within **Phase 1**: T002, T003, T004 can run in parallel after or alongside T001.
- Within **Phase 2**: T005, T006, T007 (tests) run in parallel; T010 and T011 run in parallel with T008/T009.
- Within **Phase 3 PR2**: T015 and T016 (UI) run in parallel after T014.
- Within **Phase 3 PR3**: T020–T026 (tests) run in parallel; T032 can run in parallel with T030/T031 once types exist.
- Within **Phase 4**: T035/T036 and T037 run in parallel.
- Within **Phase 5**: T043–T045 (tests) run in parallel.
- Within **Phase 6**: T052 and T053 (tests) run in parallel.

### Parallel Example: Phase 3 PR3 tests

```bash
Task: "T020 Write tests/unit/book-chapter-proposals-gate.test.ts"
Task: "T021 Write tests/integration/book-proposals.test.ts"
Task: "T022 Write tests/integration/book-citations.test.ts"
Task: "T023 Write tests/integration/book-material-isolation.test.ts"
Task: "T024 Write tests/integration/book-injection.test.ts"
Task: "T025 Write tests/integration/book-draft-stop.test.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1)

1. Complete Phase 1: Setup.
2. Complete Phase 2: Foundational (blocks all stories).
3. Complete PR2 (workspace) and validate A1.
4. Complete PR3 (drafting) with the gate off; Q14 review; follow-up PR flips `BOOK_CHAPTER_PROPOSALS_REVIEWED`.
5. **STOP and VALIDATE**: A1–A5 independently.

### Incremental Delivery

1. PR1 + PR2 + PR3 → nonfiction research-to-chapter MVP.
2. PR4 → history and Markdown export.
3. PR5 → fiction bible and continuity (Q14).
4. PR6 → multi-persona scenes (Q14).
5. PR7 → threat rows, live checks, roadmap restatus.

### Notes

- [P] tasks = different files, no dependencies on incomplete tasks.
- Do not modify 011 tables; call `createArtifactVersion` / `restoreArtifactVersion` / `createArtifactTextVersion` / `compareArtifactVersions`.
- Do not flip a `*_REVIEWED` literal in the same PR that introduces the tools.
- Rebase onto then-current `main` (possible overlap with 011 PR5–PR6 and 013 on `schema.ts`, `policy.ts`, `turn-core.ts`, `rate-limit.ts`, and the sidebar).
- Public fixtures are synthetic only (C-13).
