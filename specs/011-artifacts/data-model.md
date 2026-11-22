# Data Model: Artifacts (011)

All tables follow 001's rules (`specs/001-grounded-persona-chat/data-model.md`) and `lib/server/db/schema.ts`:

- `text` ids (UUIDs);
- `owner_id` NOT NULL (`references user.id on delete cascade`) on every owned row, with every repository query filtering by `ownerId` first (C-03, 001 FR-029a);
- `timestamptz` timestamps (`withTimezone: true`);
- additive migrations only (`drizzle/00xx_artifacts.sql`).

> **Migration numbering note**: The highest migration on `main` as of `#163` (`49d3d96`) is `drizzle/0018_room_runs.sql` (003 PR1). Because spec 003 is actively in progress by Claude Code (PR2–PR6) and may claim `0019+` if any schema additions are needed, 011's migration number (`00xx_artifacts.sql`) MUST be generated and assigned at implementation time against the then-current `main`.

## Enums (new)

| Enum                       | Values                                                                                                                           |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `artifact_type`            | `markdown` · `pdf` · `write_tool_file` · `research_brief` · `book_chapter`                                                       |
| `artifact_origin`          | `chat` · `research_run` · `book_chapter` · `upload` · `owner_edit` · `skill_run` (reserved for 013, roadmap Q19)                 |
| `artifact_version_origin`  | `persona_proposal` · `owner_save` · `owner_upload` · `owner_edit` · `research_brief` · `book_chapter` · `write_tool` · `restore` |
| `artifact_proposal_action` | `create` · `revise`                                                                                                              |
| `artifact_proposal_status` | `proposed` · `approved` · `declined`                                                                                             |
| `artifact_notion_origin`   | `owner` · `persona_proposal`                                                                                                     |
| `artifact_notion_status`   | `proposed` · `prepared` · `creating` · `created` · `failed` · `declined`                                                         |

_Note on reserved `skill_run` (013, roadmap Q19)_: Spec 013 is planned on `main` (roadmap PR #164, merged). Q19 remains a roadmap open question, decided when 013 is specced. 011 includes `skill_run` in `artifact_origin` and nullable skill metadata on `artifacts` so 013 can adopt them later. There is no foreign key to a skill-run table, 011 does not populate these fields, and 011 has no runtime dependency on 013. If used later, skill-run files still enter Artifacts only via proposal tools or "Save to Artifacts".

## Entities

### `artifacts`

The durable metadata record for one artifact.

| Field             | Type              | Rules                                                                                                                                              |
| ----------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`              | `text` PK         | UUID; also the screen URL `/artifacts/{id}`                                                                                                        |
| `owner_id`        | `text` NOT NULL   | FK → `user` ON DELETE CASCADE                                                                                                                      |
| `persona_id`      | `text` NOT NULL   | FK → `personas` ON DELETE CASCADE                                                                                                                  |
| `type`            | `artifact_type`   | `markdown`, `pdf`, `write_tool_file`, `research_brief`, or `book_chapter`                                                                          |
| `origin`          | `artifact_origin` | NOT NULL; `chat`, `research_run`, `book_chapter`, `upload`, `owner_edit`, or reserved `skill_run`                                                  |
| `title`           | `text` NOT NULL   | CHECK `char_length(btrim(title)) between 1 and 200`                                                                                                |
| `current_version` | `integer`         | NOT NULL, default `1`; CHECK `current_version >= 1`                                                                                                |
| `run_id`          | `text` NULL       | FK → `runs` ON DELETE SET NULL (007 brief hook; survives run deletion as a snapshot)                                                               |
| `origin_ref`      | `text` NULL       | optional reference (e.g., `messageId`, `toolCallId`, or future 008 `chapterId`)                                                                    |
| `skill_run_id`    | `text` NULL       | Reserved for 013 (roadmap Q19). No FK. MUST be NULL unless `origin = 'skill_run'`. 011 MUST NOT populate this field.                               |
| `skill_name`      | `text` NULL       | Reserved for 013. CHECK `skill_name is null or char_length(btrim(skill_name)) between 1 and 200`. MUST be NULL unless `origin = 'skill_run'`.      |
| `skill_version`   | `text` NULL       | Reserved for 013. CHECK `skill_version is null or char_length(btrim(skill_version)) between 1 and 64`. MUST be NULL unless `origin = 'skill_run'`. |
| `created_at`      | `timestamptz`     | NOT NULL, default `now()`                                                                                                                          |
| `updated_at`      | `timestamptz`     | NOT NULL, default `now()`                                                                                                                          |

Indexes:

- `artifacts_owner_updated_idx` on `(owner_id, updated_at DESC)` — default Artifacts list.
- `artifacts_owner_persona_type_idx` on `(owner_id, persona_id, type, updated_at DESC)` — filtered list.
- `artifacts_run_uq` UNIQUE partial index on `(owner_id, run_id) WHERE run_id IS NOT NULL` — prevents duplicate links for the same 007 research run.
- CHECK `origin = 'skill_run' OR (skill_run_id IS NULL AND skill_name IS NULL AND skill_version IS NULL)` — reserved skill metadata may be set only when `origin` is `skill_run`.

### `artifact_versions`

Immutable snapshots of each version (`v1`, `v2`, ...).

| Field         | Type                      | Rules                                                                                        |
| ------------- | ------------------------- | -------------------------------------------------------------------------------------------- |
| `id`          | `text` PK                 | UUID                                                                                         |
| `owner_id`    | `text` NOT NULL           | FK → `user` ON DELETE CASCADE                                                                |
| `artifact_id` | `text` NOT NULL           | FK → `artifacts` ON DELETE CASCADE                                                           |
| `version`     | `integer` NOT NULL        | `1, 2, ...`; CHECK `version >= 1`; UNIQUE `(artifact_id, version)`                           |
| `origin`      | `artifact_version_origin` | how this version was created                                                                 |
| `summary`     | `text` NULL               | optional short note / change summary; CHECK `summary is null or char_length(summary) <= 500` |
| `filename`    | `text` NOT NULL           | sanitized safe filename for download; CHECK `char_length(filename) between 1 and 200`        |
| `mime_type`   | `text` NOT NULL           | e.g., `text/markdown`, `text/plain`, `application/pdf`, `application/octet-stream`           |
| `blob_path`   | `text` NOT NULL           | private Blob path: `artifacts/{ownerId}/{artifactId}/v{version}-{safeName}`                  |
| `byte_size`   | `integer` NOT NULL        | CHECK `byte_size >= 0`                                                                       |
| `sha256`      | `text` NOT NULL           | 64-char hex SHA-256 of stored bytes                                                          |
| `model`       | `text` NULL               | model identifier if persona-generated                                                        |
| `created_at`  | `timestamptz`             | NOT NULL, default `now()`                                                                    |

Indexes:

- `artifact_versions_artifact_version_uq` UNIQUE on `(artifact_id, version)`.
- `artifact_versions_owner_idx` on `(owner_id, artifact_id)`.

### `artifact_citations`

Snapshot citations for one artifact version, mirroring 001 `citations` and 007 `research_citations` so citations keep resolving even if the originating knowledge source, conversation, or research run is removed (Constitution III, SC-003).

| Field                 | Type            | Rules                                                                      |
| --------------------- | --------------- | -------------------------------------------------------------------------- |
| `id`                  | `text` PK       | UUID                                                                       |
| `owner_id`            | `text` NOT NULL | FK → `user` ON DELETE CASCADE                                              |
| `artifact_version_id` | `text` NOT NULL | FK → `artifact_versions` ON DELETE CASCADE                                 |
| `n`                   | `text` NOT NULL | marker label (`1`, `2`, `T1`, ...); UNIQUE `(artifact_version_id, n)`      |
| `kind`                | `citation_kind` | reuses 001 enum: `passage` or `tool_result`                                |
| `source_id`           | `text` NULL     | FK → `knowledge_sources` ON DELETE SET NULL                                |
| `source_version`      | `integer` NULL  | version of the knowledge source at capture time                            |
| `tool_call_id`        | `text` NULL     | FK → `tool_calls` ON DELETE SET NULL                                       |
| `source_title`        | `text` NOT NULL | captured title                                                             |
| `source_kind`         | `text` NOT NULL | `pdf`, `text`, `markdown`, `url`, `drive`, `tool`, `web` (007 page)        |
| `source_link`         | `text` NULL     | optional validated `https://` link (e.g., 007 page URL or Drive `viewUrl`) |
| `location`            | `text` NOT NULL | default `""` (e.g., `p. 4`, character offset)                              |
| `passage`             | `text` NOT NULL | captured verbatim passage or tool snippet                                  |
| `context_before`      | `text` NOT NULL | default `""`; CHECK `char_length(context_before) <= 600`                   |
| `context_after`       | `text` NOT NULL | default `""`; CHECK `char_length(context_after) <= 600`                    |

Indexes:

- `artifact_citations_version_n_uq` UNIQUE on `(artifact_version_id, n)`.
- `artifact_citations_owner_idx` on `(owner_id, artifact_version_id)`.

### `artifact_proposals`

Pending, approved, or declined persona-initiated artifact creations or revisions (`propose_artifact` / `propose_artifact_revision`). Nothing reaches `artifacts` or `artifact_versions` until the owner explicitly approves the proposal card (C-11, Constitution IV).

| Field                 | Type                       | Rules                                                                                                                                                    |
| --------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                  | `text` PK                  | UUID                                                                                                                                                     |
| `owner_id`            | `text` NOT NULL            | FK → `user` ON DELETE CASCADE                                                                                                                            |
| `persona_id`          | `text` NOT NULL            | FK → `personas` ON DELETE CASCADE                                                                                                                        |
| `conversation_id`     | `text` NOT NULL            | FK → `conversations` ON DELETE CASCADE                                                                                                                   |
| `message_id`          | `text` NOT NULL            | assistant message ID carrying the proposal card                                                                                                          |
| `action`              | `artifact_proposal_action` | `create` or `revise`                                                                                                                                     |
| `target_artifact_id`  | `text` NULL                | FK → `artifacts` ON DELETE CASCADE; CHECK `(action = 'create' and target_artifact_id is null) or (action = 'revise' and target_artifact_id is not null)` |
| `base_version`        | `integer` NULL             | for `revise`: the version the persona drafted against (detects concurrent version bumps)                                                                 |
| `type`                | `artifact_type`            | `markdown`, `write_tool_file`, `book_chapter`, etc.                                                                                                      |
| `title`               | `text` NOT NULL            | CHECK `char_length(btrim(title)) between 1 and 200`                                                                                                      |
| `summary`             | `text` NULL                | optional short summary                                                                                                                                   |
| `mime_type`           | `text` NOT NULL            | e.g., `text/markdown`, `text/plain`                                                                                                                      |
| `content_blob_path`   | `text` NOT NULL            | private Blob path: `artifact-proposals/{ownerId}/{id}.txt`                                                                                               |
| `content_hash`        | `text` NOT NULL            | SHA-256 of proposed content (verified on approve)                                                                                                        |
| `byte_size`           | `integer` NOT NULL         |                                                                                                                                                          |
| `citations_snapshot`  | `jsonb` NOT NULL           | default `[]`; pre-built citation entries captured at proposal time from the turn's passages/tool results                                                 |
| `status`              | `artifact_proposal_status` | default `proposed`                                                                                                                                       |
| `created_artifact_id` | `text` NULL                | FK → `artifacts` ON DELETE SET NULL; populated when approved                                                                                             |
| `created_version`     | `integer` NULL             | populated when approved                                                                                                                                  |
| `decided_at`          | `timestamptz` NULL         | CHECK `status = 'proposed' or decided_at is not null`                                                                                                    |
| `created_at`          | `timestamptz`              | NOT NULL, default `now()`                                                                                                                                |

**State transitions** (at-most-once conditional claim):

```
proposed ──approve──▶ approved   (UPDATE ... WHERE status = 'proposed'; verifies sha256; creates artifact/version in same tx)
proposed ──decline──▶ declined   (terminal)
```

### `artifact_notion_exports`

One approved creation of a new Notion page from an artifact (US5, C-11, Q12). Mirrors `drive_document_creations` (`lib/server/db/schema.ts`).

| Field               | Type                     | Rules                                                                                                |
| ------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------- |
| `id`                | `text` PK                | UUID                                                                                                 |
| `owner_id`          | `text` NOT NULL          | FK → `user` ON DELETE CASCADE                                                                        |
| `persona_id`        | `text` NOT NULL          | FK → `personas` ON DELETE CASCADE                                                                    |
| `artifact_id`       | `text` NULL              | FK → `artifacts` ON DELETE SET NULL                                                                  |
| `artifact_version`  | `integer` NULL           | version exported                                                                                     |
| `tool_source_id`    | `text` NULL              | FK → `tool_sources` ON DELETE SET NULL                                                               |
| `origin`            | `artifact_notion_origin` | `owner` or `persona_proposal`                                                                        |
| `origin_ref`        | `text` NULL              | `message_id` for `persona_proposal`, or `artifact_id`                                                |
| `title`             | `text` NOT NULL          | CHECK `char_length(btrim(title)) between 1 and 200`                                                  |
| `parent_id`         | `text` NULL              | Notion parent page/database/teamspace ID chosen by owner; NULL = workspace private page (if allowed) |
| `parent_title`      | `text` NULL              | human-readable parent label shown on confirmation card                                               |
| `content_blob_path` | `text` NOT NULL          | exact Markdown sent to Notion (including Sources section): `notion-exports/{ownerId}/{id}.md`        |
| `content_hash`      | `text` NOT NULL          | SHA-256 of stored content (verified before `notion-create-pages` call)                               |
| `status`            | `artifact_notion_status` | `proposed`, `prepared`, `creating`, `created`, `failed`, or `declined`                               |
| `approved_at`       | `timestamptz` NULL       | owner's confirmation timestamp                                                                       |
| `created_page_id`   | `text` NULL              | returned by `notion-create-pages`                                                                    |
| `created_page_url`  | `text` NULL              | CHECK `created_page_url is null or created_page_url like 'https://%'`                                |
| `error`             | `text` NULL              | sanitized failure message (no tokens/raw bodies)                                                     |
| `created_at`        | `timestamptz`            | NOT NULL, default `now()`                                                                            |

**State transitions**:

```
proposed ──approve──▶ prepared ──confirm──▶ creating ──success──▶ created
    │                                           │
    └──decline──▶ declined                      └──error──▶ failed (terminal; never auto-retried)
```

## Rate-Limit Constraint Update

Extend `rate_limit_counters_action` CHECK in `lib/server/db/schema.ts` to include `'artifact_upload'`:

```sql
action in (
  'chat_reply', 'tool_execution', 'source_ingest', 'oauth_sign_in',
  'scheduled_run', 'schedule_proposal', 'webhook_test', 'drive_check',
  'research_run', 'artifact_upload'
)
```

Save to Notion calls charge `'tool_execution'`, matching 006 Save to Drive.

## Real Deletion & Persona Cascade (009 FR-013, D3)

1. **`deleteArtifact`**: In one transaction, reads all `artifact_versions.blob_path`, `artifact_proposals.content_blob_path` (where `target_artifact_id = id` or `created_artifact_id = id`), and `artifact_notion_exports.content_blob_path` (where `artifact_id = id`), inserts them into `pending_file_deletions`, and deletes the `artifacts` row (cascading `artifact_versions` and `artifact_citations`). After commit, calls `drainPendingFileDeletions(db, ownerId)`.
2. **`deletePersonaRow` (`lib/server/repos/personas.ts`)**: Extended inside its transaction to also collect `artifact_versions.blob_path`, `artifact_proposals.content_blob_path`, and `artifact_notion_exports.content_blob_path` for `persona_id` into `pending_file_deletions` before deleting the `personas` row.

## Hooks for 007, 008, and 013

| Spec                                                               | Integration                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **007 Research runs**                                              | `saveResearchBriefAsArtifact(runId)` links `artifacts.run_id` → `runs.id` (unique per `(owner_id, run_id)`), snapshots `# {question}\n\n{brief.text}` into `artifact_versions`, and copies `research_citations` into `artifact_citations`. Deleting the run sets `artifacts.run_id = NULL` while preserving the snapshot.                                                              |
| **008 Book writing**                                               | 008 can insert/append accepted chapter drafts and revisions directly into `artifacts` (`type = 'book_chapter'`, `origin_ref = chapterId`) and `artifact_versions` (`origin = 'book_chapter'`) with `artifact_citations`, using `lib/server/artifacts/service.ts` without modifying 011 tables.                                                                                         |
| **013 Sandboxed skills** _(roadmap Q19; #164 merged, 013 planned)_ | Reserved `artifacts.origin = 'skill_run'` plus nullable `skill_run_id`, `skill_name`, and `skill_version` (no FK). `artifact_versions` already stores arbitrary `mime_type`, `filename`, `byte_size`, `sha256`, and `blob_path`. 011 does not implement skill runs or populate these fields. If 013 later uses them, files still enter only via proposal tools or "Save to Artifacts". |
