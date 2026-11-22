# Data Model: Persona Skills with Sandboxed Execution (013)

All tables follow 001's rules (`specs/001-grounded-persona-chat/data-model.md`) and `lib/server/db/schema.ts`:

- `text` ids (UUIDs);
- `owner_id` NOT NULL (`references user.id on delete cascade`) on every owned row, with every repository query filtering by `ownerId` first (C-03, 001 FR-029a);
- `timestamptz` timestamps (`withTimezone: true`);
- additive migrations only (`drizzle/00xx_persona_skills.sql`).

> **Migration numbering note**: The highest migration on `main` as of `#166` (`c0ef92a`) is `drizzle/0018_room_runs.sql` (003 PR1). Spec **003** is in progress and may claim `0019+`. Spec **011** is specced and, when implemented, will also take a migration number. 013's migration (`00xx_persona_skills.sql`) **MUST be generated and assigned at implementation time** against the then-current `main`.

> **File-overlap note**: Implementation is likely to touch `lib/server/db/schema.ts`, `drizzle/`, `lib/chat/types.ts`, `lib/server/chat/turn-core.ts`, `lib/server/mcp/policy.ts`, `lib/server/rate-limit.ts`, `lib/server/blob.ts`, `lib/server/repos/personas.ts`, `components/studio-sidebar.tsx`, and `tests/integration/route-sweep.test.ts` — the same files 003 and 011 may edit. If Q19's artifact default is accepted, also `lib/server/artifacts/` (011). Coordinate or rebase onto the latest `main` at implementation time.

## Enums (new)

| Enum                    | Values                                                                       |
| ----------------------- | ---------------------------------------------------------------------------- |
| `skill_source_kind`     | `github` · `zip`                                                             |
| `skill_proposal_kind`   | `install` · `code_run` · `issue`                                             |
| `skill_proposal_status` | `proposed` · `approved` · `declined`                                         |
| `skill_run_status`      | `queued` · `running` · `complete` · `failed` · `stopped`                     |
| `skill_run_driver`      | `studio` (v1; a later `harness` value would be additive and is out of scope) |
| `skill_network_mode`    | `deny_all` · `allow_list`                                                    |
| `skill_issue_fault`     | `skill` · `runner` · `unclear`                                               |
| `skill_issue_status`    | `prepared` · `creating` · `created` · `failed` · `declined`                  |

`rate_limit_counters_action` CHECK is extended with `'skill_upload'` and `'skill_run'`.

## Entities

### `skills`

One installed skill (logical package) for an owner.

| Field                | Type                | Rules                                                                                                     |
| -------------------- | ------------------- | --------------------------------------------------------------------------------------------------------- |
| `id`                 | `text` PK           | UUID                                                                                                      |
| `owner_id`           | `text` NOT NULL     | FK → `user` ON DELETE CASCADE                                                                             |
| `name`               | `text` NOT NULL     | Agent Skills `name`; CHECK matches the spec (1–64, `[a-z0-9-]+`, no leading/trailing/consecutive hyphens) |
| `description`        | `text` NOT NULL     | Agent Skills `description`; CHECK `char_length(description) between 1 and 1024`                           |
| `source_kind`        | `skill_source_kind` | `github` or `zip`                                                                                         |
| `source_url`         | `text` NULL         | GitHub repo/tree URL when `source_kind = 'github'`; validated `https://` only                             |
| `current_version_id` | `text` NULL         | FK → `skill_versions` (nullable until the first approved version lands)                                   |
| `created_at`         | `timestamptz`       | NOT NULL, default `now()`                                                                                 |
| `updated_at`         | `timestamptz`       | NOT NULL, default `now()`                                                                                 |

Indexes: `(owner_id, name)` UNIQUE; `(owner_id, updated_at DESC)`.

### `skill_versions`

Immutable pinned snapshot of a skill folder.

| Field               | Type            | Rules                                                                                |
| ------------------- | --------------- | ------------------------------------------------------------------------------------ |
| `id`                | `text` PK       | UUID                                                                                 |
| `owner_id`          | `text` NOT NULL | FK → `user` ON DELETE CASCADE                                                        |
| `skill_id`          | `text` NOT NULL | FK → `skills` ON DELETE CASCADE                                                      |
| `pin`               | `text` NOT NULL | git commit SHA and/or content hash label; CHECK `char_length(pin) between 7 and 128` |
| `sha256`            | `text` NOT NULL | 64-char hex of the stored archive                                                    |
| `git_sha`           | `text` NULL     | 40-char hex when imported from GitHub                                                |
| `license`           | `text` NULL     | declared license or `"undeclared"`; CHECK null or `char_length <= 200`               |
| `compatibility`     | `text` NULL     | frontmatter value; CHECK null or `char_length <= 500`                                |
| `has_scripts`       | `boolean`       | NOT NULL                                                                             |
| `declared_hosts`    | `text` NULL     | JSON array of declared hostnames for Q20; empty or null means none                   |
| `archive_blob_path` | `text` NOT NULL | `skills/{ownerId}/{skillId}/{pin}-{sha256}.tgz`                                      |
| `skill_md_text`     | `text` NOT NULL | exact `SKILL.md` at this pin (for install review and activation)                     |
| `file_manifest`     | `text` NOT NULL | JSON list of relative paths and sizes                                                |
| `created_at`        | `timestamptz`   | NOT NULL, default `now()`                                                            |

Indexes: UNIQUE `(skill_id, sha256)`; `(owner_id, skill_id)`.

### `persona_skills`

Per-persona enablement of a pinned version.

| Field                        | Type                 | Rules                                                         |
| ---------------------------- | -------------------- | ------------------------------------------------------------- |
| `id`                         | `text` PK            | UUID                                                          |
| `owner_id`                   | `text` NOT NULL      | FK → `user` ON DELETE CASCADE                                 |
| `persona_id`                 | `text` NOT NULL      | FK → `personas` ON DELETE CASCADE                             |
| `skill_id`                   | `text` NOT NULL      | FK → `skills` ON DELETE CASCADE                               |
| `skill_version_id`           | `text` NOT NULL      | FK → `skill_versions` ON DELETE RESTRICT                      |
| `enabled`                    | `boolean`            | NOT NULL, default `true`                                      |
| `first_code_run_approved_at` | `timestamptz`        | NULL until the first code-run card for this pin is approved   |
| `network_mode`               | `skill_network_mode` | NOT NULL, default `deny_all`                                  |
| `allowed_hosts`              | `text` NULL          | JSON array; MUST be null unless `network_mode = 'allow_list'` |
| `created_at`                 | `timestamptz`        | NOT NULL, default `now()`                                     |
| `updated_at`                 | `timestamptz`        | NOT NULL, default `now()`                                     |

Indexes: UNIQUE `(persona_id, skill_id)`; `(owner_id, persona_id)`.

CHECK: `network_mode = 'deny_all' OR (allowed_hosts IS NOT NULL)`.

### `skill_proposals`

Pending install, first-code-run, or issue drafts (C-11).

| Field               | Type                    | Rules                                                      |
| ------------------- | ----------------------- | ---------------------------------------------------------- |
| `id`                | `text` PK               | UUID                                                       |
| `owner_id`          | `text` NOT NULL         | FK → `user` ON DELETE CASCADE                              |
| `persona_id`        | `text` NULL             | FK → `personas` ON DELETE CASCADE; required for `code_run` |
| `kind`              | `skill_proposal_kind`   |                                                            |
| `status`            | `skill_proposal_status` | default `proposed`                                         |
| `skill_id`          | `text` NULL             | set when known                                             |
| `skill_version_id`  | `text` NULL             |                                                            |
| `title`             | `text` NOT NULL         | CHECK `char_length(btrim(title)) between 1 and 200`        |
| `summary`           | `text` NULL             | CHECK null or `char_length <= 500`                         |
| `payload_blob_path` | `text` NOT NULL         | exact previewed content                                    |
| `sha256`            | `text` NOT NULL         | 64-char hex                                                |
| `decided_at`        | `timestamptz` NULL      | CHECK `decided_at IS NULL OR status <> 'proposed'`         |
| `created_at`        | `timestamptz`           | NOT NULL, default `now()`                                  |

### `skill_runs`

One sandbox execution.

| Field              | Type                 | Rules                                                                                                         |
| ------------------ | -------------------- | ------------------------------------------------------------------------------------------------------------- |
| `id`               | `text` PK            | UUID; also the run id shown on issue drafts                                                                   |
| `owner_id`         | `text` NOT NULL      | FK → `user` ON DELETE CASCADE                                                                                 |
| `persona_id`       | `text` NOT NULL      | FK → `personas` ON DELETE CASCADE                                                                             |
| `skill_id`         | `text` NOT NULL      | FK → `skills` ON DELETE CASCADE                                                                               |
| `skill_version_id` | `text` NOT NULL      | FK → `skill_versions` ON DELETE RESTRICT                                                                      |
| `conversation_id`  | `text` NULL          | FK → conversations, SET NULL                                                                                  |
| `status`           | `skill_run_status`   |                                                                                                               |
| `driver`           | `skill_run_driver`   | NOT NULL, default `studio`                                                                                    |
| `command`          | `text` NOT NULL      | approved command line; CHECK `char_length between 1 and 2000`                                                 |
| `network_mode`     | `skill_network_mode` | NOT NULL                                                                                                      |
| `allowed_hosts`    | `text` NULL          |                                                                                                               |
| `timeout_ms`       | `integer` NOT NULL   | CHECK `timeout_ms >= 1000 AND timeout_ms <= 300000` (cap 5 minutes unless owner later raises the product cap) |
| `sandbox_provider` | `text` NOT NULL      | e.g. `vercel`; CHECK `char_length <= 40`                                                                      |
| `sandbox_id`       | `text` NULL          | provider id; never a credential                                                                               |
| `sandbox_image`    | `text` NULL          | recorded for AnimSpec processor-type checks                                                                   |
| `sandbox_arch`     | `text` NULL          | e.g. `x86_64`, `arm64`                                                                                        |
| `exit_code`        | `integer` NULL       |                                                                                                               |
| `error`            | `text` NULL          | sanitized; no tokens or raw env                                                                               |
| `log_blob_path`    | `text` NULL          | stdout/stderr snapshot                                                                                        |
| `started_at`       | `timestamptz` NULL   |                                                                                                               |
| `finished_at`      | `timestamptz` NULL   |                                                                                                               |
| `created_at`       | `timestamptz`        | NOT NULL, default `now()`                                                                                     |

Indexes: `(owner_id, created_at DESC)`; `(owner_id, persona_id, created_at DESC)`.

### `skill_run_outputs`

Files produced by a run (chat delivery; optional 011 save).

| Field          | Type               | Rules                                                                                                                                     |
| -------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `id`           | `text` PK          | UUID                                                                                                                                      |
| `owner_id`     | `text` NOT NULL    | FK → `user` ON DELETE CASCADE                                                                                                             |
| `skill_run_id` | `text` NOT NULL    | FK → `skill_runs` ON DELETE CASCADE                                                                                                       |
| `filename`     | `text` NOT NULL    | sanitized `safeName`; CHECK `char_length between 1 and 200`                                                                               |
| `mime_type`    | `text` NOT NULL    | CHECK `char_length between 1 and 128`                                                                                                     |
| `byte_size`    | `integer` NOT NULL | CHECK `byte_size >= 0`                                                                                                                    |
| `sha256`       | `text` NOT NULL    | 64-char hex                                                                                                                               |
| `blob_path`    | `text` NOT NULL    | `skill-runs/{ownerId}/{runId}/{safeName}`                                                                                                 |
| `artifact_id`  | `text` NULL        | optional 011 artifact id if the owner saved it (no hard FK required if 011 tables are absent; add FK at implementation if 011 has landed) |
| `created_at`   | `timestamptz`      | NOT NULL, default `now()`                                                                                                                 |

### `skill_issue_exports`

Prepared / created GitHub issue drafts for a failed run.

| Field               | Type                 | Rules                                               |
| ------------------- | -------------------- | --------------------------------------------------- |
| `id`                | `text` PK            | UUID                                                |
| `owner_id`          | `text` NOT NULL      | FK → `user` ON DELETE CASCADE                       |
| `skill_run_id`      | `text` NOT NULL      | FK → `skill_runs` ON DELETE CASCADE                 |
| `tool_source_id`    | `text` NOT NULL      | connected GitHub MCP source                         |
| `fault`             | `skill_issue_fault`  |                                                     |
| `repository`        | `text` NOT NULL      | owner/name; CHECK `char_length between 3 and 200`   |
| `title`             | `text` NOT NULL      | CHECK `char_length(btrim(title)) between 1 and 200` |
| `body_blob_path`    | `text` NOT NULL      |                                                     |
| `sha256`            | `text` NOT NULL      |                                                     |
| `status`            | `skill_issue_status` |                                                     |
| `created_issue_url` | `text` NULL          | `https` only; required when `status = 'created'`    |
| `error`             | `text` NULL          | sanitized                                           |
| `created_at`        | `timestamptz`        | NOT NULL, default `now()`                           |

CHECK: `status <> 'created' OR created_issue_url IS NOT NULL`.

## 011 hook (Q19, recommended default)

When the owner saves a run file as an artifact, 013 calls 011's service (if present) or inserts into `artifacts` / `artifact_versions` with:

- `origin = 'skill_run'`
- `skill_run_id` = `skill_runs.id`
- `skill_name` = `skills.name`
- `skill_version` = `skill_versions.pin`

011 already reserves these columns and forbids auto-capture. 013 MUST NOT set them unless the owner explicitly saves. There is no 013 → 011 hard dependency for chat delivery.

## Real deletion (009 D3)

`deleteSkill`, `deleteSkillRunOutputs`, `deletePersonaRow`, and owner deletion MUST queue `archive_blob_path`, `payload_blob_path`, `log_blob_path`, `body_blob_path`, and every `skill_run_outputs.blob_path` into `pending_file_deletions` inside the transaction, then `drainPendingFileDeletions`.

## Rate limits

`RateAction` gains `'skill_upload'` (imports) and `'skill_run'` (sandbox starts). Issue filing and parent-repo search charge `'tool_execution'`.
