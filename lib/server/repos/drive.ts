import "server-only";
import { randomUUID } from "node:crypto";
import {
  and,
  asc,
  count,
  desc,
  eq,
  isNull,
  lt,
  lte,
  or,
  sql,
} from "drizzle-orm";
import type { Db } from "../db/client";
import {
  driveCheckSettings,
  driveChecks,
  driveDocumentCreations,
  driveFiles,
  drivePendingAdditions,
  driveSelectionFiles,
  driveSelections,
  personas,
} from "../db/schema";

/**
 * Owner-scoped Drive repositories (006 data-model.md, FR-016). ownerId is always the
 * first filter; a row of another owner resolves to nothing and changes nothing.
 */
export type DriveFileRow = typeof driveFiles.$inferSelect;
export type DriveSelectionRow = typeof driveSelections.$inferSelect;
export type DrivePendingRow = typeof drivePendingAdditions.$inferSelect;
export type DriveCheckSettingsRow = typeof driveCheckSettings.$inferSelect;
export type DriveCheckRow = typeof driveChecks.$inferSelect;
export type DriveCreationRow = typeof driveDocumentCreations.$inferSelect;

// --- drive_files ---

export async function insertDriveFile(
  db: Db,
  ownerId: string,
  input: Omit<
    typeof driveFiles.$inferInsert,
    "ownerId" | "lastCheckedAt" | "removedReason" | "removedDismissed"
  >,
) {
  const [row] = await db
    .insert(driveFiles)
    .values({ ...input, ownerId })
    .returning();
  return row;
}

export async function getDriveFile(db: Db, ownerId: string, sourceId: string) {
  const [row] = await db
    .select()
    .from(driveFiles)
    .where(
      and(eq(driveFiles.ownerId, ownerId), eq(driveFiles.sourceId, sourceId)),
    );
  return row ?? null;
}

/** The persona's source for one Drive file, if it has one (FR-013, US1-5). */
export async function findDriveFile(
  db: Db,
  ownerId: string,
  personaId: string,
  driveFileId: string,
) {
  const [row] = await db
    .select()
    .from(driveFiles)
    .where(
      and(
        eq(driveFiles.ownerId, ownerId),
        eq(driveFiles.personaId, personaId),
        eq(driveFiles.driveFileId, driveFileId),
      ),
    );
  return row ?? null;
}

export async function listDriveFiles(
  db: Db,
  ownerId: string,
  personaId: string,
) {
  return db
    .select()
    .from(driveFiles)
    .where(
      and(eq(driveFiles.ownerId, ownerId), eq(driveFiles.personaId, personaId)),
    );
}

/** Every Drive file of the owner (the studio's first load, across personas). */
export async function listDriveFilesForOwner(db: Db, ownerId: string) {
  return db.select().from(driveFiles).where(eq(driveFiles.ownerId, ownerId));
}

export async function updateDriveFile(
  db: Db,
  ownerId: string,
  sourceId: string,
  patch: Partial<
    Pick<
      DriveFileRow,
      | "toolSourceId"
      | "title"
      | "mimeType"
      | "viewUrl"
      | "modifiedTime"
      | "lastCheckedAt"
      | "removedReason"
      | "removedDismissed"
    >
  >,
) {
  await db
    .update(driveFiles)
    .set(patch)
    .where(
      and(eq(driveFiles.ownerId, ownerId), eq(driveFiles.sourceId, sourceId)),
    );
}

/**
 * Deletes a Drive file row (its memberships cascade). Used when the owner adds a file
 * again after its source was removed; the removed source keeps its snapshots (001).
 */
export async function deleteDriveFile(
  db: Db,
  ownerId: string,
  sourceId: string,
) {
  await db
    .delete(driveFiles)
    .where(
      and(eq(driveFiles.ownerId, ownerId), eq(driveFiles.sourceId, sourceId)),
    );
}

// --- drive_selections and memberships ---

export async function insertSelection(
  db: Db,
  ownerId: string,
  input: {
    personaId: string;
    toolSourceId: string | null;
    kind: "file" | "folder";
    driveId: string;
    title: string;
    confirmedAt?: Date;
  },
) {
  const confirmedAt = input.confirmedAt ?? new Date();
  // Selecting the same file or folder again is a fresh confirmation of the same row.
  const [row] = await db
    .insert(driveSelections)
    .values({ id: randomUUID(), ownerId, ...input, confirmedAt })
    .onConflictDoUpdate({
      target: [
        driveSelections.personaId,
        driveSelections.kind,
        driveSelections.driveId,
      ],
      set: {
        confirmedAt,
        title: input.title,
        toolSourceId: input.toolSourceId,
      },
      setWhere: eq(driveSelections.ownerId, ownerId),
    })
    .returning();
  if (!row) throw new Error("Selection belongs to another owner");
  return row;
}

export async function getSelection(db: Db, ownerId: string, id: string) {
  const [row] = await db
    .select()
    .from(driveSelections)
    .where(
      and(eq(driveSelections.ownerId, ownerId), eq(driveSelections.id, id)),
    );
  return row ?? null;
}

export async function listSelections(
  db: Db,
  ownerId: string,
  personaId: string,
) {
  return db
    .select()
    .from(driveSelections)
    .where(
      and(
        eq(driveSelections.ownerId, ownerId),
        eq(driveSelections.personaId, personaId),
      ),
    )
    .orderBy(driveSelections.createdAt);
}

export async function updateSelectionCursor(
  db: Db,
  ownerId: string,
  id: string,
  cursor: { pageToken?: string } | null,
) {
  await db
    .update(driveSelections)
    .set({ cursor })
    .where(
      and(eq(driveSelections.ownerId, ownerId), eq(driveSelections.id, id)),
    );
}

/** Deletes a selection (its memberships cascade). Returns whether a row went. */
export async function deleteSelection(db: Db, ownerId: string, id: string) {
  const rows = await db
    .delete(driveSelections)
    .where(
      and(eq(driveSelections.ownerId, ownerId), eq(driveSelections.id, id)),
    )
    .returning({ id: driveSelections.id });
  return rows.length > 0;
}

export async function addSelectionFile(
  db: Db,
  ownerId: string,
  selectionId: string,
  sourceId: string,
) {
  // Both rows must be the owner's; a foreign id adds nothing.
  const [selection, file] = await Promise.all([
    getSelection(db, ownerId, selectionId),
    getDriveFile(db, ownerId, sourceId),
  ]);
  if (!selection || !file || selection.personaId !== file.personaId)
    return false;
  await db
    .insert(driveSelectionFiles)
    .values({ selectionId, sourceId, ownerId })
    .onConflictDoNothing();
  return true;
}

export async function removeSelectionFile(
  db: Db,
  ownerId: string,
  selectionId: string,
  sourceId: string,
) {
  await db
    .delete(driveSelectionFiles)
    .where(
      and(
        eq(driveSelectionFiles.ownerId, ownerId),
        eq(driveSelectionFiles.selectionId, selectionId),
        eq(driveSelectionFiles.sourceId, sourceId),
      ),
    );
}

/** Source ids a selection includes. */
export async function listSelectionFiles(
  db: Db,
  ownerId: string,
  selectionId: string,
) {
  const rows = await db
    .select({ sourceId: driveSelectionFiles.sourceId })
    .from(driveSelectionFiles)
    .where(
      and(
        eq(driveSelectionFiles.ownerId, ownerId),
        eq(driveSelectionFiles.selectionId, selectionId),
      ),
    );
  return rows.map((r) => r.sourceId);
}

/** How many selections still include a source; 0 means it may be removed (FR-013). */
export async function countSelectionsForSource(
  db: Db,
  ownerId: string,
  sourceId: string,
) {
  const [row] = await db
    .select({ n: count() })
    .from(driveSelectionFiles)
    .where(
      and(
        eq(driveSelectionFiles.ownerId, ownerId),
        eq(driveSelectionFiles.sourceId, sourceId),
      ),
    );
  return Number(row?.n ?? 0);
}

// --- drive_pending_additions (FR-010) ---

/**
 * Records a new file found in a folder. A pending row stays pending; a declined row comes
 * back as pending only when the file changed since it was declined. Returns the row, or
 * null when nothing changed.
 */
export async function upsertPending(
  db: Db,
  ownerId: string,
  input: {
    personaId: string;
    selectionId: string;
    driveFileId: string;
    title: string;
    mimeType: string;
    modifiedTime: Date;
  },
) {
  const selection = await getSelection(db, ownerId, input.selectionId);
  if (!selection || selection.personaId !== input.personaId) return null;
  const [row] = await db
    .insert(drivePendingAdditions)
    .values({ id: randomUUID(), ownerId, ...input })
    .onConflictDoUpdate({
      target: [
        drivePendingAdditions.selectionId,
        drivePendingAdditions.driveFileId,
      ],
      set: {
        title: input.title,
        mimeType: input.mimeType,
        modifiedTime: input.modifiedTime,
        status: sql`case when ${drivePendingAdditions.status} = 'declined' then 'pending'::drive_pending_status else ${drivePendingAdditions.status} end`,
        decidedAt: sql`case when ${drivePendingAdditions.status} = 'declined' then null else ${drivePendingAdditions.decidedAt} end`,
      },
      setWhere: sql`${drivePendingAdditions.ownerId} = ${ownerId} and ${drivePendingAdditions.status} <> 'confirmed' and ${drivePendingAdditions.modifiedTime} < ${input.modifiedTime}`,
    })
    .returning();
  return row ?? null;
}

export async function listPending(db: Db, ownerId: string, personaId: string) {
  return db
    .select()
    .from(drivePendingAdditions)
    .where(
      and(
        eq(drivePendingAdditions.ownerId, ownerId),
        eq(drivePendingAdditions.personaId, personaId),
        eq(drivePendingAdditions.status, "pending"),
      ),
    )
    .orderBy(drivePendingAdditions.createdAt);
}

export async function getPending(db: Db, ownerId: string, id: string) {
  const [row] = await db
    .select()
    .from(drivePendingAdditions)
    .where(
      and(
        eq(drivePendingAdditions.ownerId, ownerId),
        eq(drivePendingAdditions.id, id),
      ),
    );
  return row ?? null;
}

/** Puts a pending row back (an addition that failed after its claim). */
export async function setPendingStatus(
  db: Db,
  ownerId: string,
  id: string,
  status: DrivePendingRow["status"],
) {
  await db
    .update(drivePendingAdditions)
    .set({ status, decidedAt: status === "pending" ? null : new Date() })
    .where(
      and(
        eq(drivePendingAdditions.ownerId, ownerId),
        eq(drivePendingAdditions.id, id),
      ),
    );
}

/** Claims `pending → confirmed|declined` once. False when already decided or not owned. */
export async function claimPending(
  db: Db,
  ownerId: string,
  id: string,
  decision: "confirmed" | "declined",
) {
  const rows = await db
    .update(drivePendingAdditions)
    .set({ status: decision, decidedAt: new Date() })
    .where(
      and(
        eq(drivePendingAdditions.ownerId, ownerId),
        eq(drivePendingAdditions.id, id),
        eq(drivePendingAdditions.status, "pending"),
      ),
    )
    .returning({ id: drivePendingAdditions.id });
  return rows.length > 0;
}

// --- drive_check_settings and drive_checks ---

export async function getCheckSettings(
  db: Db,
  ownerId: string,
  personaId: string,
) {
  const [row] = await db
    .select()
    .from(driveCheckSettings)
    .where(
      and(
        eq(driveCheckSettings.ownerId, ownerId),
        eq(driveCheckSettings.personaId, personaId),
      ),
    );
  return row ?? null;
}

/** Creates or updates a persona's settings. Throws if the persona isn't the owner's. */
export async function upsertCheckSettings(
  db: Db,
  ownerId: string,
  personaId: string,
  patch: Partial<
    Pick<DriveCheckSettingsRow, "autoCheck" | "nextCheckAt" | "leaseUntil">
  >,
) {
  const [persona] = await db
    .select({ id: personas.id })
    .from(personas)
    .where(and(eq(personas.ownerId, ownerId), eq(personas.id, personaId)));
  if (!persona) throw new Error("Persona not found");
  const [row] = await db
    .insert(driveCheckSettings)
    .values({ personaId, ownerId, ...patch })
    .onConflictDoUpdate({
      target: driveCheckSettings.personaId,
      set: patch,
      setWhere: eq(driveCheckSettings.ownerId, ownerId),
    })
    .returning();
  return row ?? null;
}

/**
 * Claims a persona's check lease (contracts/check-engine.md): succeeds only when no
 * unexpired lease is held. Returns whether this caller holds it now.
 */
export async function claimCheckLease(
  db: Db,
  ownerId: string,
  personaId: string,
  now: Date,
  leaseMs: number,
) {
  const rows = await db
    .update(driveCheckSettings)
    .set({ leaseUntil: new Date(now.getTime() + leaseMs) })
    .where(
      and(
        eq(driveCheckSettings.ownerId, ownerId),
        eq(driveCheckSettings.personaId, personaId),
        or(
          isNull(driveCheckSettings.leaseUntil),
          lt(driveCheckSettings.leaseUntil, now),
        ),
      ),
    )
    .returning({ personaId: driveCheckSettings.personaId });
  return rows.length > 0;
}

/** Releases the lease and sets the next automatic check (NULL when checking is off). */
export async function releaseCheckLease(
  db: Db,
  ownerId: string,
  personaId: string,
  nextCheckAt: Date | null,
) {
  await db
    .update(driveCheckSettings)
    .set({
      leaseUntil: null,
      nextCheckAt: sql`case when ${driveCheckSettings.autoCheck} then ${nextCheckAt}::timestamptz else null end`,
    })
    .where(
      and(
        eq(driveCheckSettings.ownerId, ownerId),
        eq(driveCheckSettings.personaId, personaId),
      ),
    );
}

/**
 * Personas due for an automatic check, oldest first, across owners (the tick runs for
 * the deployment, like 012's due schedules). Each row carries its owner for scoping.
 */
export async function listDueDriveChecks(db: Db, now: Date, limit: number) {
  return db
    .select({
      ownerId: driveCheckSettings.ownerId,
      personaId: driveCheckSettings.personaId,
    })
    .from(driveCheckSettings)
    .where(
      and(
        eq(driveCheckSettings.autoCheck, true),
        lte(driveCheckSettings.nextCheckAt, now),
        or(
          isNull(driveCheckSettings.leaseUntil),
          lt(driveCheckSettings.leaseUntil, now),
        ),
      ),
    )
    .orderBy(asc(driveCheckSettings.nextCheckAt))
    .limit(limit);
}

/** Marks checks left `running` by a crash as failed ("Interrupted"). */
export async function failStrandedChecks(
  db: Db,
  ownerId: string,
  personaId: string,
) {
  await db
    .update(driveChecks)
    .set({ outcome: "failed", reason: "Interrupted", finishedAt: new Date() })
    .where(
      and(
        eq(driveChecks.ownerId, ownerId),
        eq(driveChecks.personaId, personaId),
        eq(driveChecks.outcome, "running"),
      ),
    );
}

export async function insertCheck(
  db: Db,
  ownerId: string,
  personaId: string,
  trigger: "scheduled" | "manual",
) {
  const [row] = await db
    .insert(driveChecks)
    .values({ id: randomUUID(), ownerId, personaId, trigger })
    .returning();
  return row;
}

export async function finishCheck(
  db: Db,
  ownerId: string,
  id: string,
  patch: Partial<
    Pick<
      DriveCheckRow,
      "outcome" | "changed" | "removed" | "addedPending" | "skipped" | "reason"
    >
  >,
) {
  await db
    .update(driveChecks)
    .set({ ...patch, finishedAt: new Date() })
    .where(and(eq(driveChecks.ownerId, ownerId), eq(driveChecks.id, id)));
}

export async function listChecks(
  db: Db,
  ownerId: string,
  personaId: string,
  limit = 30,
) {
  return db
    .select()
    .from(driveChecks)
    .where(
      and(
        eq(driveChecks.ownerId, ownerId),
        eq(driveChecks.personaId, personaId),
      ),
    )
    .orderBy(desc(driveChecks.startedAt))
    .limit(limit);
}

// --- drive_document_creations (US5) ---

export async function insertCreation(
  db: Db,
  ownerId: string,
  input: Omit<
    typeof driveDocumentCreations.$inferInsert,
    "id" | "ownerId" | "createdAt"
  >,
) {
  const [row] = await db
    .insert(driveDocumentCreations)
    .values({ id: randomUUID(), ownerId, ...input })
    .returning();
  return row;
}

export async function getCreation(db: Db, ownerId: string, id: string) {
  const [row] = await db
    .select()
    .from(driveDocumentCreations)
    .where(
      and(
        eq(driveDocumentCreations.ownerId, ownerId),
        eq(driveDocumentCreations.id, id),
      ),
    );
  return row ?? null;
}

/** Moves a creation from one status to the next once (the at-most-once claim, FR-023). */
export async function claimCreation(
  db: Db,
  ownerId: string,
  id: string,
  from: DriveCreationRow["status"],
  to: DriveCreationRow["status"],
  patch: Partial<
    Pick<DriveCreationRow, "title" | "parentId" | "approvedAt">
  > = {},
) {
  const rows = await db
    .update(driveDocumentCreations)
    .set({ ...patch, status: to })
    .where(
      and(
        eq(driveDocumentCreations.ownerId, ownerId),
        eq(driveDocumentCreations.id, id),
        eq(driveDocumentCreations.status, from),
      ),
    )
    .returning({ id: driveDocumentCreations.id });
  return rows.length > 0;
}

/** Points a prepared creation at its stored content (written right after the row). */
export async function setCreationContentPath(
  db: Db,
  ownerId: string,
  id: string,
  contentBlobPath: string,
) {
  await db
    .update(driveDocumentCreations)
    .set({ contentBlobPath })
    .where(
      and(
        eq(driveDocumentCreations.ownerId, ownerId),
        eq(driveDocumentCreations.id, id),
      ),
    );
}

export async function updateCreation(
  db: Db,
  ownerId: string,
  id: string,
  patch: Partial<
    Pick<
      DriveCreationRow,
      | "status"
      | "createdFileId"
      | "createdViewUrl"
      | "createdMimeType"
      | "error"
    >
  >,
) {
  await db
    .update(driveDocumentCreations)
    .set(patch)
    .where(
      and(
        eq(driveDocumentCreations.ownerId, ownerId),
        eq(driveDocumentCreations.id, id),
      ),
    );
}
