# Data Model: Workspace Knowledge Sources, Google Drive first (006)

All tables follow 001's rules:

- `text` ids (UUIDs);
- `owner_id` on every row, with every repo method filtering by it (FR-016, 001 FR-029a);
- `timestamptz` times;
- additive migrations only.

Drive text goes through 001's knowledge pipeline unchanged. These tables hold only the Drive-specific state (research R5).

## Enum changes

| Enum                               | Change                                                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `knowledge_source_kind`            | add `drive` (its own migration statement: Postgres can't use a new enum value in the same transaction) |
| `rate_limit_counters_action` CHECK | add `drive_check` (as in `drizzle/0008_webhook_test_rate_limit.sql`)                                   |

## New enums

| Enum                    | Values                                                                   |
| ----------------------- | ------------------------------------------------------------------------ |
| `drive_selection_kind`  | `file` · `folder`                                                        |
| `drive_pending_status`  | `pending` · `confirmed` · `declined`                                     |
| `drive_check_trigger`   | `scheduled` · `manual`                                                   |
| `drive_check_outcome`   | `running` · `complete` · `partial` · `paused` · `failed`                 |
| `drive_document_origin` | `reply` · `brief` · `owner_text` · `persona_proposal`                    |
| `drive_document_type`   | `doc` · `sheet` · `text_file`                                            |
| `drive_document_status` | `proposed` · `prepared` · `creating` · `created` · `failed` · `declined` |

## Existing tables used unchanged

- `knowledge_sources`: a Drive source has `kind = 'drive'` and `blob_path` set to its latest text, which satisfies the CHECK `knowledge_sources_origin` as it stands. `title` follows the Drive title. Removal sets `status = 'deleted'` (001: chunks removed, snapshots kept, D4).
- `knowledge_source_versions` and `knowledge_chunks`: each indexed Drive version, as for any source.
- `tool_sources` and `tools`: the persona's Drive tool source and its tools. Their encrypted credentials are the only Drive secret; no new secret column (`SECRET_COLUMNS` unchanged).

## Entities

### `drive_files`

One per Drive knowledge source (1:1).

| Field                    | Type                   | Rules                                                                                                                 |
| ------------------------ | ---------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `source_id`              | `text` PK              | FK → `knowledge_sources` ON DELETE CASCADE                                                                            |
| `owner_id`, `persona_id` | `text` NOT NULL        | `persona_id` FK → `personas` ON DELETE CASCADE                                                                        |
| `tool_source_id`         | `text` NULL            | FK → `tool_sources` ON DELETE SET NULL. NULL pauses checks (FR-011)                                                   |
| `drive_file_id`          | `text` NOT NULL        | Google's file id; unique per `(persona_id, drive_file_id)` (FR-013, US1 scenario 5)                                   |
| `title`                  | `text` NOT NULL        | latest Drive title (renames keep identity)                                                                            |
| `mime_type`              | `text` NOT NULL        | one of the supported types (FR-004)                                                                                   |
| `view_url`               | `text` NOT NULL        | `https://` only; the citation link (FR-006)                                                                           |
| `modified_time`          | `timestamptz` NOT NULL | Drive's `modifiedTime` for the indexed version (research R3)                                                          |
| `last_checked_at`        | `timestamptz` NULL     |                                                                                                                       |
| `removed_reason`         | `text` NULL            | set with the source's `deleted` status: `deleted_or_unshared`, `moved_out`, `trashed`, `unsupported_now`, `too_large` |
| `removed_dismissed`      | `boolean`              | default false; the owner dismissed the removed row in the panel                                                       |

### `drive_selections`

What the owner confirmed for a persona (FR-002).

| Field                    | Type                   | Rules                                                              |
| ------------------------ | ---------------------- | ------------------------------------------------------------------ |
| `id`                     | `text` PK              |                                                                    |
| `owner_id`, `persona_id` | `text` NOT NULL        | FK → `personas` ON DELETE CASCADE                                  |
| `tool_source_id`         | `text` NULL            | FK → `tool_sources` ON DELETE SET NULL                             |
| `kind`                   | `drive_selection_kind` |                                                                    |
| `drive_id`               | `text` NOT NULL        | the file or folder id; unique per `(persona_id, kind, drive_id)`   |
| `title`                  | `text` NOT NULL        |                                                                    |
| `confirmed_at`           | `timestamptz` NOT NULL | the owner's confirmation (SC-002)                                  |
| `cursor`                 | `jsonb` NULL           | folder paging state for a check that ran out of time (research R4) |

Removing a selection removes the memberships it alone held; their sources are removed (FR-013).

### `drive_selection_files`

Which selections include which Drive source (FR-013).

| Field          | Type            | Rules                                     |
| -------------- | --------------- | ----------------------------------------- |
| `selection_id` | `text` NOT NULL | FK → `drive_selections` ON DELETE CASCADE |
| `source_id`    | `text` NOT NULL | FK → `drive_files` ON DELETE CASCADE      |
| `owner_id`     | `text` NOT NULL |                                           |
|                |                 | PK `(selection_id, source_id)`            |

A source whose last membership goes is removed (`removed_reason = 'moved_out'` when a check found it missing from the folder).

### `drive_pending_additions`

New files found in a selected folder (FR-010).

| Field                    | Type                   | Rules                                      |
| ------------------------ | ---------------------- | ------------------------------------------ |
| `id`                     | `text` PK              |                                            |
| `owner_id`, `persona_id` | `text` NOT NULL        |                                            |
| `selection_id`           | `text` NOT NULL        | FK → `drive_selections` ON DELETE CASCADE  |
| `drive_file_id`          | `text` NOT NULL        | unique per `(selection_id, drive_file_id)` |
| `title`, `mime_type`     | `text` NOT NULL        |                                            |
| `modified_time`          | `timestamptz` NOT NULL | when found or last changed                 |
| `status`                 | `drive_pending_status` |                                            |
| `decided_at`             | `timestamptz` NULL     | the owner's decision (SC-002)              |

**Transitions**

```
pending ──confirm──▶ confirmed   (one transaction: claim UPDATE … WHERE status='pending', then the source and membership)
pending ──decline──▶ declined    (keeps modified_time)
declined ──(a check finds a newer modified_time)──▶ pending
```

### `drive_check_settings`

One row per persona that has Drive sources.

| Field           | Type               | Rules                                               |
| --------------- | ------------------ | --------------------------------------------------- |
| `persona_id`    | `text` PK          | FK → `personas` ON DELETE CASCADE                   |
| `owner_id`      | `text` NOT NULL    |                                                     |
| `auto_check`    | `boolean`          | default true (FR-007)                               |
| `next_check_at` | `timestamptz` NULL | NULL when `auto_check` is false                     |
| `lease_until`   | `timestamptz` NULL | set by the claim; an expired lease can be reclaimed |

Index `(next_check_at)` where `auto_check`.

### `drive_checks`

One run of change detection (spec "Drive Check").

| Field                                            | Type                  | Rules                                                                                                             |
| ------------------------------------------------ | --------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `id`                                             | `text` PK             |                                                                                                                   |
| `owner_id`, `persona_id`                         | `text` NOT NULL       |                                                                                                                   |
| `trigger`                                        | `drive_check_trigger` |                                                                                                                   |
| `outcome`                                        | `drive_check_outcome` | `partial` = ran out of time or hit a limit, resumes next time; `paused` = sign-in needed, drift or missing source |
| `started_at`, `finished_at`                      | `timestamptz`         |                                                                                                                   |
| `changed`, `removed`, `added_pending`, `skipped` | `integer`             | default 0                                                                                                         |
| `reason`                                         | `text` NULL           | user-readable, for `paused`, `partial` and `failed`                                                               |

Keep the latest 30 per persona.

### `drive_document_creations`

One approved creation of a new Drive document (US5, research R8).

| Field                                                      | Type                    | Rules                                                                  |
| ---------------------------------------------------------- | ----------------------- | ---------------------------------------------------------------------- |
| `id`                                                       | `text` PK               |                                                                        |
| `owner_id`, `persona_id`                                   | `text` NOT NULL         |                                                                        |
| `tool_source_id`                                           | `text` NULL             | FK → `tool_sources` ON DELETE SET NULL                                 |
| `origin`                                                   | `drive_document_origin` |                                                                        |
| `origin_ref`                                               | `text` NULL             | message id, research run id, or NULL for owner text                    |
| `title`                                                    | `text` NOT NULL         | 1–200 characters; the title shown and confirmed                        |
| `parent_id`                                                | `text` NULL             | the folder shown and confirmed; NULL = My Drive                        |
| `doc_type`                                                 | `drive_document_type`   |                                                                        |
| `content_blob_path`                                        | `text` NOT NULL         | the exact content shown, Sources section included (≤ 001's file limit) |
| `content_hash`                                             | `text` NOT NULL         | sha256 of that content (FR-020)                                        |
| `status`                                                   | `drive_document_status` | see transitions                                                        |
| `approved_at`                                              | `timestamptz` NULL      | the owner's approval (SC-008)                                          |
| `created_file_id`, `created_view_url`, `created_mime_type` | `text` NULL             | set on `created`                                                       |
| `error`                                                    | `text` NULL             | user-readable, on `failed`                                             |
| `created_at`                                               | `timestamptz`           |                                                                        |

**Transitions**

```
proposed ──approve──▶ prepared ──confirm (claim UPDATE … WHERE status='prepared')──▶ creating ──▶ created | failed
proposed ──decline──▶ declined
(owner path starts at prepared)
```

`created`, `failed` and `declined` are terminal. A failed creation is never retried; trying again makes a new record (FR-023).

## Validation summary

| Requirement           | Enforced by                                                                       |
| --------------------- | --------------------------------------------------------------------------------- |
| FR-002, SC-002        | `drive_selections.confirmed_at`; `drive_pending_additions` claim and `decided_at` |
| FR-004                | supported MIME types checked before a source or pending row is created            |
| FR-006                | `drive_files.view_url` joined into citations (research R6)                        |
| FR-008                | 001 source versions; `drive_files.modified_time`                                  |
| FR-009                | source `deleted` + `drive_files.removed_reason`                                   |
| FR-010                | `drive_pending_additions` transitions                                             |
| FR-011                | `drive_checks.outcome = 'paused'`; nothing removed                                |
| FR-013                | unique `(persona_id, drive_file_id)`; `drive_selection_files`                     |
| FR-014, SC-005        | the indexing path calls only read tools (contracts/drive-tools.md)                |
| FR-016                | `owner_id` filters; no new secret column                                          |
| FR-019–FR-023, SC-008 | `drive_document_creations` claim, `content_hash`, terminal states                 |

## Hooks for later

| Spec / item   | Planned change                                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 006 Notion    | the same pattern with a `notion_*` set of tables, or generalizing `drive_*` to `workspace_*` once a second service exists |
| 007 research  | `drive_document_creations.origin = 'brief'` with `origin_ref` = the run id                                                |
| 011 artifacts | a created document can be linked from an artifact by `drive_document_creations.id`                                        |
