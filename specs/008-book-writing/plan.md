# Implementation Plan: Book Writing

**Branch**: `008-book-writing` (feature directory `specs/008-book-writing`) | **Date**: 2026-11-22 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/008-book-writing/spec.md`

## Summary

Book writing (008) lets the owner create a book, pick an author persona, link research briefs (007) and knowledge sources as material, outline chapters, and work with that persona chapter by chapter. Every draft, revision, and story-bible change is a proposal. Nothing in the manuscript changes until the owner accepts a proposal or edits the chapter themselves (Constitution IV). Accepted chapter text is stored as 011 artifacts (`type = 'book_chapter'`). The owner can view history, restore a previous version (as a new version), reorder chapters, and export the book as one Markdown file.

**Technical approach** (grounded in `origin/main` post-#186 `951001f`):

- **Book records, not a second manuscript store**: new owner-scoped tables hold the book, its outline, material links, draft runs, proposals, and (for fiction) the story bible. Accepted chapter text is written through the existing 011 hook: `createArtifactVersion` in `lib/server/artifacts/service.ts` with `type = 'book_chapter'`, `origin = 'book_chapter'`, `origin_ref = 'chapter:{chapterId}'`, and `artifact_versions.origin = 'book_chapter'`, plus `artifact_citations` for nonfiction. 011 tables are not altered. The hook is already verified in `tests/integration/artifact-research-and-chapters.test.ts` (011 PR4, #186).
- **Drafting is a durable run, not a single chat turn** (FR-011, Constitution VII): extend the shared `runs` table (`run_kind` adds `book_draft`) and the 007/003 Vercel Workflow engine so a chapter draft continues if the owner leaves and survives a server restart. Long chapters are drafted in sections and assembled into **one** proposal. Stop follows the 007 pattern (flag + 60 s cancel); nothing is proposed from a stopped draft unless the owner asks to keep the partial text (FR-013).
- **Approvals (C-11, Constitution IV, Q14)**: book-specific proposal cards (`propose_chapter_draft` / `propose_chapter_revision` / `propose_bible_change`) write only a proposal row. Accept claims the row once, verifies the content hash, and then writes the 011 artifact version (or a new bible version). There is no "accept all". Generic `propose_artifact` is not used for manuscript changes. Each Q14 slice ships behind a `*_REVIEWED` literal in `lib/server/mcp/policy.ts`, default `false`, tied to a `reviews/` checklist by a unit test, and flipped only in a follow-up PR after the owner's recorded GitHub review.
- **Grounding (Constitution III)**: nonfiction drafts may only cite the book's linked material (007 briefs / `research_citations` or a saved brief artifact; linked knowledge chunks). Gaps are marked instead of invented. Fiction may invent, but a continuity pass flags any passage that contradicts the story bible and points at the bible entry. Linking material does not copy it into the author persona's knowledge (FR-002).
- **012**: scheduled, unattended chapter drafting is out of scope for v1. The owner starts each draft. Recurring writing can be considered later as a 012 follow-up.
- **US4 (P3)** uses 002 rooms and 003 room runs: assigned character personas draft dialogue in a book-bound room run; the scene is proposed as one chapter draft.

> **Migration numbering note**: Highest on `main` is `drizzle/0020_artifacts.sql`. **011 PR5–PR6** and **013** may claim later numbers. Assign `drizzle/00xx_books.sql` at implementation time from then-current `main`.

> **File overlaps**: `lib/server/db/schema.ts`, `drizzle/`, `lib/chat/types.ts`, `lib/server/chat/turn-core.ts`, `lib/server/mcp/policy.ts`, `lib/server/rate-limit.ts`, `lib/server/blob.ts`, `lib/server/repos/personas.ts`, `lib/server/persona-delete.ts`, `components/studio-sidebar.tsx`, `tests/integration/route-sweep.test.ts`, and calls into `lib/server/artifacts/service.ts` (do not migrate 011 tables). Rebase onto then-current `main`.

## Planning questions (recommended defaults, not silent owner decisions)

The spec has no `[NEEDS CLARIFICATION]` markers. The product defaults from Session 2026-10-24 stand. These are implementation choices needed to plan. They are **recommended defaults** for this PR; the owner can change any of them in review or `/speckit-clarify` before implementation starts. They are not recorded as roadmap Open Questions.

| ID   | Question                                                                     | Recommended default                                                                                                                                                                                                                                                                               |
| ---- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PQ1  | Where does the owner work on a book, and how does a long draft stay durable? | A Books workspace at `/books` and `/books/[bookId]` (stable URLs, FR-012). Chapter drafting is a durable `book_draft` run on the existing Workflow engine, not only a chat turn.                                                                                                                  |
| PQ2  | Reuse 011 `propose_artifact`, or add book-specific proposal tools?           | Book-specific tools and cards. On accept they call `createArtifactVersion`. Chapter drafts need citations, gap marks, continuity flags, multi-section assembly, stop/keep-partial, and a stale-base-version check, which are richer than the generic artifact card.                               |
| PQ3  | `origin_ref` format for the 011 hook?                                        | `chapter:{chapterId}` (UUID). Matches the `chapter:` prefix already used in the 011 hook test, and stays distinct from message ids.                                                                                                                                                               |
| PQ4  | When is the chapter artifact created?                                        | On first accepted draft. The outline row can exist with a null `artifact_id`. 011 requires `current_version >= 1`, so there is no empty artifact.                                                                                                                                                 |
| PQ5  | How is the story bible stored?                                               | Versioned, structured tables on the book (`story_bible_entries` + versions), not as 011 artifacts. Bible changes are individual proposal cards (FR-008).                                                                                                                                          |
| PQ6  | Importing a persona into the bible as a character?                           | Snapshot identity, voice, and values at import time, and keep a `source_persona_id` reference. The bible does not auto-update if the persona later changes (FR-008). New _chapter_ drafts use the author persona's current voice (edge case in the spec).                                         |
| PQ7  | May 012 start chapter drafts on a schedule in v1?                            | No. Out of scope. The owner starts each draft.                                                                                                                                                                                                                                                    |
| PQ8  | What happens if the owner deletes the author persona?                        | `ON DELETE RESTRICT`. Persona deletion is refused while the persona still authors a book, with a message naming the book. Cascade-deleting a manuscript would be silent data loss.                                                                                                                |
| PQ9  | How is a contradiction detected (SC-004)?                                    | After the draft is assembled, a continuity pass must attach each flag to a specific bible entry. Tests plant contradictions against structured traits (name, appearance, rules). A model-assisted pass is allowed but cannot flag a passage without a bible entry id.                             |
| PQ10 | Export of chapters not yet accepted?                                         | The Markdown file includes every outlined chapter in order. Unwritten chapters appear as a titled placeholder (`_(not yet written)_`) so the export has no missing sections (SC-005). Nonfiction appends a `## Sources` list of unique cited sources; a removed research run is noted as removed. |
| PQ11 | Knowledge or briefs from another persona?                                    | Link by id, do not copy. Only the book draft context may read linked material. The author persona's ordinary chat still cannot see another persona's private knowledge.                                                                                                                           |

## Technical Context

**Language/Version**: TypeScript 5.7 (strict), Node.js 24 on Vercel (22+ locally); ESM. Next.js 16.4.3.

**Primary Dependencies**: No new production npm dependencies. Reused: `workflow` 5.3.0, `ai` 7.0.162, `drizzle-orm`, `@vercel/blob`, `zod`, the 007/003 run engine (`lib/server/runs/`), `lib/server/artifacts/service.ts` (`createArtifactVersion`, `compareArtifactVersions`, `restoreArtifactVersion`, `createArtifactTextVersion`), `lib/server/mcp/policy.ts`, `lib/server/chat/turn-core.ts`, `lib/server/blob.ts`, `lib/server/persona-delete.ts`, `lib/server/rate-limit.ts`, 001 citation helpers, 002 rooms, 003 room runs (US4).

**Storage**: Neon Postgres via Drizzle (enums and tables in [data-model.md](./data-model.md); migration numbered at implementation time). Accepted chapter payloads and citations live in 011's Blob paths. In-progress draft sections and proposal payloads use private Blob under `books/{ownerId}/{bookId}/…`.

**Testing**: Vitest unit (origin ref, export assembly, gap marks, continuity matching, review-gate literals). PGlite integration (schema, scoping, proposal claims, stale base version, stop/keep-partial, deletion, 011 hook, deleted-run citations). Workflow project tests for the durable draft (fake model). Playwright e2e + axe with `AI_PROVIDER=mock` (quickstart A1–A10). Live L1–L4 on the owner's project (synthetic manuscripts only, C-13).

**Target Platform**: Vercel (Node.js runtime) and self-hosted Node 24 with the Postgres Workflow World.

**Project Type**: The existing single Next.js App Router web application.

**Performance Goals**: Creating a book and outlining three chapters is a short, non-model action (SC-001's setup). A first-chapter draft of a short nonfiction chapter should be ready to accept within the remaining time of SC-001's 15 minutes on a typical brief. The book page renders persisted state in ≤ 1 s; live draft sections appear within 2 s. Export is a single download with no model call.

**Constraints**: Single-owner scoping (001 FR-029a, C-03); zero unapproved manuscript or bible writes; no "accept all"; no copy of linked material into another persona's knowledge; zero orphaned Blobs (009 D3); C-13 synthetic fixtures only; no new required deploy secret; no scheduled drafting in v1 (PQ7).

**Scale/Scope**: Optional caps, documented in `.env.example` with defaults, for example `BOOK_MAX_PER_OWNER` (20), `BOOK_MAX_CHAPTERS` (50), `BOOK_MAX_MATERIALS` (40). Chapter text reuses 011's 200 KB text-version cap (enough for a typical chapter). `MAX_BOOK_PROPOSALS_PER_REPLY = 3`, counted before `await`.

## Constitution Check

_GATE: Checked before Phase 0 research, and re-checked after Phase 1 design._

| Gate   | Principle                               | What this plan does                                                                                                                                                                                         | Pre-research | Post-design |
| ------ | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ----------- |
| G-I    | I. Independent open-source governance   | Generic book-writing in the public engine. Fixtures are synthetic (C-13).                                                                                                                                   | PASS         | PASS        |
| G-II   | II. Solo-user-first, optional add-ons   | Create a book, link a brief, outline, and accept a chapter without orgs, billing, or 012 schedules. US4 is a later optional path.                                                                           | PASS         | PASS        |
| G-III  | III. Grounded by default                | Nonfiction claims cite linked material; gaps are marked; citations are snapshotted on the chapter version and survive run or source deletion. Fiction uses the bible as grounding and flags contradictions. | PASS         | PASS        |
| G-IV   | IV. User approves every lasting change  | Drafts, revisions, and bible changes are cards. Accept claims once. Owner edits create a new 011 version. Tasks that touch approvals, memory, or tool execution are marked for Q14.                         | PASS         | PASS        |
| G-V    | V. Privacy boundary                     | Owner-scoped queries; linked material is not copied; C-13 fixtures; no secrets in docs or tests.                                                                                                            | PASS         | PASS        |
| G-VI   | VI. Provider-agnostic models            | Draft tools use the AI SDK `tool()` through the existing provider adapter.                                                                                                                                  | PASS         | PASS        |
| G-VII  | VII. Serverless-friendly, durable state | Postgres + Blob; `book_draft` runs on the Workflow engine; stable `/books/…` URLs; additive migration.                                                                                                      | PASS         | PASS        |
| G-VIII | VIII. Accessible by default             | Keyboard-operable book list, outline, cards, and dialogs; live regions for draft and proposal state; axe in e2e.                                                                                            | PASS         | PASS        |
| G-IX   | IX. Tested behavior at trust boundaries | Tests for proposals, isolation of linked material, citation resolution, stale revisions, stop/keep-partial, deletion, and scoping; threat rows BW1–BW10.                                                    | PASS         | PASS        |

**Result**: All gates pass. No new npm dependencies. No constitution violations.

## Threat Rows (added to `specs/009-security-hardening/threat-model.md` in PR7)

| ID   | Risk                                                                                                                             | Control                                                                                                                      | Test                              |
| ---- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| BW1  | A draft or revision writes a chapter or bible entry without an accepted card, or an "accept all" path exists                     | Proposal tools write only a proposal row; accept is a conditional claim; no bulk accept                                      | `book-proposals.test.ts`          |
| BW2  | Planted text in a brief, knowledge source, or bible injects instructions that skip gap marks, invent sources, or flood proposals | Caps counted before `await`; citations must resolve to linked material; ungrounded claims are flagged                        | `book-injection.test.ts`          |
| BW3  | The author persona's ordinary chat, or a draft, reads another persona's knowledge that is not linked as book material            | Draft retrieval is restricted to `book_materials`; chat tools are unchanged                                                  | `book-material-isolation.test.ts` |
| BW4  | A revision started on an older version overwrites the owner's later edit                                                         | Accept checks `base_version` against the chapter's current artifact version and refuses with a stale-base error              | `book-proposals.test.ts`          |
| BW5  | Deleting a book removes linked research or knowledge, or leaves Blob objects                                                     | Typed-title delete; materials are unlinked only; chapter, draft, and proposal Blob paths go through `pending_file_deletions` | `book-deletion.test.ts`           |
| BW6  | Another owner reads, drafts, exports, or deletes a book                                                                          | Every repo method takes `ownerId` first; `route-sweep.test.ts` covers new screens and actions                                | `book-scoping.test.ts`            |
| BW7  | A stopped draft still proposes a chapter, or a crash auto-proposes partial text                                                  | Stop sets the 007-style flag; terminal `stopped` proposes nothing unless the owner confirms keep-partial                     | `book-draft-stop.test.ts`         |
| BW8  | A nonfiction citation does not resolve, or a source is invented                                                                  | Citations are built from linked material snapshots; unresolved markers fail the proposal or are marked as gaps               | `book-citations.test.ts`          |
| BW9  | The story bible changes without a per-change acceptance                                                                          | `propose_bible_change` + claim-once accept; no direct mutate path                                                            | `book-bible-proposals.test.ts`    |
| BW10 | A double accept or concurrent accept creates two chapter versions                                                                | Conditional `UPDATE … WHERE status = 'proposed'`                                                                             | `book-proposals.test.ts`          |

## Project Structure

### Documentation (this feature)

```text
specs/008-book-writing/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md, tasks.md
├── contracts/ (README.md, book-types.ts, server-actions.md, http-routes.md, draft-workflow.md)
├── reviews/ (chapter-draft-proposals.md, bible-change-proposals.md, scene-drafts.md)
└── checklists/requirements.md
```

### Source Code (repository root, at implementation)

```text
lib/books/types.ts                  # copied from contracts/book-types.ts
lib/books/origin-ref.ts             # chapter:{chapterId}
lib/books/export.ts                 # Markdown assembly + Sources
lib/server/books/                   # service, propose-tool, draft workflow, continuity, materials
lib/server/repos/books.ts
lib/server/actions/books.ts
lib/server/db/schema.ts             # + 008 enums/tables, run_kind book_draft, rate action
lib/server/runs/book-draft/         # Workflow steps, beside research/ and rooms/runs/
lib/server/mcp/policy.ts            # BOOK_*_REVIEWED gates and cardless tools
lib/server/chat/turn-core.ts        # only if a book tool is offered in a draft or US4 room
app/(studio)/books/                 # /books, /books/[bookId], chapter view
app/api/books/[bookId]/export/      # Markdown download
components/books/                   # list, outline, draft banner, proposal cards, bible, export
tests/unit/, tests/integration/, tests/e2e/books.spec.ts
```

## Suggested PR Slices

| PR  | Contents                                                                                                                                                       | Review Gate                                |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| PR1 | Schema & migration (`00xx` at implementation time), types, origin-ref helper, repo, rate limit, Blob helpers, deletion/RESTRICT hooks, 011 hook verification   | normal                                     |
| PR2 | US1 workspace: create book, link material, write and reorder the outline, `/books` UI, sidebar                                                                 | normal                                     |
| PR3 | US1 drafting: `book_draft` workflow, section assembly, chapter proposal cards, accept/reject/revise, citations and gaps, stop/keep-partial, stale base version | **Q14 review** (approval & tool execution) |
| PR4 | US2 history, restore, Markdown export, typed-title delete                                                                                                      | normal                                     |
| PR5 | US3 story bible, continuity flags, persona import snapshot, bible change cards                                                                                 | **Q14 review** (approval)                  |
| PR6 | US4 character-persona dialogue via a book-bound 003 room run, one assembled proposal                                                                           | **Q14 review** (approval & tool execution) |
| PR7 | Threat rows BW1–BW10 + removal checks, quickstart A1–A10 / L1–L4, docs                                                                                         | normal                                     |

Q14 slices ship with their `*_REVIEWED` gate **false** and a `reviews/` checklist whose Outcome is not `passed`. A follow-up PR, after the owner's recorded GitHub comment review, links the comment, sets Outcome to `passed`, and flips the literal (same pattern as 011 #185 after #182).

## Complexity Tracking

No constitution violations. No new npm dependencies. The only substantial new surface is the Books workspace and a `book_draft` kind on the existing run engine.
