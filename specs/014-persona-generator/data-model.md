# Data Model: Persona Generator (014)

**Date**: 2026-11-22 | **Spec**: [spec.md](./spec.md)

This feature reuses `personas`, `persona_versions`, `knowledge_sources`, `rooms`, and 003 run tables. It adds one enum value, two tables, and a rate-limit action. Migration number is assigned at implementation time (after the then-highest migration on `main`).

## Enums (changed)

| Enum                      | Change                                             | Notes                                                                        |
| ------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------- |
| `persona_version_origin`  | add `generator`                                    | First version of a persona created from an approved generator proposal (Q28) |
| `persona_proposal_status` | new: `proposed` · `approved` · `declined`          | Same vocabulary as other proposal tables                                     |
| `workshop_vote_decision`  | new: `accept` · `request_changes`                  | One member's vote on the current draft                                       |
| `workshop_role`           | new: `builder` · `spark` · `ground` · `continuity` | Seed role; null on ordinary personas                                         |

`rate_limit_counters_action` gains `'persona_proposal'` and `'workshop_start'`.

## Entities

### `personas` (existing, extended)

| Column          | Type                 | Notes                                                                                         |
| --------------- | -------------------- | --------------------------------------------------------------------------------------------- |
| (existing cols) |                      | Unchanged field limits                                                                        |
| `workshop_role` | `workshop_role` NULL | Set only on the four seed personas. Unique per owner where not null: at most one of each role |

Reset-workshop restores shipped souls for rows that still have these roles. A missing role is re-seeded; an owner-created persona without a role is never overwritten (FR-002, edge cases).

### `persona_versions` (existing)

The first version of a persona created from this feature uses `origin = 'generator'`. No other origin is written by 014.

### `persona_proposals`

Pending, approved, or declined requests to create a persona (and optional knowledge files). Nothing reaches `personas` or `knowledge_sources` until the owner approves a valid draft (C-11, Constitution IV).

| Column                 | Type                      | Notes                                                                                         |
| ---------------------- | ------------------------- | --------------------------------------------------------------------------------------------- |
| `id`                   | `text` PK                 |                                                                                               |
| `owner_id`             | `text` NOT NULL           | Always first in repo methods                                                                  |
| `persona_id`           | `text` NULL               | The builder (or other proposing persona). Not a target: v1 is create-only                     |
| `room_id`              | `text` NULL               | Set for a workshop proposal; null for standalone                                              |
| `run_id`               | `text` NULL               | The 003 run, when the proposal came from a workshop run                                       |
| `message_id`           | `text` NOT NULL           | Assistant message that carries the card                                                       |
| `draft_blob_path`      | `text` NOT NULL           | Private Blob path: `persona-proposals/{ownerId}/{id}.json` (fields + knowledge file payloads) |
| `draft_sha256`         | `text` NOT NULL           | Hash of the stored draft, for the card and the pre-save re-check                              |
| `unsupported_snapshot` | `jsonb` NOT NULL          | Default `[]`; the unsupported list at proposal time                                           |
| `is_valid`             | `boolean` NOT NULL        | `true` only when parse succeeded and `unsupported_snapshot` is empty                          |
| `disagreements`        | `jsonb` NOT NULL          | Default `[]`; `{ personaId, decision, reason }[]` copied from votes at propose time           |
| `status`               | `persona_proposal_status` | Default `proposed`                                                                            |
| `created_persona_id`   | `text` NULL               | Set on approve; the new persona                                                               |
| `decided_at`           | `timestamptz` NULL        |                                                                                               |
| `created_at`           | `timestamptz` NOT NULL    |                                                                                               |
| `updated_at`           | `timestamptz` NOT NULL    |                                                                                               |

Constraints:

- Status transitions are a conditional claim: `UPDATE ... WHERE status = 'proposed'`.
- Approve is refused unless `is_valid` is true after applying any owner edits (re-parsed immediately before save).
- At most one `proposed` row per `run_id` (when `run_id` is not null). A later propose in the same run updates that row rather than inserting a second pending save.
- Standalone proposals have `room_id` and `run_id` null; they do not use the one-per-run rule.

### `workshop_votes`

| Column         | Type                     | Notes                                             |
| -------------- | ------------------------ | ------------------------------------------------- |
| `id`           | `text` PK                |                                                   |
| `owner_id`     | `text` NOT NULL          |                                                   |
| `run_id`       | `text` NOT NULL          | The 003 run                                       |
| `room_id`      | `text` NOT NULL          |                                                   |
| `persona_id`   | `text` NOT NULL          | The member who voted; cannot be another member    |
| `decision`     | `workshop_vote_decision` |                                                   |
| `reason`       | `text` NOT NULL          | Short reason; empty allowed only for `accept`     |
| `draft_sha256` | `text` NULL              | When present, the vote applies to this draft hash |
| `created_at`   | `timestamptz` NOT NULL   |                                                   |

Constraints:

- Unique `(run_id, persona_id)` for the current draft: a later vote from the same member replaces the earlier one for that run and draft hash (or replaces the run's current vote when hash is null).
- `propose_persona` in a workshop run reads these rows. It is refused unless every current room member has `accept` on the current draft, or the run has already ended on a limit.

### Knowledge payloads

Knowledge files live inside the proposal's `draft_blob_path` JSON (`knowledgeFiles: { filename, content, mime }[]`) until approve. On approve they become ordinary `knowledge_sources` (kind `markdown` or `text`) on `created_persona_id`, going through the existing ingest path. They are not written earlier. v1 allows only Markdown and plain text, within existing size and count limits.

## Rate limits

`persona_proposal` caps how many proposals a persona can open in a window (same order of magnitude as other proposal actions). `workshop_start` caps how many workshop runs an owner can start in a window. Exact numbers are chosen at implementation to match neighbouring actions and recorded in `.env.example`.

## Real deletion (009 D3)

1. **`deletePersonaProposal` / decide decline**: if a blob should go, enqueue `draft_blob_path` into `pending_file_deletions` only when no longer needed for audit of a decided row; decided rows keep the blob until the proposal row itself is deleted with the owner.
2. **`deletePersonaRow`**: also collect `persona_proposals.draft_blob_path` where `persona_id` or `created_persona_id` matches, and `workshop_votes` for that persona, then delete those rows.
3. **`deleteRoom`**: collect proposals and votes for that `room_id` the same way. Already-created personas are not deleted (they are independent of the workshop room).
4. After commit, call `drainPendingFileDeletions(db, ownerId)`.

## Hooks and non-goals

- No foreign key to 013 or 011. Overflow knowledge is 001 knowledge, not an artifact, unless the owner later saves something to Artifacts themselves.
- No `target_persona_id`. v1 cannot revise an existing persona.
- 002 room outcomes are unchanged and never write to these tables.
