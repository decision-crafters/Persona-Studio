# Data Model: Security Hardening and Release Readiness (009)

Most of this feature's "data" is tracked documents, not database rows. The database changes are
the encryption envelope (no schema change), two small tables for rate limits and pending file
deletions, and Better Auth's rate-limit table.

## Documents (tracked in the repository)

### Threat-model row (`threat-model.md`)

| Field    | Rule                                                                                                                                          |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| id       | Area letter + number (O, S, K, P, I, U, D, L), unique, never reused                                                                           |
| risk     | One sentence                                                                                                                                  |
| attacker | One or more of A1–A6                                                                                                                          |
| control  | What stops it, naming the code location in research.md                                                                                        |
| test     | Test file and name, or "new" with a task id, or "n/a" for accepted rows                                                                       |
| status   | `open` → `closed` (test passes and was shown to fail with the control removed) or `accepted`; `deferred to R11` for write-tool execution rows |

State transitions: `open → closed` needs a removal-check entry in `reviews/removal-checks.md`.
`open → accepted` needs a signed row in Accepted risks. `closed → open` happens when the test is
removed or the control changes without re-running the check.

### Removal-check log (`reviews/removal-checks.md`)

One entry per closed row: row id, the commit, the control that was disabled (described, not
committed), the failing test output summary, and the date. Satisfies FR-003 and SC-002.

### Review record (`reviews/write-tools.md`)

| Field    | Rule                                                                                        |
| -------- | ------------------------------------------------------------------------------------------- |
| scope    | PR numbers and threat-model rows covered (at least O1–O7, S1, K1–K5, P1–P7, I1–I3)          |
| reviewer | Name and a link to their recorded GitHub PR review with written comments                    |
| author   | Who wrote the reviewed code (agent or person); must differ from the reviewer (Q14 decision) |
| findings | Each with severity and resolution                                                           |
| outcome  | `passed` or `changes requested`; date                                                       |

R11 starts only when outcome is `passed` and every write-tool row is closed or accepted (FR-006).

### Release inventory (`release/inventory.md`)

- **Files**: every tracked path with a disposition (`publish`, `rewrite`, `remove`) and a reason
  for anything not `publish`.
- **History**: authors (identity, commit count, disposition), subject prefixes, deploy and
  hosting references, scan findings (rule, commit, file, verified false positive or rotated).
- Generated for the full history now; generated again for the published tree if Q10 chooses a
  fresh repository.

### Licence report (`THIRD_PARTY_NOTICES.md` + CI output)

Per production dependency: name, version, licence, `allowed` | `accepted (reason)` | `flagged`.

## Database

### Encrypted secret envelope (no schema change; `bytea` columns stay)

| Version | Layout                                            | Notes                                                                |
| ------- | ------------------------------------------------- | -------------------------------------------------------------------- |
| 1       | `0x01 · iv(12) · tag(16) · ciphertext`            | Read-only after this feature; decrypted with current or previous key |
| 2       | `0x02 · keyId(4) · iv(12) · tag(16) · ciphertext` | Written by every encrypt; `keyId` = first 4 bytes of SHA-256(key)    |

Keys: `APP_ENCRYPTION_KEY` (current, required) and `APP_ENCRYPTION_KEY_PREVIOUS` (optional,
only during rotation). Decrypting a version 2 value whose key id matches neither key fails
closed with a plain error.

### `rate_limit_counters` (new)

| Column       | Type        | Rule                                                  |
| ------------ | ----------- | ----------------------------------------------------- |
| owner_id     | text        | Owner scope (C-03)                                    |
| action       | text        | `chat_reply` · `tool_execution` · `source_ingest`     |
| window_start | timestamptz | Start of the fixed window                             |
| count        | integer     | Incremented with a conditional upsert; never negative |

Primary key `(owner_id, action, window_start)`. Rows older than two windows are deleted
opportunistically.

### `pending_file_deletions` (new)

| Column     | Type        | Rule                               |
| ---------- | ----------- | ---------------------------------- |
| path       | text        | Storage path; primary key          |
| owner_id   | text        | Owner scope                        |
| attempts   | integer     | Incremented on each failed delete  |
| created_at | timestamptz | When the database delete committed |

Written in the same transaction as a persona hard delete; drained after commit and retried on
later deletes or on startup.

### Better Auth rate limit

Better Auth's database rate-limit storage (its own `rateLimit` table, created by its migration)
replaces the in-memory default, so limits hold across serverless instances.
