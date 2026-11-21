# Data Model: Research Runs (007)

All tables follow 001's rules (`specs/001-grounded-persona-chat/data-model.md`):

- `text` ids (UUIDs);
- `owner_id` on every row, with every repo method filtering by it (FR-012, 001 FR-029a);
- `timestamptz` times;
- additive migrations only.

`runs` is the generic table 001 reserved as its "phase 3 hook". Roadmap 003 adds kinds to
it later. Everything else is research-specific and hangs off `run_id`.

## Enums (new)

| Enum                     | Values                                                                      |
| ------------------------ | --------------------------------------------------------------------------- |
| `run_kind`               | `research` _(003 adds `persona_dialogue`, etc.)_                            |
| `run_status`             | `queued` · `running` · `complete` · `stopped` · `failed`                    |
| `run_search_grant`       | `auto` · `run_grant`                                                        |
| `research_step_kind`     | `search` · `read` · `note` · `skip` · `limit` · `stop` · `error` · `finder` |
| `research_page_source`   | `built_in` · `reader_tool` _(US5, research R14)_                            |
| `source_proposal_status` | `proposed` · `approved` · `rejected` · `already_in_knowledge`               |

## Entities

### `runs`

The generic run table. **Changed 2026-11-19 (PR1):** the research-only columns (search tool,
grant, finder and reader tools, budgets) moved to `research_runs`, so 003's room runs can
share this table with a new kind.

| Field                                     | Type               | Rules                                                                                                  |
| ----------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------ |
| `id`                                      | `text` PK          | also the run's address: `/personas/{personaId}/research/{id}`                                          |
| `owner_id`                                | `text` NOT NULL    |                                                                                                        |
| `persona_id`                              | `text` NULL        | FK → `personas` ON DELETE CASCADE; CHECK `kind <> 'research' OR persona_id IS NOT NULL`                |
| `kind`                                    | `run_kind`         | `research` in 007 (003 adds `room`)                                                                    |
| `status`                                  | `run_status`       | see transitions                                                                                        |
| `workflow_run_id`                         | `text` NULL UNIQUE | set by `start()`; used to stream and cancel; never sent to the client                                  |
| `stop_requested`                          | `boolean`          | default false; set only by the owner's stop action (research R9)                                       |
| `stop_requested_at`                       | `timestamptz`      | nullable; set on the first Stop (PR7b, migration 0015); a Stop 60 s or more later cancels the run (R9) |
| `error`                                   | `text` NULL        | user-readable; for `tool_source_unreachable` it names the tool source                                  |
| `created_at`, `started_at`, `finished_at` | `timestamptz`      | `started_at` / `finished_at` NULL until set                                                            |

Index `(owner_id, persona_id, created_at DESC)` for the persona's research list (US3).

**State transitions**

```
queued ──(workflow starts)──▶ running ──(brief composed)──▶ complete
                                 │ ──(stop_requested; brief marked incomplete)──▶ stopped
                                 │ ──(fatal tool or model error; findings kept)──▶ failed
queued ──(start() fails)──▶ failed
```

Terminal states never change again. A budget claim never succeeds once a run is terminal.

### `research_runs`

One row per research run (1:1 with `runs` where `kind = 'research'`).

| Field                         | Type               | Rules                                                                                                                       |
| ----------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `run_id`                      | `text` PK          | FK → `runs` ON DELETE CASCADE                                                                                               |
| `owner_id`                    | `text` NOT NULL    |                                                                                                                             |
| `question`                    | `text` NOT NULL    | 3–500 characters                                                                                                            |
| `scope_note`                  | `text` NULL        | ≤ 1,000 characters                                                                                                          |
| `search_tool_id`              | `text` NULL        | FK → `tools` ON DELETE SET NULL (was RESTRICT: that would block removing a tool source forever). The one search tool (R4)   |
| `search_grant`                | `run_search_grant` | `auto` when the tool is `read` + `auto`; otherwise `run_grant`, which needs `granted_at`                                    |
| `granted_at`                  | `timestamptz` NULL | CHECK `search_grant = 'auto' OR granted_at IS NOT NULL`                                                                     |
| `finder_tool_id`              | `text` NULL        | FK → `tools` ON DELETE SET NULL (US5, R14)                                                                                  |
| `finder_status_tool_id`       | `text` NULL        | FK → `tools` ON DELETE SET NULL; CHECK `finder_status_tool_id IS NULL OR finder_tool_id IS NOT NULL`                        |
| `reader_tool_id`              | `text` NULL        | FK → `tools` ON DELETE SET NULL (US5)                                                                                       |
| `finder_used`                 | `boolean`          | default false; set by the one finder claim                                                                                  |
| `max_searches`, `max_pages`   | `integer` NOT NULL | defaults 5 and 10; CHECK `1 ≤ max_searches ≤ 20`, `1 ≤ max_pages ≤ 40`                                                      |
| `searches_used`, `pages_used` | `integer` NOT NULL | default 0; CHECK `0 ≤ used ≤ max` (research R6). Claims are conditional updates that also require `runs.status = 'running'` |
| `limit_reached`               | `boolean`          | default false; set by the first refused claim at the limit                                                                  |

### `research_steps`

The visible log (FR-003). It is the source of truth for the run page (research R5).

| Field                | Type                 | Rules                                                                                                                                                                                                                                 |
| -------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                 | `text` PK            | deterministic: `{runId}:{toolCallId}` or `{runId}:{phase}`, so a retried step upserts instead of duplicating                                                                                                                          |
| `owner_id`, `run_id` | `text` NOT NULL      | FK → `runs` ON DELETE CASCADE                                                                                                                                                                                                         |
| `seq`                | `integer` NOT NULL   | unique per `run_id`; assigned on insert                                                                                                                                                                                               |
| `kind`               | `research_step_kind` |                                                                                                                                                                                                                                       |
| `detail`             | `jsonb` NOT NULL     | by kind: `search {query, resultCount}` · `read {url, pageId}` · `note {pageId, noteId}` · `skip {url, reason}` · `limit {which}` · `stop {}` · `error {message}` · `finder {toolName, urlCount, reason?}` (`read` also carries `via`) |
| `created_at`         | `timestamptz`        |                                                                                                                                                                                                                                       |

### `research_pages`

Captured pages (FR-005). The text lives in private Blob, like 001's source snapshots.

| Field                | Type                   | Rules                                                                                                                           |
| -------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `id`                 | `text` PK              |                                                                                                                                 |
| `owner_id`, `run_id` | `text` NOT NULL        | FK → `runs` ON DELETE CASCADE                                                                                                   |
| `url`                | `text` NOT NULL        | normalized (lower-case host, no fragment, no tracking params); unique per `(run_id, url)` (edge case: same page returned twice) |
| `title`              | `text` NOT NULL        | Readability title, or the URL                                                                                                   |
| `snapshot_blob_path` | `text` NOT NULL        | `research/{ownerId}/{personaId}/{runId}/{pageId}.txt`                                                                           |
| `snapshot_bytes`     | `integer` NOT NULL     | ≤ the 001 file limit                                                                                                            |
| `fetched_via`        | `research_page_source` | default `built_in`; `reader_tool` when the fallback reader captured it (US5)                                                    |
| `fetched_at`         | `timestamptz`          |                                                                                                                                 |

### `research_notes`

Evidence the agent recorded with `take_note` (research R7).

| Field                           | Type               | Rules                                                                                                     |
| ------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------- |
| `id`                            | `text` PK          | deterministic `{runId}:{toolCallId}`                                                                      |
| `owner_id`, `run_id`, `page_id` | `text` NOT NULL    | `page_id` FK → `research_pages` ON DELETE CASCADE                                                         |
| `quote`                         | `text` NOT NULL    | ≤ 1,200 characters; **must occur verbatim** (whitespace-normalized) in the page snapshot, else not stored |
| `quote_offset`                  | `integer` NOT NULL | character offset of the quote in the snapshot, for highlighting                                           |
| `note`                          | `text` NULL        | ≤ 500 characters; the agent's own words, never cited                                                      |
| `created_at`                    | `timestamptz`      |                                                                                                           |

### `research_briefs`

| Field             | Type            | Rules                                                              |
| ----------------- | --------------- | ------------------------------------------------------------------ |
| `run_id`          | `text` PK       | FK → `runs` ON DELETE CASCADE                                      |
| `owner_id`        | `text` NOT NULL |                                                                    |
| `text`            | `text` NOT NULL | answer and findings in Markdown, with `[n]` markers                |
| `grounded`        | `boolean`       | false when there are no valid citations (US1 scenario 4)           |
| `incomplete`      | `boolean`       | true when the run stopped, hit a limit, or failed before finishing |
| `invalid_markers` | `jsonb`         | `string[]`, as in 001 message metadata                             |
| `model`           | `text`          |                                                                    |
| `created_at`      | `timestamptz`   |                                                                    |

### `research_citations`

Same snapshot columns as 001 `citations`, keyed to a brief instead of a message, so the
existing source panel renders them.

| Field                             | Type            | Rules                                                       |
| --------------------------------- | --------------- | ----------------------------------------------------------- |
| `id`                              | `text` PK       |                                                             |
| `owner_id`, `run_id`              | `text` NOT NULL | FK → `runs` ON DELETE CASCADE                               |
| `n`                               | `text`          | unique per `run_id`                                         |
| `note_id`                         | `text` NULL     | FK SET NULL                                                 |
| `page_id`                         | `text` NULL     | FK SET NULL                                                 |
| `source_title`, `url`, `location` | `text`          | snapshot; `location` = character range in the page snapshot |
| `passage`                         | `text` NOT NULL | the verified quote (FR-005)                                 |
| `context_before`, `context_after` | `text`          | ≤ 600 characters each, from the page snapshot               |

Status is not stored. In a run, a citation is `current` while its page snapshot exists,
and `removed` once the run's pages are gone. Pages are deleted only with the run, so in
practice a citation is always `current`.

### `source_proposals`

| Field                                         | Type                     | Rules                                              |
| --------------------------------------------- | ------------------------ | -------------------------------------------------- |
| `id`                                          | `text` PK                |                                                    |
| `owner_id`, `run_id`, `persona_id`, `page_id` | `text` NOT NULL          | one proposal per page that a brief citation uses   |
| `url`, `title`                                | `text` NOT NULL          | snapshot                                           |
| `status`                                      | `source_proposal_status` |                                                    |
| `knowledge_source_id`                         | `text` NULL              | set on approval; FK → `knowledge_sources` SET NULL |
| `decided_at`                                  | `timestamptz` NULL       | the owner's decision time (SC-003)                 |

**State transitions** (FR-008, research R12)

```
proposed ──approve──▶ approved   (in one transaction with addUrlSource; claim = UPDATE … WHERE status='proposed')
proposed ──reject──▶ rejected    (terminal; never proposed again for this run)
already_in_knowledge             (set at creation when the normalized URL matches a non-deleted source; terminal)
```

## Deletion (US3 scenario 2)

`deleteResearchRun` reads the run's snapshot paths from `research_pages`, then deletes the
`runs` row, which cascades to every research table. The caller deletes those Blob paths
(the store can't list a prefix). Knowledge
sources created from approved proposals are not touched. Deleting a persona cascades
through `runs`.

## Validation summary

| Requirement         | Enforced by                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------ |
| FR-002 tool surface | `runs.search_tool_id` + `search_grant`; the run gets only search, `read_page`, `take_note` |
| FR-004 / SC-005     | Workflow step replay + deterministic step/note ids (upsert)                                |
| FR-005              | `research_pages` snapshot + `research_citations.passage`                                   |
| FR-006 / SC-002     | `take_note` verbatim check + `buildCitations()`; `research_briefs.grounded`                |
| FR-008 / SC-003     | `source_proposals` claim update + `decided_at`                                             |
| FR-009 / SC-004     | `runs` budget CHECKs + claim updates                                                       |
| FR-012              | `owner_id` filters; runs are listed per persona                                            |
| FR-014 / SC-007     | `finder_used` claim; only URLs kept (no column holds report text)                          |
| FR-015              | `reader_tool_id`; same page claim; `research_pages.fetched_via`                            |

## Hooks for later specs

| Spec          | Planned change                                                                                                                                                                                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 003 runs      | `run_kind` gains `room`; a `room_runs` table 1:1 with `runs` (like `research_runs`); `run_status` gains `awaiting_approval`; `persona_id` is NULL for room runs                                                                                                                 |
| 008 books     | `book_materials.run_id` → `runs` (a brief is linked, not copied)                                                                                                                                                                                                                |
| 011 artifacts | a finished brief becomes an artifact by **linking** to its run (`run_id` → `runs`), as 008 does; `research_briefs` and `research_citations` stay where they are, so citations keep resolving. 011 decides versions and download. 007 does not depend on 011 (owner, 2026-11-15) |
