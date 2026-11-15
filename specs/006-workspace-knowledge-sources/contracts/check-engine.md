# Check Engine Contract: `runDriveCheck(db, ownerId, personaId, trigger)`

`lib/server/drive/check.ts`. Called by the tick step (scheduled) and by `checkDriveNow` (manual).

## Claim

- **Scheduled:** the tick lists `drive_check_settings` with `auto_check` and `next_check_at <= now` (oldest first). It claims each with:

  ```
  UPDATE … SET lease_until = now + 4 min
  WHERE persona_id = $1 AND (lease_until IS NULL OR lease_until < now)
  ```

  It does this for at most `DRIVE_CHECKS_PER_TICK = 2` personas, dispatched with `after()`, as for scheduled runs.

- **Manual:** the same lease claim; `conflict` if it's held.
- **Every check:** inserts a `drive_checks` row (`running`) and releases the lease when it finishes. An expired lease means a crashed check; the next claim starts a fresh check, and the old row is marked `failed` ("Interrupted").

## Order

1. **Preflight.** Find the persona's Drive tool sources from its `drive_files` and `drive_selections`. If one is missing, needs sign-in, is drifted, or has a required read tool off, then for that tool source: outcome `paused` with the reason, nothing removed (FR-011). Other tool sources continue.
2. **Folder selections**, each from its saved `cursor`:
   1. list the children (all pages, `search_files` with `parentId`);
   2. a known file with a newer `modified_time` → **reindex** (below);
   3. a known file missing from a complete listing → remove its membership; a source with no membership left → **remove** (`moved_out`);
   4. an unknown supported file → upsert a pending addition, unless it's already pending or was declined at the same `modified_time` (FR-010).
3. **File selections:** `get_file_metadata`.
   - newer → reindex;
   - `file_gone` → remove (`deleted_or_unshared`);
   - a type that's no longer supported → remove (`unsupported_now`).
4. **Finish:**
   - set `last_checked_at`;
   - write the counts;
   - outcome `complete`, or `partial` if the budget or a limit ended it early (the `cursor` is kept);
   - set `next_check_at = now + 24 h` after `complete`, or `now + 30 min` after `partial` or `paused`.

## Reindex

1. `read_file_content`.
2. Empty, `textFormattingNotSupported`, or over the size limit → the source keeps its current version; the check records `skipped` with the reason, and the source is marked `failed` with that reason only if it never had a ready version.
3. Otherwise, write the text to a new Blob path, then `requeueSource(db, ownerId, sourceId, { blobPath, byteSize, title })` (version + 1), then `enqueueIngest(…, 'refresh')`. Earlier citations keep their version (001; FR-008).
4. Update `drive_files.title`, `modified_time` and `mime_type`.

## Remove

`markSourceDeleted` (001: chunks removed, snapshots kept), then set `drive_files.removed_reason`. Only a check that **completed** its listing or got `file_gone` may remove. A paused, limited or failed call never removes anything (SC-004).

## Budgets and limits

- **Time:** 60 s of work per check; then stop at the next file boundary as `partial`.
- **`drive_limit`:** stop now as `partial` (FR-017), with no tight retry.
- **Calls:** each is charged to `tool_execution`. A rate-limit refusal ends the check as `partial`.

## Tick step

In `runTick` (`lib/server/schedules/tick.ts`), after the existing steps: "6. Drive checks", wrapped in try/log like the others, adding `driveChecks: number` to `TickSummary`. No new route, schedule or secret.
