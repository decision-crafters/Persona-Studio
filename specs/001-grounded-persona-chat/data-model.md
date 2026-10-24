# Data Model: Grounded Persona Chat (Phase 1)

**Feature**: [spec.md](./spec.md) | **Research**: [research.md](./research.md) | **Date**: 2026-10-10

The store is Postgres (Neon) with the `vector` extension. Tables are defined with Drizzle (`lib/server/db/schema.ts`) and changed through committed `drizzle-kit` migrations.

**Conventions**

- Ids are `text` primary keys generated in the app (UUIDv7-style, sortable by time).
- Timestamps are `timestamptz` and default to `now()`.
- **Every owned table has `owner_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE`** and an index that starts with `owner_id` (FR-029a).
- All reads and writes go through repository helpers that take `ownerId` as their first argument. Tests check that a wrong `ownerId` returns nothing.

## Where the current mock shapes map

| v0 mock (repo file)                                                                                                                                                                                                                                          | Becomes                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Persona` in `lib/personas.tsx` (`id:number, name, role, summary, color, evolved, tag?, values?:string, guide?, warmth?, directness?, avatar?:number, boundaries?, boundaryRules?, extraBoundary?, knowledge?, permissions?, privateMemory?, sharedMemory?`) | `personas`: `identity` ← `role`; `backstory` ← `summary`; `values[]` ← split of `values`; `voice_guide` ← `guide`; `avatar.index` ← `avatar`; `accent` ← the profile accent in `lib/persona-context.ts` or `color`; `boundaries[]` ← `boundaryRules` (or `defaultBoundaries` minus `boundaries`) plus `extraBoundary`. `evolved` and `tag` are display-only and come from `persona_versions` |
| `Persona.knowledge: string[]`, `sources: number`, `SourceDocument` in `lib/persona-context.ts`                                                                                                                                                               | `knowledge_sources` + `knowledge_chunks` (the count is derived, never stored separately)                                                                                                                                                                                                                                                                                                     |
| `Persona.tools: string[]` **and** profile strings like `'Notion · Create page'` plus `permissions: Record<string,string>`                                                                                                                                    | `tool_sources` + `tools` (one representation; `permission` ∈ `auto`/`approval`/`off`)                                                                                                                                                                                                                                                                                                        |
| `privateMemory` / `sharedMemory` strings                                                                                                                                                                                                                     | `memory_items` rows (phase 1 uses scope `private` only)                                                                                                                                                                                                                                                                                                                                      |
| `Turn` in `components/studio-chat.tsx` (`name,text,id,source?,approval?`)                                                                                                                                                                                    | `messages` (AI SDK `UIMessage` parts) + `citations` + `tool_calls`                                                                                                                                                                                                                                                                                                                           |
| `initialRooms` (no id)                                                                                                                                                                                                                                       | phase 2 `rooms` (hooks below)                                                                                                                                                                                                                                                                                                                                                                |
| `EvolutionReview` hardcoded versions                                                                                                                                                                                                                         | `persona_versions` (phase 1) + phase 4 `soul_proposals`                                                                                                                                                                                                                                                                                                                                      |

## Entities

### Auth tables (generated by Better Auth CLI): `user`, `session`, `account`, `verification`

These come from `auth generate` for the Drizzle adapter. In phase 1 the `user` table holds exactly one row, the **Owner** (spec entity). Fields used by the app: `id`, `name`, `email`, `image`.

### `deployment` (singleton)

| Field        | Type                    | Rules                                                                                            |
| ------------ | ----------------------- | ------------------------------------------------------------------------------------------------ |
| `id`         | `text` PK               | always `'singleton'` (CHECK)                                                                     |
| `owner_id`   | `text` NULL → `user.id` | set once by the owner-bootstrap hook. Any later sign-up is refused while it is non-null (FR-029) |
| `created_at` | `timestamptz`           |                                                                                                  |

### `workspace_settings`

| Field                | Type                  | Rules                                                                                      |
| -------------------- | --------------------- | ------------------------------------------------------------------------------------------ |
| `owner_id`           | `text` PK → `user.id` | one row per owner                                                                          |
| `default_chat_model` | `text`                | `provider:model`, default `ollama:gpt-oss:120b` (overridden by the `OLLAMA_MODEL` env var) |
| `features`           | `jsonb`               | `{ rooms:false, evolution:false }` in phase 1                                              |
| `updated_at`         | `timestamptz`         |                                                                                            |

Provider key presence is computed from the environment at runtime and never stored.

### `personas`

| Field                      | Type               | Rules                                                                                                                      |
| -------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `id`                       | `text` PK          |                                                                                                                            |
| `owner_id`                 | `text` NOT NULL    |                                                                                                                            |
| `slug`                     | `text` NOT NULL    | unique per `(owner_id, slug)`; derived from `name` and used in URLs                                                        |
| `name`                     | `text` NOT NULL    | 1–80 characters after trimming (FR-001). Duplicate names are allowed but trigger a UI warning                              |
| `identity`                 | `text`             | ≤ 140 characters (one-line identity)                                                                                       |
| `backstory`                | `text`             | ≤ 4,000 characters                                                                                                         |
| `values`                   | `text[]`           | ≤ 12 items, each ≤ 40 characters                                                                                           |
| `voice_guide`              | `text`             | ≤ 2,000 characters                                                                                                         |
| `warmth`, `directness`     | `smallint`         | 0–100, defaults 75 and 60 (taken from the editor defaults in `components/studio-editor.tsx`)                               |
| `avatar`                   | `jsonb`            | `{kind:'preset', index:0..5}` or `{kind:'image', blobPath}`                                                                |
| `accent`                   | `text`             | `#rrggbb` that meets 3:1 contrast against `--background` (#131515)                                                         |
| `boundaries`               | `text[]`           | defaults to the four rules in `lib/persona-context.ts#defaultBoundaries`. Only owner actions may write this field (FR-004) |
| `chat_model`               | `text` NULL        | per-persona override (FR-030)                                                                                              |
| `current_version`          | `integer` NOT NULL | ≥ 1                                                                                                                        |
| `created_at`, `updated_at` | `timestamptz`      |                                                                                                                            |

Relationships: it has many `persona_versions`, `knowledge_sources`, `tool_sources`, `memory_items` and `conversations`. Deleting a persona is a hard delete (FR-002, clarification 2026-10-18): one transaction deletes the `personas` row, and `ON DELETE CASCADE` removes its `persona_versions`, `knowledge_sources` → `knowledge_chunks` and `knowledge_source_versions`, `tool_sources` → `tools`, `memory_items`, and `conversations` → `messages`, `citations` and `tool_calls`. Before the transaction, the action collects every Blob pathname under `knowledge/{ownerId}/{personaId}/` and `snapshots/{ownerId}/{personaId}/`, and deletes them after commit (retried; an orphan sweep by prefix cleans up failures). Nothing is soft-deleted or kept for recovery.

### `persona_versions`

| Field                    | Type                          | Rules                                                                                                |
| ------------------------ | ----------------------------- | ---------------------------------------------------------------------------------------------------- |
| `id`                     | `text` PK                     |                                                                                                      |
| `owner_id`, `persona_id` | `text` NOT NULL               | FK cascade                                                                                           |
| `version`                | `integer`                     | unique per `(persona_id, version)`                                                                   |
| `snapshot`               | `jsonb`                       | identity fields only: name, identity, backstory, values, voice_guide, warmth, directness, boundaries |
| `origin`                 | enum `persona_version_origin` | `create` · `user_edit` · `import` · _(phase 4: `evolution`, `rollback`)_                             |
| `parent_version_id`      | `text` NULL                   |                                                                                                      |
| `note`                   | `text` NULL                   |                                                                                                      |
| `created_at`             | `timestamptz`                 |                                                                                                      |

Rows are immutable once written. A save writes a new version row and bumps `personas.current_version` in the same transaction (FR-005).

**Change summary** (clarification 2026-10-18): the Versions tab shows, for each row, `created_at`, `origin`, `note`, and a summary computed at read time by diffing `snapshot` against the parent version's snapshot (for example "Changed voice guide, added 2 values"). It is not stored. There is no restore in phase 1.

### `knowledge_sources`

| Field                      | Type               | Rules                                                                   |
| -------------------------- | ------------------ | ----------------------------------------------------------------------- |
| `id`                       | `text` PK          |                                                                         |
| `owner_id`, `persona_id`   | `text` NOT NULL    |                                                                         |
| `kind`                     | enum               | `pdf` · `text` · `markdown` · `url` (phase 1 only, per clarification 2) |
| `title`                    | `text` NOT NULL    | file name, or the page title found during ingestion                     |
| `blob_path`                | `text` NULL        | private Blob pathname, for uploads                                      |
| `url`                      | `text` NULL        | `https` only and must pass the SSRF guard, for `url` sources            |
| `byte_size`                | `integer` NULL     | ≤ `KNOWLEDGE_MAX_FILE_MB`                                               |
| `status`                   | enum               | `queued` · `processing` · `ready` · `failed` · `deleted`                |
| `error`                    | `text` NULL        | user-readable reason when `failed`                                      |
| `version`                  | `integer` NOT NULL | starts at 1 and goes up on replace or refresh                           |
| `passage_count`            | `integer` NOT NULL | default 0, set when status becomes `ready`                              |
| `last_fetched_at`          | `timestamptz` NULL | for URLs                                                                |
| `created_at`, `updated_at` | `timestamptz`      |                                                                         |

CHECK: exactly one of `blob_path` and `url` is set, matching `kind`. Workspace hosts (for example `notion.so`, `docs.google.com`, `drive.google.com`) are refused for `url` sources, with a hint pointing to tools (spec edge case).

**State transitions**

```
queued ──(consumer picks up)──▶ processing ──(chunks written)──▶ ready
   ▲                               │
   │                               └──(parse/fetch/embed error, or deliveries exhausted)──▶ failed
   └──(retry / replace / refresh: version+1)── ready | failed
any ──(owner removes)──▶ deleted   (chunks are removed; existing citations keep their snapshots)
```

### `knowledge_source_versions`

One row per ingested version of a source, so the whole-document view can open the text that was cited (FR-011, clarification 2026-10-18).

| Field                                 | Type               | Rules                                                                                                                                                     |
| ------------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                  | `text` PK          |                                                                                                                                                           |
| `owner_id`, `persona_id`, `source_id` | `text` NOT NULL    | `source_id` FK → `knowledge_sources` ON DELETE CASCADE                                                                                                    |
| `version`                             | `integer` NOT NULL | unique per `(source_id, version)`; matches `knowledge_sources.version` at ingest time                                                                     |
| `original_blob_path`                  | `text` NULL        | uploaded file for this version (files only)                                                                                                               |
| `snapshot_blob_path`                  | `text` NOT NULL    | private Blob `snapshots/{ownerId}/{personaId}/{sourceId}/v{version}.txt`: the extracted plain text (Readability output for URLs, parser output for files) |
| `snapshot_bytes`                      | `integer` NOT NULL |                                                                                                                                                           |
| `created_at`                          | `timestamptz`      |                                                                                                                                                           |

Written by the ingest pipeline before chunks, in the same idempotent step. Chunk `location` values are character offsets or page/section labels into this snapshot, so the viewer can highlight the passage. Removing a source (`status='deleted'`) keeps these rows and blobs so old citations can still open the captured document; deleting the persona removes them.

### `knowledge_chunks`

| Field                                 | Type                                                                   | Rules                                                                                                                       |
| ------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `id`                                  | `text` PK                                                              |                                                                                                                             |
| `owner_id`, `persona_id`, `source_id` | `text` NOT NULL                                                        | `persona_id` is copied in for scoped retrieval                                                                              |
| `source_version`                      | `integer` NOT NULL                                                     |                                                                                                                             |
| `ordinal`                             | `integer`                                                              | order within the source                                                                                                     |
| `text`                                | `text` NOT NULL                                                        | ≤ about 3,600 characters                                                                                                    |
| `location`                            | `text` NOT NULL                                                        | e.g. `p. 4`, `§ Setting › Weather`, `¶ 12–15`                                                                               |
| `page`                                | `integer` NULL                                                         |                                                                                                                             |
| `heading_path`                        | `text[]` NULL                                                          |                                                                                                                             |
| `char_start`, `char_end`              | `integer`                                                              | offsets into the extracted source text, used for highlighting and context                                                   |
| `category`                            | enum NULL                                                              | `fact` · `event` · `preference` · `discovery` · `voice` (an optional design hook from OpenPersona; not required in phase 1) |
| `evidence_level`                      | `smallint` NULL                                                        | 1–4 (L1–L4 hook, optional)                                                                                                  |
| `tsv`                                 | `tsvector` GENERATED ALWAYS AS (`to_tsvector('english', text)`) STORED | GIN index                                                                                                                   |
| `embedding`                           | `vector(1536)` NULL                                                    | HNSW `vector_cosine_ops`. NULL when `EMBEDDING_MODEL=none`                                                                  |
| `embedding_model`                     | `text` NULL                                                            | for backfill and model changes                                                                                              |
| `created_at`                          | `timestamptz`                                                          |                                                                                                                             |

Indexes: `(owner_id, persona_id)`, `(source_id, source_version)`, GIN(`tsv`), HNSW(`embedding`). Retrieval always filters on `owner_id`, `persona_id`, and `source.status='ready'` with matching `source_version`.

### `tool_sources`

| Field                    | Type               | Rules                                                                                    |
| ------------------------ | ------------------ | ---------------------------------------------------------------------------------------- |
| `id`                     | `text` PK          |                                                                                          |
| `owner_id`, `persona_id` | `text` NOT NULL    | a tool source belongs to a single persona in phase 1                                     |
| `name`                   | `text` NOT NULL    |                                                                                          |
| `url`                    | `text` NOT NULL    | `https` (an `http://localhost` exception applies only when `NODE_ENV !== 'production'`)  |
| `transport`              | enum               | `http` · `sse`                                                                           |
| `auth_header_name`       | `text` NULL        | default `Authorization`                                                                  |
| `auth_header_ciphertext` | `bytea` NULL       | AES-256-GCM using `APP_ENCRYPTION_KEY`. **Never selected into client payloads** (FR-025) |
| `status`                 | enum               | `untested` · `connected` · `error` · `drifted`                                           |
| `last_error`             | `text` NULL        |                                                                                          |
| `last_checked_at`        | `timestamptz` NULL |                                                                                          |
| `enabled`                | `boolean`          | default true                                                                             |

### `tools`

| Field                        | Type            | Rules                                                                                                                                                                               |
| ---------------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                         | `text` PK       |                                                                                                                                                                                     |
| `owner_id`, `tool_source_id` | `text` NOT NULL |                                                                                                                                                                                     |
| `name`                       | `text` NOT NULL | unique per `(tool_source_id, name)`                                                                                                                                                 |
| `description`                | `text`          | rendered as untrusted text                                                                                                                                                          |
| `annotations`                | `jsonb`         | raw MCP hints such as `readOnlyHint` and `destructiveHint`                                                                                                                          |
| `kind`                       | enum            | `read` · `write` · `unknown`. Derived as `read` only if `readOnlyHint===true`; the owner can make it stricter but never looser than the hint                                        |
| `permission`                 | enum            | `auto` · `approval` · `off`. CHECK: `permission='auto'` ⇒ `kind='read'` (FR-021). Default is `approval` for read tools and `off` for write or unknown tools until the owner opts in |
| `fingerprint`                | `text`          | baseline from `fingerprintTools`                                                                                                                                                    |
| `drifted`                    | `boolean`       | default false. While true the tool is excluded from chat                                                                                                                            |

### `conversations`

| Field             | Type                     | Rules                                                                                           |
| ----------------- | ------------------------ | ----------------------------------------------------------------------------------------------- |
| `id`              | `text` PK                |                                                                                                 |
| `owner_id`        | `text` NOT NULL          |                                                                                                 |
| `persona_id`      | `text` NOT NULL          | for `kind='direct'`                                                                             |
| `kind`            | enum `conversation_kind` | `direct` only in phase 1 _(phase 2 adds `room`; adding an enum value is an additive migration)_ |
| `room_id`         | `text` NULL              | phase 2 hook. Always NULL in phase 1, and the FK is added in phase 2                            |
| `title`           | `text`                   | defaults to the first user message (≤ 80 characters); can be renamed                            |
| `last_message_at` | `timestamptz`            | used to sort the conversation list                                                              |
| `created_at`      | `timestamptz`            |                                                                                                 |

### `messages`

| Field                         | Type             | Rules                                                                                              |
| ----------------------------- | ---------------- | -------------------------------------------------------------------------------------------------- |
| `id`                          | `text` PK        | AI SDK `UIMessage.id` (server-generated with `generateMessageId`)                                  |
| `owner_id`, `conversation_id` | `text` NOT NULL  |                                                                                                    |
| `role`                        | enum             | `user` · `assistant` · `system`                                                                    |
| `author_persona_id`           | `text` NULL      | set for assistant messages _(lets phase 2 group chats attribute speakers without a schema change)_ |
| `parts`                       | `jsonb` NOT NULL | AI SDK `UIMessage.parts`, validated with `validateUIMessages` on load                              |
| `metadata`                    | `jsonb`          | `{ grounded:boolean, invalidMarkers:string[], model:string, usage?, status:'complete'              | 'stopped' | 'failed' }` |
| `created_at`                  | `timestamptz`    | index on `(conversation_id, created_at)`                                                           |

### `citations`

| Field                                     | Type            | Rules                                                                            |
| ----------------------------------------- | --------------- | -------------------------------------------------------------------------------- |
| `id`                                      | `text` PK       |                                                                                  |
| `owner_id`, `message_id`                  | `text` NOT NULL |                                                                                  |
| `n`                                       | `text`          | marker label: `1`…`8` or `T1`…`Tk`; unique per `(message_id, n)`                 |
| `kind`                                    | enum            | `passage` · `tool_result`                                                        |
| `chunk_id`                                | `text` NULL     | FK SET NULL. Can go stale                                                        |
| `source_id`                               | `text` NULL     | FK SET NULL                                                                      |
| `source_version`                          | `integer` NULL  |                                                                                  |
| `tool_call_id`                            | `text` NULL     | for `tool_result`                                                                |
| `source_title`, `source_kind`, `location` | `text`          | snapshot                                                                         |
| `passage`                                 | `text` NOT NULL | **captured text** (FR-013). For tool results, a truncated JSON or text rendering |
| `context_before`, `context_after`         | `text`          | ≤ 600 characters each, snapshot                                                  |

`status` is not stored. It is computed when read: `removed` if the source is gone or `deleted`, `changed` if `source.version ≠ source_version`, otherwise `current` (FR-014).

### `tool_calls`

| Field                                                                | Type               | Rules                                                                             |
| -------------------------------------------------------------------- | ------------------ | --------------------------------------------------------------------------------- |
| `id`                                                                 | `text` PK          | equals the AI SDK `toolCallId`                                                    |
| `owner_id`, `conversation_id`, `message_id`, `persona_id`, `tool_id` | `text` NOT NULL    |                                                                                   |
| `approval_id`                                                        | `text` NULL UNIQUE | set for manual approvals                                                          |
| `args`                                                               | `jsonb`            |                                                                                   |
| `args_hash`                                                          | `text`             | SHA-256 of canonical JSON. Approval responses must match it                       |
| `status`                                                             | enum               | `pending` · `approved` · `declined` · `auto` · `running` · `completed` · `failed` |
| `result`                                                             | `jsonb` NULL       | truncated to 64 KB                                                                |
| `error`                                                              | `text` NULL        |                                                                                   |
| `decided_at`, `started_at`, `finished_at`                            | `timestamptz` NULL | `decided_at` records the owner's approval decision (spec US3-5)                   |

**State transitions** (FR-022, FR-023)

```
read+auto:   auto ──claim──▶ running ──▶ completed | failed
manual:      pending ──approve──▶ approved ──claim──▶ running ──▶ completed | failed
             pending ──decline──▶ declined            (terminal; no execution)
claim = UPDATE … SET status='running', started_at=now() WHERE id=$1 AND status IN ('auto','approved')  -- 1 row ⇒ execute; 0 rows ⇒ return the stored result
```

### `memory_items`

| Field                      | Type                | Rules                                                                                  |
| -------------------------- | ------------------- | -------------------------------------------------------------------------------------- |
| `id`                       | `text` PK           |                                                                                        |
| `owner_id`, `persona_id`   | `text` NOT NULL     |                                                                                        |
| `scope`                    | enum `memory_scope` | `private` only in phase 1 _(phase 2 adds `shared`)_                                    |
| `room_id`                  | `text` NULL         | phase 2 hook. NULL in phase 1                                                          |
| `proposed_text`            | `text` NOT NULL     | ≤ 500 characters                                                                       |
| `text`                     | `text` NULL         | the final stored text. Set only when accepted (may differ from the proposal if edited) |
| `status`                   | enum                | `proposed` · `accepted` · `rejected` · `deleted`                                       |
| `origin_message_id`        | `text` NULL         | FK SET NULL                                                                            |
| `decided_at`               | `timestamptz` NULL  | required when status is `accepted` or `rejected` (SC-012)                              |
| `created_at`, `updated_at` | `timestamptz`       |                                                                                        |

**State transitions** (clarification 1, FR-026, FR-027)

```
proposed ──accept(text?)──▶ accepted ──edit──▶ accepted
proposed ──reject──▶ rejected (terminal)
accepted ──delete──▶ deleted (excluded from prompts immediately)
```

Only `status='accepted'` rows with matching `owner_id` and `persona_id` are ever loaded into a prompt. There is no endpoint that moves several proposals at once.

## Validation summary (by requirement)

| Requirement               | Enforced by                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------- |
| FR-001 name only          | zod `PersonaCreate` (`name` required, everything else optional) and DB defaults                   |
| FR-003 / SC-005 isolation | `owner_id` and `persona_id` filters in every repo method, plus isolation tests                    |
| FR-004 boundaries         | `boundaries` written only through owner server actions. Model output can never call those actions |
| FR-007 source kinds       | `knowledge_source_kind` enum and upload `allowedContentTypes`                                     |
| FR-013/014 snapshots      | `citations.passage`, `context_*`, `source_version`                                                |
| FR-021 allow-list         | `tools.permission` CHECK. Tools with `off` or `drifted` are excluded when building tools          |
| FR-023 at-most-once       | `tool_calls` claim update                                                                         |
| FR-026 / SC-012           | the `memory_items` state machine; prompt builder filters on `accepted`                            |
| FR-029 / FR-029a          | the `deployment` singleton hook and `owner_id` on every owned table                               |

## Phase 2–4 hooks (all future migrations are additive)

| Phase              | Planned change                                                                                                                                                                   | Why it won't break phase 1                                                                                                       |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 2: group rooms     | new `rooms` and `room_members` tables. Add `'room'` to `conversation_kind`. Add the FK on `conversations.room_id`. Make `persona_id` nullable for room conversations             | `room_id` and `author_persona_id` already exist and are nullable. Adding an enum value and dropping a NOT NULL are both additive |
| 2: shared memory   | add `'shared'` to `memory_scope` and use `memory_items.room_id`                                                                                                                  | the prompt builder already filters on `scope='private'`                                                                          |
| 3: autonomous runs | new `runs` table (turn cap, token budget, status, paused_reason) and `messages.run_id` NULL                                                                                      | new table plus a nullable column                                                                                                 |
| 4: soul evolution  | new `soul_proposals` table (persona_id, base_version, proposed_snapshot, diff, evidence citation ids, status) and new `persona_version_origin` values `evolution` and `rollback` | `persona_versions` already stores immutable snapshots with `parent_version_id`                                                   |
| Later: multi-user  | drop the `deployment` single-owner hook and add sharing tables                                                                                                                   | every row already has `owner_id`                                                                                                 |
