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
  claimCheckLease,
  failStrandedChecks,
  finishCheck,
  insertCheck,
  listDriveFiles,
  listDueDriveChecks,
  releaseCheckLease,
  updateDriveFile,
  type DriveFileRow,
} from "../repos/drive";
import { DriveError, withDriveSession, type DriveErrorCode } from "./client";
import {
  classifyFileCheck,
  nextCheckDelayMs,
  type CheckOutcome,
} from "./change-rules";
import { driveVersionPath, readDriveText } from "./index-file";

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
    const bySource = new Map<string | null, DriveFileRow[]>();
    for (const f of files)
      bySource.set(f.toolSourceId, [
        ...(bySource.get(f.toolSourceId) ?? []),
        f,
      ]);

    for (const [toolSourceId, group] of bySource) {
      if (partial) break;
      if (!toolSourceId) {
        paused ??= PAUSE_REASON.drive_tool_missing;
        continue;
      }
      try {
        await withDriveSession(db, ownerId, toolSourceId, async (session) => {
          for (const file of group) {
            if (Date.now() - started >= budget) {
              partial = "The check ran out of time. The next check continues.";
              return;
            }
            let result:
              | { file: Awaited<ReturnType<typeof session.getMetadata>> }
              | { error: DriveErrorCode };
            try {
              result = { file: await session.getMetadata(file.driveFileId) };
            } catch (e) {
              if (!(e instanceof DriveError)) throw e;
              result = { error: e.code };
            }
            const decision = classifyFileCheck(file, result);
            if (decision.kind === "pause") {
              paused ??= reasonFor("pause", decision.code);
              return;
            }
            if (decision.kind === "partial") {
              partial ??= reasonFor("partial", decision.code);
              return;
            }
            if (decision.kind === "remove") {
              await markSourceDeleted(db, ownerId, file.sourceId);
              await updateDriveFile(db, ownerId, file.sourceId, {
                removedReason: decision.reason,
                lastCheckedAt: clock(),
              });
              counts.removed++;
              continue;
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
          }
        });
      } catch (e) {
        if (!(e instanceof DriveError)) throw e;
        const decision = classifyFileCheck(
          { modifiedTime: new Date(0) },
          { error: e.code },
        );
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
  session: Parameters<Parameters<typeof withDriveSession>[3]>[0],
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
