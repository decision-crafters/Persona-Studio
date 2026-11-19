import "server-only";
import type { Db } from "../db/client";
import { getBlobStore } from "../blob";
import { logError } from "../log";
import { enqueueIngest } from "../queue";
import {
  getSource,
  listSources,
  markSourceDeleted,
  requeueSource,
} from "../repos/knowledge";
import {
  addSelectionFile,
  claimCheckLease,
  countSelectionsForSource,
  failStrandedChecks,
  finishCheck,
  insertCheck,
  listDriveFiles,
  listDueDriveChecks,
  listSelectionFiles,
  listSelections,
  releaseCheckLease,
  removeSelectionFile,
  updateDriveFile,
  upsertPending,
  type DriveFileRow,
} from "../repos/drive";
import {
  DriveError,
  withDriveSession,
  type DriveErrorCode,
  type DriveFile,
  type DriveSession,
} from "./client";
import {
  classifyFileCheck,
  nextCheckDelayMs,
  type CheckOutcome,
  type RemovedReason,
} from "./change-rules";
import { driveVersionPath, readDriveText } from "./index-file";
import { driveFileSupport, isDriveFolder } from "./types";

type FileResult = { file: DriveFile } | { error: DriveErrorCode };
/** A stand-in row for errors that aren't about one file (a listing or the session). */
const EMPTY = { modifiedTime: new Date(0) } as DriveFileRow;

/**
 * The Drive change check (006 US2, contracts/check-engine.md). One check per persona at
 * a time, guarded by a lease. File selections are checked with get_file_metadata; a newer
 * modifiedTime is indexed as a new version, a gone file is removed with a reason, and a
 * sign-in problem, drift or limit pauses or stops the check without removing anything
 * (SC-004). Folder selections join in US3.
 */
export const DRIVE_CHECKS_PER_TICK = 2;
export const DRIVE_LEASE_MS = 4 * 60_000;
export const DRIVE_CHECK_BUDGET_MS = 60_000;

export type DriveCheckResult =
  | { outcome: "conflict"; reason?: string }
  | {
      outcome: Exclude<CheckOutcome, "running">;
      checkId: string;
      changed: number;
      removed: number;
      skipped: number;
      addedPending: number;
      reason?: string;
    };

const PAUSE_REASON: Partial<Record<DriveErrorCode, string>> = {
  sign_in_needed: "Google Drive needs you to sign in again.",
  drive_tool_drifted:
    "Google Drive's tools changed. Review the change in the Tools tab.",
  drive_tool_off: "A Google Drive tool this needs is turned off.",
  drive_tool_missing: "Google Drive is no longer connected for this persona.",
};
const PARTIAL_REASON: Partial<Record<DriveErrorCode, string>> = {
  drive_limit:
    "Google Drive's rate limit or quota was reached. The next check continues.",
  rate_limited:
    "You've hit the limit for tool calls. The next check continues.",
};

function reasonFor(kind: "pause" | "partial", code: DriveErrorCode) {
  return (
    (kind === "pause" ? PAUSE_REASON[code] : PARTIAL_REASON[code]) ??
    "Google Drive didn't answer. The next check tries again."
  );
}

export async function runDriveCheck(
  db: Db,
  ownerId: string,
  personaId: string,
  trigger: "scheduled" | "manual",
  opts: { now?: () => Date; budgetMs?: number } = {},
): Promise<DriveCheckResult> {
  const clock = opts.now ?? (() => new Date());
  const now = clock();
  if (!(await claimCheckLease(db, ownerId, personaId, now, DRIVE_LEASE_MS)))
    return { outcome: "conflict" };
  await failStrandedChecks(db, ownerId, personaId);
  const check = await insertCheck(db, ownerId, personaId, trigger);
  const counts = { changed: 0, removed: 0, skipped: 0, addedPending: 0 };
  let paused: string | undefined;
  let partial: string | undefined;
  const started = Date.now();
  const budget = opts.budgetMs ?? DRIVE_CHECK_BUDGET_MS;

  try {
    const live = new Set(
      (await listSources(db, ownerId, personaId)).map((s) => s.id),
    );
    const files = (await listDriveFiles(db, ownerId, personaId)).filter(
      (f) => live.has(f.sourceId) && !f.removedReason,
    );
    const folders = (await listSelections(db, ownerId, personaId)).filter(
      (s) => s.kind === "folder",
    );
    const byDriveId = new Map(files.map((f) => [f.driveFileId, f]));
    const sourceIds = new Set<string | null>([
      ...files.map((f) => f.toolSourceId),
      ...folders.map((f) => f.toolSourceId),
    ]);

    /** Applies one file's decision. Returns "stop" when the check must stop here. */
    const apply = async (
      session: DriveSession,
      file: DriveFileRow,
      result: FileResult,
    ): Promise<"stop" | void> => {
      const decision = classifyFileCheck(file, result);
      if (decision.kind === "pause") {
        paused ??= reasonFor("pause", decision.code);
        return "stop";
      }
      if (decision.kind === "partial") {
        partial ??= reasonFor("partial", decision.code);
        return "stop";
      }
      if (decision.kind === "remove") {
        await removeDriveSource(file, decision.reason);
        return;
      }
      if (decision.kind === "reindex" && "file" in result) {
        const reindexed = await reindex(
          db,
          ownerId,
          session,
          file,
          result.file,
        );
        if (reindexed) counts.changed++;
        else counts.skipped++;
      }
      await updateDriveFile(db, ownerId, file.sourceId, {
        lastCheckedAt: clock(),
      });
    };
    const removeDriveSource = async (
      file: DriveFileRow,
      reason: RemovedReason,
    ) => {
      await markSourceDeleted(db, ownerId, file.sourceId);
      await updateDriveFile(db, ownerId, file.sourceId, {
        removedReason: reason,
        lastCheckedAt: clock(),
      });
      byDriveId.delete(file.driveFileId);
      counts.removed++;
    };
    const outOfTime = () => {
      if (Date.now() - started < budget) return false;
      partial = "The check ran out of time. The next check continues.";
      return true;
    };

    for (const toolSourceId of sourceIds) {
      if (partial) break;
      if (!toolSourceId) {
        paused ??= PAUSE_REASON.drive_tool_missing;
        continue;
      }
      const handled = new Set<string>();
      try {
        await withDriveSession(db, ownerId, toolSourceId, async (session) => {
          // 1. Folder selections (US3): one complete listing each, or nothing changes.
          for (const folder of folders.filter(
            (f) => f.toolSourceId === toolSourceId,
          )) {
            if (outOfTime()) return;
            let children: DriveFile[];
            try {
              children = (await session.listAllChildren(folder.driveId)).filter(
                (c) => !isDriveFolder(c.mimeType),
              );
            } catch (e) {
              if (!(e instanceof DriveError)) throw e;
              // A listing error is about the folder, never one file: nothing is removed.
              const decision = classifyFileCheck(EMPTY, { error: e.code });
              if (decision.kind === "pause") {
                paused ??= reasonFor("pause", decision.code);
                return;
              }
              if (decision.kind === "partial") {
                partial ??= reasonFor("partial", decision.code);
                return;
              }
              counts.skipped++;
              continue;
            }
            const listed = new Map(children.map((c) => [c.id, c]));
            // Files no longer in the complete listing leave this selection.
            for (const sourceId of await listSelectionFiles(
              db,
              ownerId,
              folder.id,
            )) {
              const member = files.find((f) => f.sourceId === sourceId);
              if (!member || listed.has(member.driveFileId)) continue;
              await removeSelectionFile(db, ownerId, folder.id, sourceId);
              // Still selected elsewhere (added on its own, or another folder): its own
              // metadata check below decides (006 live check L6).
              if ((await countSelectionsForSource(db, ownerId, sourceId)) > 0)
                continue;
              handled.add(sourceId);
              await removeDriveSource(
                member,
                await leftFolderReason(session, member.driveFileId),
              );
            }
            for (const child of children) {
              if (outOfTime()) return;
              const known = byDriveId.get(child.id);
              if (known) {
                await addSelectionFile(db, ownerId, folder.id, known.sourceId);
                if (handled.has(known.sourceId)) continue;
                handled.add(known.sourceId);
                if ((await apply(session, known, { file: child })) === "stop")
                  return;
                continue;
              }
              // A new supported file waits for the owner (FR-010).
              if (
                !driveFileSupport({
                  title: child.title,
                  mimeType: child.mimeType,
                }).supported
              )
                continue;
              const pending = await upsertPending(db, ownerId, {
                personaId,
                selectionId: folder.id,
                driveFileId: child.id,
                title: child.title,
                mimeType: child.mimeType,
                modifiedTime: new Date(child.modifiedTime),
              });
              if (pending?.status === "pending") counts.addedPending++;
            }
          }
          // 2. Files not seen in a folder listing: one metadata call each.
          for (const file of files) {
            if (
              file.toolSourceId !== toolSourceId ||
              handled.has(file.sourceId)
            )
              continue;
            if (!byDriveId.has(file.driveFileId)) continue;
            if (outOfTime()) return;
            let result: FileResult;
            try {
              result = { file: await session.getMetadata(file.driveFileId) };
            } catch (e) {
              if (!(e instanceof DriveError)) throw e;
              result = { error: e.code };
            }
            if ((await apply(session, file, result)) === "stop") return;
          }
        });
      } catch (e) {
        if (!(e instanceof DriveError)) throw e;
        const decision = classifyFileCheck(EMPTY, { error: e.code });
        if (decision.kind === "pause")
          paused ??= reasonFor("pause", decision.code);
        else partial ??= reasonFor("partial", e.code);
      }
    }
  } catch (e) {
    logError("drive.check", e, { checkId: check.id });
    await finishCheck(db, ownerId, check.id, {
      outcome: "failed",
      reason: "The check failed. The next check tries again.",
      ...counts,
    });
    await releaseCheckLease(
      db,
      ownerId,
      personaId,
      new Date(now.getTime() + nextCheckDelayMs("failed")),
    );
    return {
      outcome: "failed",
      checkId: check.id,
      ...counts,
      reason: "The check failed. The next check tries again.",
    };
  }

  const outcome: Exclude<CheckOutcome, "running"> = paused
    ? "paused"
    : partial
      ? "partial"
      : "complete";
  const reason = paused ?? partial;
  await finishCheck(db, ownerId, check.id, {
    outcome,
    ...counts,
    ...(reason ? { reason } : {}),
  });
  await releaseCheckLease(
    db,
    ownerId,
    personaId,
    new Date(now.getTime() + nextCheckDelayMs(outcome)),
  );
  return {
    outcome,
    checkId: check.id,
    ...counts,
    ...(reason ? { reason } : {}),
  };
}

/**
 * Reads a changed file and queues it as the source's next version. Unreadable or
 * oversized text keeps the current version (nothing partial is indexed); returns false.
 */
async function reindex(
  db: Db,
  ownerId: string,
  session: DriveSession,
  file: DriveFileRow,
  latest: { title: string; mimeType: string; modifiedTime: string },
): Promise<boolean> {
  const text = await readDriveText(session, file.driveFileId);
  if (!text.ok) return false;
  const current = await getSource(db, ownerId, file.sourceId);
  if (!current) return false;
  const blobPath = driveVersionPath(
    ownerId,
    file.personaId,
    file.sourceId,
    current.version + 1,
  );
  await getBlobStore().put(blobPath, text.bytes, "text/plain");
  const row = await requeueSource(db, ownerId, file.sourceId, {
    blobPath,
    byteSize: text.bytes.byteLength,
    title: latest.title,
  });
  if (!row) return false;
  await updateDriveFile(db, ownerId, file.sourceId, {
    title: latest.title,
    mimeType: latest.mimeType,
    modifiedTime: new Date(latest.modifiedTime),
  });
  await enqueueIngest({
    v: 1,
    ownerId,
    personaId: file.personaId,
    sourceId: file.sourceId,
    sourceVersion: row.version,
    reason: "refresh",
  });
  return true;
}

/**
 * The tick's Drive step: runs the checks of up to DRIVE_CHECKS_PER_TICK due personas.
 * Returns how many ran. Each check claims its own lease, so overlapping ticks can't run
 * the same persona twice.
 */
export async function runDueDriveChecks(
  db: Db,
  opts: { now?: () => Date } = {},
): Promise<number> {
  const now = (opts.now ?? (() => new Date()))();
  let ran = 0;
  for (const due of await listDueDriveChecks(db, now, DRIVE_CHECKS_PER_TICK)) {
    try {
      const r = await runDriveCheck(
        db,
        due.ownerId,
        due.personaId,
        "scheduled",
        {
          now: () => now,
        },
      );
      if (r.outcome !== "conflict") ran++;
    } catch (e) {
      logError("drive.tick", e, { personaId: due.personaId });
    }
  }
  return ran;
}

/**
 * Why a file left a folder's complete listing: trashed or gone when Google says so (006
 * live check L6), otherwise moved out. A failed lookup still removes it as moved out,
 * since the listing was complete.
 */
async function leftFolderReason(
  session: DriveSession,
  driveFileId: string,
): Promise<RemovedReason> {
  try {
    const meta = await session.getMetadata(driveFileId);
    return meta.trashed ? "trashed" : "moved_out";
  } catch (e) {
    if (e instanceof DriveError && e.code === "file_gone")
      return "deleted_or_unshared";
    return "moved_out";
  }
}
