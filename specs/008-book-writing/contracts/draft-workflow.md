# Draft workflow: Book Writing (008)

Chapter drafting reuses the 007/003 run engine (`workflow` 5.3.0, World per environment: Vercel World on Vercel, Postgres World self-hosted, Local World in dev and tests).

## Start

`startChapterDraft` inserts:

1. a `runs` row (`kind = 'book_draft'`, `status = 'queued'`, `persona_id = books.author_persona_id`);
2. a `book_drafts` row (`book_id`, `chapter_id`, `instruction`, `base_version` from the chapter artifact or null);
3. starts the workflow and stores `workflow_run_id` on `runs` (never sent to the client).

Refuses with `conflict` if another `book_drafts.draft_status` for that chapter is `queued` or `running`.

## Steps

The workflow is resumable and idempotent:

1. Load the book, chapter outline note, audience note, author persona (current voice and boundaries), and linked material (skip `removed` rows; prefer a 011 brief artifact when present).
2. For fiction, load the current story bible.
3. Draft the chapter in sections if the planned text would exceed one model reply. Each section is written to `book_draft_sections` (Blob + sha256) before the next section starts, so a restart does not lose finished sections.
4. Assemble sections, build citations (nonfiction) or run the continuity pass (fiction), and attach gap marks where material is missing.
5. Call `propose_chapter_draft` or `propose_chapter_revision` **once** with the assembled text. The run becomes `complete`. The manuscript still does not change until the owner accepts the card.
6. If `stop_requested` is set, finish the current section if it has already been persisted, mark the run `stopped`, and do **not** write a proposal unless `keep_partial` is later set by the owner (FR-013). If the run is still running 60 s after the first Stop, cancel it through the World (007 R9).

## Tools available inside the run

The author persona is given no general web-search tool in v1 (research R5). It may read the book's material through built-in, read-only helpers. Write tools other than the chapter proposal tools are not offered. Proposal tools are absent while `BOOK_CHAPTER_PROPOSALS_REVIEWED` is false.

## US4 scene drafts

`startSceneDraft` starts a 003 room run bound to the book and chapter. Assigned character personas produce their own lines; a closing assembly step writes one `book_proposals` row. Approvals during the room run follow 003 (`ROOM_RUN_APPROVALS_REVIEWED`). The chapter still changes only when the owner accepts the book proposal (`BOOK_SCENE_DRAFTS_REVIEWED`).

## Restart and streaming

Postgres is the source of truth for the book page. The workflow stream carries live section updates only. After a deploy or browser close, `getChapterDraft` and `getBook` show persisted sections and any waiting proposal.
