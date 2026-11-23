# Data Model: Book Writing (008)

All tables follow 001's rules (`specs/001-grounded-persona-chat/data-model.md`) and `lib/server/db/schema.ts`:

- `text` ids (UUIDs);
- `owner_id` NOT NULL (`references user.id on delete cascade`) on every owned row, with every repository query filtering by `ownerId` first (C-03, 001 FR-029a);
- `timestamptz` timestamps (`withTimezone: true`);
- additive migrations only (`drizzle/00xx_books.sql`, number assigned at implementation time).

Chapter _text_ is not stored in a new versions table. Accepted text, citations, and version history use 011's `artifacts` / `artifact_versions` / `artifact_citations` via `createArtifactVersion` (research R1).

> **Migration numbering note**: The highest migration on `main` as of `#186` (`951001f`) is `drizzle/0020_artifacts.sql`. 011 PR5–PR6 and 013 may claim later numbers. Assign 008's migration against then-current `main`.

## Enums (new or extended)

| Enum                          | Values                                                                                                                                                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `run_kind` (extend)           | existing `research` · `room`; add `book_draft`                                                                                                                                                         |
| `book_kind`                   | `nonfiction` · `fiction`                                                                                                                                                                               |
| `book_status`                 | `outline` · `drafting` · `complete`                                                                                                                                                                    |
| `book_material_kind`          | `research_run` · `knowledge_source`                                                                                                                                                                    |
| `book_chapter_version_origin` | `draft` · `revision` · `owner_edit` · `restore` (recorded on the proposal and copied into the 011 version `summary` / mapped to `artifact_version_origin`: `book_chapter`, `owner_edit`, or `restore`) |
| `book_proposal_kind`          | `chapter_draft` · `chapter_revision` · `bible_change`                                                                                                                                                  |
| `book_proposal_status`        | `proposed` · `accepted` · `rejected` · `superseded`                                                                                                                                                    |
| `story_bible_entry_kind`      | `character` · `place` · `world_rule` · `plot`                                                                                                                                                          |

`rate_limit_counters.action` CHECK also accepts `'book_draft'`.

## Entities

### `books`

One manuscript the owner is writing.

| Field               | Type            | Rules                                                                                    |
| ------------------- | --------------- | ---------------------------------------------------------------------------------------- |
| `id`                | `text` PK       | UUID; screen URL `/books/{id}`                                                           |
| `owner_id`          | `text` NOT NULL | FK → `user` ON DELETE CASCADE                                                            |
| `title`             | `text` NOT NULL | CHECK `char_length(btrim(title)) between 1 and 200`                                      |
| `kind`              | `book_kind`     | `nonfiction` or `fiction`                                                                |
| `author_persona_id` | `text` NOT NULL | FK → `personas` ON DELETE RESTRICT (PQ8: refuse persona delete while they author a book) |
| `audience_note`     | `text` NULL     | CHECK `audience_note is null or char_length(audience_note) <= 1000`                      |
| `status`            | `book_status`   | NOT NULL, default `outline`                                                              |
| `created_at`        | `timestamptz`   | NOT NULL, default `now()`                                                                |
| `updated_at`        | `timestamptz`   | NOT NULL, default `now()`                                                                |

Indexes:

- `books_owner_updated_idx` on `(owner_id, updated_at DESC)`.
- `books_owner_author_idx` on `(owner_id, author_persona_id)`.

### `book_materials`

A link from a book to a research run or a knowledge source. Linking does not copy the target (FR-002).

| Field                 | Type                 | Rules                                                                                                                                                                                                        |
| --------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`                  | `text` PK            | UUID                                                                                                                                                                                                         |
| `owner_id`            | `text` NOT NULL      | FK → `user` ON DELETE CASCADE                                                                                                                                                                                |
| `book_id`             | `text` NOT NULL      | FK → `books` ON DELETE CASCADE                                                                                                                                                                               |
| `kind`                | `book_material_kind` | `research_run` or `knowledge_source`                                                                                                                                                                         |
| `research_run_id`     | `text` NULL          | FK → `runs` ON DELETE SET NULL; CHECK `kind = 'research_run' OR research_run_id IS NULL`; when `kind = 'research_run'` and the run still exists, it MUST be `runs.kind = 'research'` and the same `owner_id` |
| `knowledge_source_id` | `text` NULL          | FK → `knowledge_sources` ON DELETE SET NULL; CHECK `kind = 'knowledge_source' OR knowledge_source_id IS NULL`; when set, the source MUST belong to this `owner_id` (any of the owner's personas)             |
| `label`               | `text` NOT NULL      | snapshot of the run question or source title at link time; CHECK `char_length(btrim(label)) between 1 and 200`                                                                                               |
| `removed`             | `boolean`            | NOT NULL, default `false`; set true when the target is deleted (`SET NULL`) or the owner unlinks                                                                                                             |
| `created_at`          | `timestamptz`        | NOT NULL, default `now()`                                                                                                                                                                                    |

Indexes:

- `book_materials_book_idx` on `(owner_id, book_id, created_at)`.
- `book_materials_run_uq` UNIQUE partial on `(book_id, research_run_id) WHERE research_run_id IS NOT NULL`.
- `book_materials_source_uq` UNIQUE partial on `(book_id, knowledge_source_id) WHERE knowledge_source_id IS NOT NULL`.
- CHECK `(kind = 'research_run' AND knowledge_source_id IS NULL) OR (kind = 'knowledge_source' AND research_run_id IS NULL)`.

### `book_chapters`

One row per outlined chapter. The current manuscript text, if any, is the 011 artifact at `artifact_id`.

| Field          | Type               | Rules                                                                                                                                                                                                 |
| -------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`           | `text` PK          | UUID; screen URL `/books/{bookId}/chapters/{id}`                                                                                                                                                      |
| `owner_id`     | `text` NOT NULL    | FK → `user` ON DELETE CASCADE                                                                                                                                                                         |
| `book_id`      | `text` NOT NULL    | FK → `books` ON DELETE CASCADE                                                                                                                                                                        |
| `position`     | `integer` NOT NULL | CHECK `position >= 1`; UNIQUE `(book_id, position)` — reorder by rewriting positions in one transaction                                                                                               |
| `title`        | `text` NOT NULL    | CHECK `char_length(btrim(title)) between 1 and 200`                                                                                                                                                   |
| `outline_note` | `text` NULL        | CHECK `outline_note is null or char_length(outline_note) <= 2000`                                                                                                                                     |
| `artifact_id`  | `text` NULL        | FK → `artifacts` ON DELETE SET NULL; set on first accepted draft; the artifact MUST be `type = 'book_chapter'`, same `owner_id`, `persona_id = books.author_persona_id`, and `origin_ref = 'chapter:' |     | book_chapters.id` |
| `created_at`   | `timestamptz`      | NOT NULL, default `now()`                                                                                                                                                                             |
| `updated_at`   | `timestamptz`      | NOT NULL, default `now()`                                                                                                                                                                             |

Indexes:

- `book_chapters_book_position_uq` UNIQUE on `(book_id, position)`.
- `book_chapters_artifact_uq` UNIQUE partial on `(artifact_id) WHERE artifact_id IS NOT NULL`.

### `book_drafts`

Child of a shared `runs` row with `kind = 'book_draft'`. One active draft per chapter (partial unique index).

| Field          | Type            | Rules                                                                                                                    |
| -------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `run_id`       | `text` PK       | FK → `runs` ON DELETE CASCADE; the parent row MUST have `kind = 'book_draft'` and `persona_id = books.author_persona_id` |
| `owner_id`     | `text` NOT NULL | FK → `user` ON DELETE CASCADE                                                                                            |
| `book_id`      | `text` NOT NULL | FK → `books` ON DELETE CASCADE                                                                                           |
| `chapter_id`   | `text` NOT NULL | FK → `book_chapters` ON DELETE CASCADE                                                                                   |
| `instruction`  | `text` NULL     | owner note for this draft or revision; CHECK `instruction is null or char_length(instruction) <= 2000`                   |
| `base_version` | `integer` NULL  | artifact version the draft started from; NULL if the chapter had no artifact; used for the stale-base check on accept    |
| `keep_partial` | `boolean`       | NOT NULL, default `false`; set only by the owner's keep-partial action after a stop                                      |
| `created_at`   | `timestamptz`   | NOT NULL, default `now()`                                                                                                |

Indexes:

- `book_drafts_active_chapter_uq` UNIQUE partial on `(chapter_id)` WHERE the parent `runs.status` is `queued` or `running` (implemented as a unique index on an `active` flag, or a status copy; see implementation note below).
- `book_drafts_book_idx` on `(owner_id, book_id, created_at DESC)`.

Implementation note: Postgres unique partial indexes cannot join to `runs`. Store a copied `draft_status` (`queued` · `running` · `complete` · `stopped` · `failed`) on `book_drafts`, kept in the same transaction as `runs.status`, and use `UNIQUE (chapter_id) WHERE draft_status IN ('queued', 'running')`.

**State transitions** (parent `runs.status`, same as 007):

```
queued ──(workflow starts)──▶ running ──(proposal written)──▶ complete
                                 │ ──(stop_requested; no proposal unless keep_partial)──▶ stopped
                                 │ ──(fatal error)──▶ failed
queued ──(start() fails)──▶ failed
```

### `book_draft_sections`

Assembled pieces of a long draft. Not a chapter version.

| Field        | Type               | Rules                                                           |
| ------------ | ------------------ | --------------------------------------------------------------- |
| `id`         | `text` PK          | UUID                                                            |
| `owner_id`   | `text` NOT NULL    | FK → `user` ON DELETE CASCADE                                   |
| `run_id`     | `text` NOT NULL    | FK → `book_drafts` ON DELETE CASCADE                            |
| `position`   | `integer` NOT NULL | CHECK `position >= 1`; UNIQUE `(run_id, position)`              |
| `blob_path`  | `text` NOT NULL    | `books/{ownerId}/{bookId}/drafts/{runId}/section-{position}.md` |
| `byte_size`  | `integer` NOT NULL | CHECK `byte_size >= 0`                                          |
| `sha256`     | `text` NOT NULL    | 64-char hex SHA-256                                             |
| `created_at` | `timestamptz`      | NOT NULL, default `now()`                                       |

### `book_proposals`

A proposed chapter version or bible change waiting for a decision (FR-005, FR-008).

| Field               | Type                               | Rules                                                                                                                                 |
| ------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                | `text` PK                          | UUID                                                                                                                                  |
| `owner_id`          | `text` NOT NULL                    | FK → `user` ON DELETE CASCADE                                                                                                         |
| `book_id`           | `text` NOT NULL                    | FK → `books` ON DELETE CASCADE                                                                                                        |
| `chapter_id`        | `text` NULL                        | FK → `book_chapters` ON DELETE CASCADE; required when `kind` is `chapter_draft` or `chapter_revision`                                 |
| `run_id`            | `text` NULL                        | FK → `book_drafts` ON DELETE SET NULL; the draft that produced a chapter proposal                                                     |
| `kind`              | `book_proposal_kind`               | `chapter_draft`, `chapter_revision`, or `bible_change`                                                                                |
| `status`            | `book_proposal_status`             | default `proposed`                                                                                                                    |
| `base_version`      | `integer` NULL                     | required for `chapter_revision`; must match the chapter artifact's `current_version` at accept time or the accept is refused as stale |
| `content_blob_path` | `text` NULL                        | proposed Markdown for a chapter proposal                                                                                              |
| `sha256`            | `text` NOT NULL                    | 64-char hex of the proposed payload (chapter text or bible patch)                                                                     |
| `summary`           | `text` NULL                        | change summary shown on the card and stored on the 011 version; CHECK `summary is null or char_length(summary) <= 500`                |
| `origin`            | `book_chapter_version_origin` NULL | `draft`, `revision`, or (after accept of a keep-partial) `draft`; owner edit and restore do not use this table                        |
| `bible_entry_id`    | `text` NULL                        | FK → `story_bible_entries` ON DELETE CASCADE; required for `bible_change`                                                             |
| `bible_payload`     | `jsonb` NULL                       | proposed entry fields for a bible change                                                                                              |
| `created_at`        | `timestamptz`                      | NOT NULL, default `now()`                                                                                                             |
| `decided_at`        | `timestamptz` NULL                 | set when accepted, rejected, or superseded                                                                                            |

Indexes:

- `book_proposals_book_status_idx` on `(owner_id, book_id, status, created_at DESC)`.
- CHECK chapter kinds have `chapter_id` and `content_blob_path`; bible kinds have `bible_entry_id` and `bible_payload`.

**State transitions**

```
proposed ──(owner accepts)──▶ accepted
        ──(owner rejects)──▶ rejected
        ──(newer accept, owner edit, or restore on the same chapter/entry)──▶ superseded
```

Terminal statuses never change again. Accept uses `UPDATE … WHERE status = 'proposed'` (BW10).

### `book_proposal_citations`

Citations snapshotted on a chapter proposal, copied to `artifact_citations` on accept. Same columns as 011 `artifact_citations` / 007 `research_citations` (n, kind, source title, source kind, source link, location, passage, context before/after, optional source id). Keyed to `book_proposal_id` ON DELETE CASCADE. A citation MUST resolve to linked book material (or the label of a removed material row, marked removed).

### `book_gap_marks`

A topic or claim in a nonfiction proposal that the material does not cover (FR-006).

| Field         | Type            | Rules                                           |
| ------------- | --------------- | ----------------------------------------------- |
| `id`          | `text` PK       | UUID                                            |
| `owner_id`    | `text` NOT NULL | FK → `user` ON DELETE CASCADE                   |
| `proposal_id` | `text` NOT NULL | FK → `book_proposals` ON DELETE CASCADE         |
| `passage`     | `text` NOT NULL | CHECK `char_length(passage) between 1 and 2000` |
| `reason`      | `text` NOT NULL | CHECK `char_length(reason) between 1 and 500`   |

### `story_bible_entries` and `story_bible_versions`

Versioned bible records for a fiction book (FR-007, FR-008).

`story_bible_entries`:

| Field                      | Type                     | Rules                                                                                                 |
| -------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------- |
| `id`                       | `text` PK                | UUID                                                                                                  |
| `owner_id`                 | `text` NOT NULL          | FK → `user` ON DELETE CASCADE                                                                         |
| `book_id`                  | `text` NOT NULL          | FK → `books` ON DELETE CASCADE                                                                        |
| `kind`                     | `story_bible_entry_kind` | `character`, `place`, `world_rule`, or `plot`                                                         |
| `name`                     | `text` NOT NULL          | CHECK `char_length(btrim(name)) between 1 and 200`                                                    |
| `source_persona_id`        | `text` NULL              | FK → `personas` ON DELETE SET NULL; only for `kind = 'character'`; snapshot was taken at import (PQ6) |
| `current_version`          | `integer`                | NOT NULL, default `1`; CHECK `current_version >= 1`                                                   |
| `created_at`, `updated_at` | `timestamptz`            | NOT NULL, default `now()`                                                                             |

`story_bible_versions` (immutable):

| Field        | Type               | Rules                                                                                       |
| ------------ | ------------------ | ------------------------------------------------------------------------------------------- |
| `id`         | `text` PK          | UUID                                                                                        |
| `owner_id`   | `text` NOT NULL    | FK → `user` ON DELETE CASCADE                                                               |
| `entry_id`   | `text` NOT NULL    | FK → `story_bible_entries` ON DELETE CASCADE                                                |
| `version`    | `integer` NOT NULL | CHECK `version >= 1`; UNIQUE `(entry_id, version)`                                          |
| `body`       | `text` NOT NULL    | identity, voice, values, traits, or rule text; CHECK `char_length(body) between 1 and 8000` |
| `summary`    | `text` NULL        | CHECK `summary is null or char_length(summary) <= 500`                                      |
| `created_at` | `timestamptz`      | NOT NULL, default `now()`                                                                   |

The first version may be written when the owner creates the entry (owner edit) or when they accept an import snapshot. Later changes go through `book_proposals` (`bible_change`) except when the owner edits the bible themselves (still a new version, attributed as owner edit).

### `continuity_flags`

A passage in a fiction chapter proposal that contradicts a bible entry (FR-007).

| Field            | Type               | Rules                                               |
| ---------------- | ------------------ | --------------------------------------------------- |
| `id`             | `text` PK          | UUID                                                |
| `owner_id`       | `text` NOT NULL    | FK → `user` ON DELETE CASCADE                       |
| `proposal_id`    | `text` NOT NULL    | FK → `book_proposals` ON DELETE CASCADE             |
| `bible_entry_id` | `text` NOT NULL    | FK → `story_bible_entries` ON DELETE CASCADE        |
| `bible_version`  | `integer` NOT NULL | the entry version compared against                  |
| `passage`        | `text` NOT NULL    | CHECK `char_length(passage) between 1 and 2000`     |
| `explanation`    | `text` NOT NULL    | CHECK `char_length(explanation) between 1 and 1000` |

A flag MUST include `bible_entry_id` (PQ9). Flags are display-only on the proposal; they do not change the bible or the chapter until the owner acts.

### `book_character_assignments` (US4)

Assigns a bible character to a persona for dialogue drafting.

| Field            | Type            | Rules                                                                      |
| ---------------- | --------------- | -------------------------------------------------------------------------- |
| `id`             | `text` PK       | UUID                                                                       |
| `owner_id`       | `text` NOT NULL | FK → `user` ON DELETE CASCADE                                              |
| `book_id`        | `text` NOT NULL | FK → `books` ON DELETE CASCADE                                             |
| `bible_entry_id` | `text` NOT NULL | FK → `story_bible_entries` ON DELETE CASCADE; MUST be `kind = 'character'` |
| `persona_id`     | `text` NOT NULL | FK → `personas` ON DELETE CASCADE; MUST belong to this `owner_id`          |
| `created_at`     | `timestamptz`   | NOT NULL, default `now()`                                                  |

UNIQUE `(bible_entry_id)` and UNIQUE `(book_id, persona_id)` so one persona is not assigned two characters in the same book.

A US4 scene draft stores the 003 `room_runs.run_id` on `book_drafts` as optional `room_run_id` (FK → `room_runs` ON DELETE SET NULL), added in PR6.

## 011 hook (no 011 schema changes)

On first accepted chapter draft:

- `createArtifactVersion` with `type = 'book_chapter'`, `origin = 'book_chapter'`, `originRef = 'chapter:' + chapterId`, `personaId = authorPersonaId`, `title = chapter title`, `content = proposed Markdown`, `versionOrigin = 'book_chapter'`, `summary` from the proposal, `citations` from `book_proposal_citations`.
- Set `book_chapters.artifact_id`.

On later accepted revisions, owner edits, or restores: append a version to that artifact (`book_chapter`, `owner_edit`, or `restore`).

## Deletion

1. **`deleteBook`**: the owner types the book title. In one transaction, collect Blob paths from chapter artifacts (via 011 helpers), `book_draft_sections`, and `book_proposals.content_blob_path`, insert them into `pending_file_deletions`, delete the chapter artifacts, and delete the `books` row (cascading chapters, materials, drafts, proposals, bible). Do **not** delete linked `runs` (007) or `knowledge_sources`. Drain after commit (009 D3).
2. **`deletePersonaRow`**: if the persona is `author_persona_id` on any book, refuse with a message naming the book (RESTRICT). Assigned US4 personas use `ON DELETE CASCADE` on the assignment only.
3. Unlinking material or deleting a research run / knowledge source sets the material target to NULL and `removed = true`. Existing chapter citations keep their snapshotted passages.

## Rate limits

`book_draft` is charged when a draft run starts (and section model calls may charge `chat_reply` or a documented equivalent, consistent with 007). Proposal accepts are owner actions and are not a new unauthenticated surface.
