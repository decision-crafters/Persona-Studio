# Research: Book Writing (008)

Phase 0 for [plan.md](./plan.md). Grounded in `origin/main` (post-#186 merge `951001f`), the 008 spec, and existing patterns from 001 (citations, approvals, owner scoping), 002 (rooms), 003 (room runs on the shared `runs` table), 007 (research briefs, durable workflows, stop), 011 (artifacts, `book_chapter` hook, proposal cards, `*_REVIEWED` gates), 012 (schedules — considered and left out of v1), and 009 (real deletion, `route-sweep`, threat-model rows).

The decisions below are the **recommended defaults** listed as PQ1–PQ11 in the plan. They are not owner-ratified until this PR is reviewed.

## R1. Books and outlines are first-class records; chapter text lives in 011 artifacts

- **Decision**: Add `books` and `book_chapters` (outline: position, title, outline note, nullable `artifact_id`). Store accepted chapter text only in 011 via `createArtifactVersion` (`type = 'book_chapter'`, `origin = 'book_chapter'`, `origin_ref = 'chapter:{chapterId}'`, version origin `book_chapter` or `restore` / `owner_edit`). Do not add a parallel `chapter_versions` text store. Create the artifact on first accept (PQ4).
- **Rationale**: The roadmap note (added 2026-11-07) and 011 R2 already reserved this hook so 008 would not invent a second manuscript store. The hook is on `main` (`lib/artifacts/types.ts`, `lib/server/db/schema.ts`, `createArtifactVersion`, `tests/integration/artifact-research-and-chapters.test.ts` using `originRef: "chapter:1"`). 011 already versions, diffs, restores, downloads, and hard-deletes chapter artifacts. `chapter:{chapterId}` keeps the tested prefix and avoids clashing with message ids (PQ3).
- **Alternatives considered**:
  - Storing chapter text only in new 008 tables: would duplicate 011 versioning, citations, diff, restore, and Blob cleanup.
  - A hard FK from `artifacts.origin_ref` to `book_chapters`: 011 deliberately used a text `origin_ref` so 008 could land later without migrating 011. Keep that; 008 holds the `artifact_id` on the chapter row.
  - Creating an empty artifact when the outline row is added: 011 requires `current_version >= 1`, and an empty v1 would put unapproved text in Artifacts.

## R2. Drafting is a durable `book_draft` run (PQ1, FR-011, FR-013)

- **Decision**: Extend `run_kind` with `book_draft`. A child `book_drafts` row holds `book_id`, `chapter_id`, the instruction note, `base_version` (null if the chapter has no artifact yet), and pointers to section Blobs. Reuse the 007/003 Workflow engine (`workflow` 5.3.0, World per environment). The persona drafts long chapters in sections; the run assembles one proposal at the end. Stop copies 007: `stop_requested` / `stop_requested_at`, cancel after 60 s if still running; status `stopped` proposes nothing unless the owner confirms keep-partial. Closing the browser does not stop the run (spec edge case).
- **Rationale**: FR-011 requires the draft to continue on the server and to survive a restart. A single `runPersonaTurn` chat reply cannot hold a long chapter (spec edge case) and is not durable across deploys. The shared `runs` table already exists for this (`research` and `room` kinds).
- **Alternatives considered**:
  - Drafting only inside ordinary chat with `propose_artifact`: not durable, and one model reply cannot hold a long chapter.
  - A new job system beside Workflow: violates YAGNI; 007 already built the engine 003 extended.

## R3. Book-specific proposal cards, not generic `propose_artifact` (PQ2, C-11, Q14)

- **Decision**: Add `propose_chapter_draft`, `propose_chapter_revision`, and (US3) `propose_bible_change` as built-in cardless tools, following `propose_artifact` / `propose_memory` / `propose_drive_document`. They write only a proposal row (`proposed`) plus a hash-bound Blob. Accept is a conditional claim; it verifies SHA-256, checks `base_version` for revisions (PQ / BW4), and then calls `createArtifactVersion` (or writes a new bible version). Reject leaves the chapter unchanged. Supersede pending proposals when a newer one is accepted or the owner edits. Cap `MAX_BOOK_PROPOSALS_PER_REPLY = 3`, counted before `await`. Each Q14 slice has a `*_REVIEWED` literal defaulting to `false` and a `reviews/` checklist; a unit test ties the literal to Outcome (011 `artifact-proposals-gate.test.ts` pattern).
- **Rationale**: Constitution IV and FR-005. Chapter proposals must carry citations, gap marks, continuity flags, assembled section text, and stale-base handling. Reusing the generic artifact card would hide those or overload 011.
- **Alternatives considered**:
  - Reusing `propose_artifact` / `propose_artifact_revision` as-is: missing book-specific fields and would let a persona write a `book_chapter` artifact that is not attached to a book outline.
  - Auto-saving the draft into Artifacts as it streams: violates Constitution IV.

## R4. Material is linked, not copied (FR-002, BW3)

- **Decision**: `book_materials` links a book to a research run (`runs.id` where the run is a 007 research run) or a knowledge source the owner already has, of any of their personas. Linking stores a short label snapshot (question or source title). `ON DELETE SET NULL` on the target id so a deleted run or source does not delete the book; the row is marked removed. Draft-time retrieval may read only those links. If a 011 `research_brief` artifact exists for a linked run, prefer its snapshotted text and `artifact_citations` (survives run deletion, 011 owner decision 2026-11-21). Otherwise use `research_briefs` / `research_citations` while the run remains. Do not insert chunks into the author persona's knowledge.
- **Rationale**: The spec is explicit that linking must not copy material into another persona's knowledge. Constitution III still requires citations to resolve after a run is deleted (spec edge case) — snapshots on the chapter version, plus the 011 brief artifact when present, provide that.
- **Alternatives considered**:
  - Copying the brief into the author persona's knowledge: violates FR-002 and pollutes that persona.
  - Live-joining 007 without snapshots on the chapter: citations would break when the run is deleted.

## R5. Nonfiction grounding and gap marks (FR-006, SC-002)

- **Decision**: The draft prompt and a server-side citation builder reuse 001/007's verified-passage approach, restricted to the book's material. Every factual claim must cite a snapshot that supports it. Topics in the outline that the material does not cover are marked as gaps in the proposal (a visible marker, not invented facts). A proposal that invents a source, or whose citation does not resolve, is invalid and is not accept-able until fixed or the claim is marked as a gap.
- **Rationale**: Constitution III and SC-002 (90% of factual sentences supported, 100% of citations resolve). This is the same contract as chat and research briefs, applied to a chapter.
- **Alternatives considered**:
  - Allowing uncited prose and fixing it later: would put ungrounded text in the manuscript as soon as the owner accepts.
  - Web search during a chapter draft: out of scope for v1; the owner should run 007 and link the brief. Keeps the draft offline relative to new untrusted pages unless those pages are already in material.

## R6. Fiction story bible and continuity flags (US3, FR-007, FR-008, PQ5, PQ6, PQ9)

- **Decision**: Versioned bible entries (`character`, `place`, `world_rule`, `plot`) belong to the book. Every change is a `propose_bible_change` card; applying it creates a new entry version (FR-008). Importing an existing persona snapshots identity, voice, and values into a character entry and stores `source_persona_id` (no live sync). After a fiction draft is assembled, a continuity pass flags passages that contradict a current bible entry and points at that entry (PQ9). The owner can accept a suggestion to update the bible (a separate bible proposal) or reject it and ask for a chapter fix.
- **Rationale**: The spec treats the bible as the book's knowledge. A structured, versioned store is reviewable and testable (SC-004). Snapshot import prevents a later persona edit from silently changing the bible.
- **Alternatives considered**:
  - Storing the bible as one Markdown artifact: harder to attach a flag to a specific entry and to version one fact at a time.
  - Live-linking character entries to personas: a persona edit would change the bible without a bible approval.

## R7. History, restore, export, and delete (US2)

- **Decision**: Chapter history is the 011 version list for that artifact (date, origin, summary). Restore calls `restoreArtifactVersion` (new immutable version, origin `restore`). Owner edits of an accepted chapter use 011's in-app text edit (`createArtifactTextVersion`, origin `owner_edit`). Export is an owner-authenticated download of one Markdown file: title, chapters in outline order, placeholders for unwritten chapters, and for nonfiction a trailing `## Sources` built with the same idea as 006/011 `buildSourcesSection`, noting removed research (PQ10). Deleting a book requires typing its title; it deletes the book, chapters, drafts, proposals, bible, and the chapter artifacts (queued Blobs, 009 D3). Linked research runs and knowledge sources stay. Deleting the author persona is `RESTRICT` while they author a book (PQ8).
- **Rationale**: FR-009–FR-012 and the 011 APIs already implement versioning and restore. Export is Markdown only (spec assumption). Typed-title delete matches 001/011 hard-delete UX.
- **Alternatives considered**:
  - EPUB/PDF/Word in v1: explicitly later work.
  - Leaving chapter artifacts in Artifacts after the book is deleted: would orphan manuscript fragments under the author persona.

## R8. Several personas (US4) reuse rooms and room runs

- **Decision**: A character entry may be assigned a persona. Drafting a dialogue scene starts a 003 room run bound to the book and chapter (members: assigned character personas; the author persona assembles). Each character's lines come from its persona. The assembled scene is one chapter proposal (R3). Depends on 002 (verified) and 003 (code is on `main`; roadmap restatus is in open PR #197). This is P3 and ships last (PR6).
- **Rationale**: The spec already names rooms and coordinated runs as the dependency. Building a second multi-persona runtime would be a duplicate of 003.
- **Alternatives considered**:
  - Prompting one author persona to imitate other voices: cheaper, but fails the acceptance test that each character's lines come from its persona.
  - Waiting for 003 to be marked verified before planning US4: unnecessary; the code dependency is already on `main`, and US4 is a later slice.

## R9. Scheduled drafting (012) is out of scope for v1 (PQ7)

- **Decision**: Do not add a 012 schedule target for books in v1. The owner starts each draft. 012 remains available for ordinary persona or room work.
- **Rationale**: The spec never asks for unattended book drafting. YAGNI (Constitution II). A scheduled writer would still need the same approval cards, and would raise new questions (which chapter, when to stop) that belong in a later change.
- **Alternatives considered**:
  - A 012 `book` target in v1: extra scope, not required for SC-001–SC-005.

## R10. UI, accessibility, and tests (Constitution VIII, IX)

- **Decision**: Add a Books item to `components/studio-sidebar.tsx` and screens at `/books` and `/books/[bookId]` (chapter view can be a section or `/books/[bookId]/chapters/[chapterId]`). Proposal cards, draft banners, and bible flags use polite live regions, visible focus, and name-plus-accent (never color alone). Playwright + axe cover the quickstart paths. Review-gate unit tests, PGlite integration, and workflow tests cover trust boundaries. Live checks use only synthetic manuscripts (C-13).
- **Rationale**: Matches 007/011/012. Primary screens need stable URLs (FR-012, Constitution VII).
- **Alternatives considered**:
  - Embedding book work only inside the Artifacts page: artifacts are outputs; the outline, material, bible, and draft run need a book workspace.

## R11. Test strategy

- **Decision**: Tests are required (Constitution IX). Write failing tests first. Unit tests for pure helpers and for each `*_REVIEWED` literal. Integration tests on PGlite for schema, scoping, claims, isolation, stop, deletion, and the 011 hook. Workflow tests with a mock model for section assembly and restart. E2e with `AI_PROVIDER=mock`. Threat rows BW1–BW10 close only after removal checks are logged in `specs/009-security-hardening/reviews/removal-checks.md`.
- **Rationale**: Same pattern as 007, 011, and 013.
- **Alternatives considered**: E2e only — too weak for claim races, isolation, and hash binding.
