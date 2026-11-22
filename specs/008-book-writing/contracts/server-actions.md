# Server Actions (`'use server'`): Book Writing (008)

All live in `lib/server/actions/books.ts`, wrapped in `withOwner()`, and delegate to owner-scoped services in `lib/server/books/` taking `(db, ownerId, input)`. Every error uses `ActionResult<T>` codes (`unauthorized`, `invalid_input`, `not_found`, `conflict`, `limit_exceeded`, `rate_limited`, `unavailable`).

## Books, material, and outline (US1, PR2)

| Action                 | Input                                                                                            | Output                           | Notes                                                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `listBooks`            | `{ query?: string }`                                                                             | `{ books: BookSummaryDTO[] }`    | Newest updated first; `ownerId` only                                                                             |
| `getBook`              | `{ bookId: string }`                                                                             | `BookDetailDTO`                  | Materials, chapters in position order, active draft if any                                                       |
| `createBook`           | `{ title: string; kind: BookKind; authorPersonaId: string; audienceNote?: string }`              | `{ bookId: string }`             | Title 1–200; persona must belong to the owner; charged against `BOOK_MAX_PER_OWNER`                              |
| `updateBook`           | `{ bookId: string; title?: string; audienceNote?: string; status?: BookStatus }`                 | `BookDetailDTO`                  | Kind and author persona are not changed in v1 (YAGNI; a later change can add a confirmed switch)                 |
| `linkBookMaterial`     | `{ bookId: string; kind: BookMaterialKind; researchRunId?: string; knowledgeSourceId?: string }` | `BookMaterialDTO`                | Target must be this owner's; does not copy; unique per book+target; snapshots `label`                            |
| `unlinkBookMaterial`   | `{ bookId: string; materialId: string }`                                                         | `{ materialId: string }`         | Sets `removed = true` and clears the target id; chapters keep citations                                          |
| `upsertChapterOutline` | `{ bookId: string; chapters: { id?: string; title: string; outlineNote?: string }[] }`           | `{ chapters: BookChapterDTO[] }` | Rewrites titles/notes; positions assigned 1..N in array order; existing `artifact_id` kept when `id` is supplied |
| `reorderChapters`      | `{ bookId: string; chapterIds: string[] }`                                                       | `{ chapters: BookChapterDTO[] }` | Must be a permutation of the book's chapters; one transaction                                                    |

## Drafting and proposals (US1, C-11, Q14, PR3)

| Action               | Input                                                         | Output                                                                  | Notes                                                                                                                                                                                                                       |
| -------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `startChapterDraft`  | `{ bookId: string; chapterId: string; instruction?: string }` | `{ runId: string }`                                                     | Starts a `book_draft` run; refuses if an active draft exists for the chapter; records `base_version`; charges `book_draft`; tools offered only while `BOOK_CHAPTER_PROPOSALS_REVIEWED` is on                                |
| `stopChapterDraft`   | `{ runId: string }`                                           | `{ runId: string; status: 'running' \| 'stopped' }`                     | Sets `stop_requested` (007 R9, 60 s cancel)                                                                                                                                                                                 |
| `keepPartialDraft`   | `{ runId: string }`                                           | `{ proposalId: string }`                                                | Only for a `stopped` run with assembled sections; writes one proposal from the partial text; does nothing if the owner never asks                                                                                           |
| `getChapterDraft`    | `{ runId: string }`                                           | `BookDraftDTO` plus section summaries                                   | Persisted state; live updates come from the Workflow stream                                                                                                                                                                 |
| `getBookProposal`    | `{ proposalId: string }`                                      | `BookProposalDTO` plus proposed Markdown                                | Includes citations, gap marks, flags, and whether `base_version` is still current                                                                                                                                           |
| `decideBookProposal` | `{ proposalId: string; decision: 'accept' \| 'reject' }`      | `{ proposalId: string; status; artifactId?: string; version?: number }` | Conditional claim `UPDATE … WHERE status = 'proposed'`. Accept verifies SHA-256, refuses a stale `base_version`, writes the 011 artifact version, supersedes other pending proposals for that chapter. **Needs Q14 review** |

### Built-in draft tools (`lib/server/books/propose-tool.ts`)

Offered on a `book_draft` run (not in ordinary chat), behind `BOOK_CHAPTER_PROPOSALS_REVIEWED`, bounded per reply (counted before `await`):

1. `propose_chapter_draft({ chapterId, content, summary? })` — only when the chapter has no artifact yet. Writes `book_proposals` (`chapter_draft`, `proposed`) plus citations and gap marks built on the server from the book's material. Emits `data-book-proposal`. Never writes `artifacts` until accept.
2. `propose_chapter_revision({ chapterId, content, summary })` — records `base_version`, stores a diff against the current artifact, same card rules.

The workflow may call these once at the end of section assembly; the owner still has to accept the card.

## History, restore, export, delete (US2, PR4)

| Action                   | Input                                                                              | Output                                    | Notes                                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `listChapterHistory`     | `{ bookId: string; chapterId: string }`                                            | 011 version list (date, origin, summary)  | Reads the chapter's artifact; empty if none                                                                     |
| `compareChapterVersions` | `{ bookId: string; chapterId: string; leftVersion: number; rightVersion: number }` | 011 `ArtifactVersionDiffDTO`              | Delegates to `compareArtifactVersions`                                                                          |
| `restoreChapterVersion`  | `{ bookId: string; chapterId: string; version: number; summary?: string }`         | `{ artifactId: string; version: number }` | Delegates to `restoreArtifactVersion` (`origin: 'restore'`); supersedes pending proposals                       |
| `editChapterText`        | `{ bookId: string; chapterId: string; content: string; summary?: string }`         | `{ artifactId: string; version: number }` | Delegates to `createArtifactTextVersion` (`origin: 'owner_edit'`); chapter must already have an artifact        |
| `deleteBook`             | `{ bookId: string; confirmTitle: string }`                                         | `{ bookId: string }`                      | `confirmTitle` must equal the book title; see data-model deletion; does not delete linked research or knowledge |

Export is the HTTP route in [http-routes.md](./http-routes.md), not a server action that returns the file body.

## Story bible (US3, C-11, Q14, PR5)

| Action                  | Input                                                            | Output                              | Notes                                                                                                             |
| ----------------------- | ---------------------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `listStoryBible`        | `{ bookId: string }`                                             | `{ entries: StoryBibleEntryDTO[] }` | Fiction books only                                                                                                |
| `createStoryBibleEntry` | `{ bookId: string; kind; name; body; sourcePersonaId?: string }` | `StoryBibleEntryDTO`                | Owner-created v1 (or import snapshot when `sourcePersonaId` is set: copies identity, voice, and values once)      |
| `decideBookProposal`    | (same as above)                                                  | —                                   | Also accepts or rejects `bible_change` proposals; accept writes `story_bible_versions` vN+1. **Needs Q14 review** |

### Built-in bible tool

`propose_bible_change({ entryId, body, summary })` — behind `BOOK_BIBLE_PROPOSALS_REVIEWED`. Writes a `bible_change` proposal. Never mutates the entry until accept.

## Multi-persona scenes (US4, Q14, PR6)

| Action                   | Input                                                         | Output                       | Notes                                                                                                                                   |
| ------------------------ | ------------------------------------------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `assignCharacterPersona` | `{ bookId: string; bibleEntryId: string; personaId: string }` | `BookCharacterAssignmentDTO` | Character entries only; one persona per character, one character per persona in the book                                                |
| `startSceneDraft`        | `{ bookId: string; chapterId: string; instruction?: string }` | `{ runId: string }`          | Starts a book-bound 003 room run with assigned personas; assembles one chapter proposal at the end; behind `BOOK_SCENE_DRAFTS_REVIEWED` |

## Errors

Standard `ActionResult` codes. Never leak Blob paths that are not already on the owner's book, other owners' titles, or raw model/provider errors. Stale revisions return `conflict` with a message that the chapter has changed since the draft started.
