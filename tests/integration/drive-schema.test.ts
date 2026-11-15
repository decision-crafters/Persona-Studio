import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import {
  driveCheckSettings,
  driveChecks,
  driveDocumentCreations,
  driveFiles,
  drivePendingAdditions,
  driveSelectionFiles,
  driveSelections,
  knowledgeSources,
  rateLimitCounters,
} from "@/lib/server/db/schema";
import { createPersona, deletePersonaRow } from "@/lib/server/repos/personas";
import { insertSource } from "@/lib/server/repos/knowledge";
import { seedUser } from "./helpers";

/** 006 T004: the Drive tables and their constraints (data-model.md). */
describe("Drive schema", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Ada" })).id;
  });

  const driveSource = async (pid = personaId) =>
    insertSource(db, ownerId, {
      personaId: pid,
      kind: "drive",
      title: "Keeper's log",
      blobPath: `drive/${ownerId}/${pid}/x/v1.txt`,
    });

  const fileRow = (sourceId: string, driveFileId: string, pid = personaId) => ({
    sourceId,
    ownerId,
    personaId: pid,
    driveFileId,
    title: "Keeper's log",
    mimeType: "application/vnd.google-apps.document",
    viewUrl: `https://drive.google.com/file/d/${driveFileId}/view`,
    modifiedTime: new Date("2026-11-01T10:00:00Z"),
  });

  it("stores a drive source with a blob path and no URL (existing CHECK)", async () => {
    const s = await driveSource();
    expect(s.kind).toBe("drive");
    await expect(
      db.insert(knowledgeSources).values({
        id: randomUUID(),
        ownerId,
        personaId,
        kind: "drive",
        title: "No blob",
        url: "https://drive.google.com/x",
      }),
    ).rejects.toThrow();
  });

  it("keeps one drive_files row per persona and Drive file", async () => {
    const a = await driveSource();
    const b = await driveSource();
    await db.insert(driveFiles).values(fileRow(a.id, "docUniqueTest001"));
    await expect(
      db.insert(driveFiles).values(fileRow(b.id, "docUniqueTest001")),
    ).rejects.toThrow();
  });

  it("only stores https view links", async () => {
    const s = await driveSource();
    await expect(
      db
        .insert(driveFiles)
        .values({ ...fileRow(s.id, "docHttpLink00001"), viewUrl: "http://x" }),
    ).rejects.toThrow();
  });

  it("keeps selections unique per persona, kind and Drive id", async () => {
    const row = {
      id: randomUUID(),
      ownerId,
      personaId,
      kind: "folder" as const,
      driveId: "folderUnique0001",
      title: "Folder",
      confirmedAt: new Date(),
    };
    await db.insert(driveSelections).values(row);
    await expect(
      db.insert(driveSelections).values({ ...row, id: randomUUID() }),
    ).rejects.toThrow();
  });

  it("keeps pending additions unique per selection and file", async () => {
    const selectionId = randomUUID();
    await db.insert(driveSelections).values({
      id: selectionId,
      ownerId,
      personaId,
      kind: "folder",
      driveId: "folderPending001",
      title: "Folder",
      confirmedAt: new Date(),
    });
    const row = {
      id: randomUUID(),
      ownerId,
      personaId,
      selectionId,
      driveFileId: "docPendingTest01",
      title: "New",
      mimeType: "text/plain",
      modifiedTime: new Date(),
    };
    await db.insert(drivePendingAdditions).values(row);
    await expect(
      db.insert(drivePendingAdditions).values({ ...row, id: randomUUID() }),
    ).rejects.toThrow();
  });

  it("limits a document title to 1–200 characters", async () => {
    const base = {
      ownerId,
      personaId,
      origin: "owner_text" as const,
      docType: "doc" as const,
      contentBlobPath: "drive-docs/x.md",
      contentHash: "a".repeat(64),
      status: "prepared" as const,
    };
    await db
      .insert(driveDocumentCreations)
      .values({ ...base, id: randomUUID(), title: "x".repeat(200) });
    await expect(
      db
        .insert(driveDocumentCreations)
        .values({ ...base, id: randomUUID(), title: "" }),
    ).rejects.toThrow();
    await expect(
      db
        .insert(driveDocumentCreations)
        .values({ ...base, id: randomUUID(), title: "x".repeat(201) }),
    ).rejects.toThrow();
  });

  it("accepts the drive_check rate action", async () => {
    await db.insert(rateLimitCounters).values({
      ownerId,
      action: "drive_check",
      windowStart: new Date(),
      count: 1,
    });
    await expect(
      db.insert(rateLimitCounters).values({
        ownerId,
        action: "drive_nonsense",
        windowStart: new Date(),
        count: 1,
      }),
    ).rejects.toThrow();
  });

  it("deleting a persona cascades through every drive table", async () => {
    const pid = (await createPersona(db, ownerId, { name: "Gone" })).id;
    const s = await driveSource(pid);
    await db.insert(driveFiles).values(fileRow(s.id, "docCascadeTest01", pid));
    const selectionId = randomUUID();
    await db.insert(driveSelections).values({
      id: selectionId,
      ownerId,
      personaId: pid,
      kind: "file",
      driveId: "docCascadeTest01",
      title: "Doc",
      confirmedAt: new Date(),
    });
    await db
      .insert(driveSelectionFiles)
      .values({ selectionId, sourceId: s.id, ownerId });
    await db.insert(drivePendingAdditions).values({
      id: randomUUID(),
      ownerId,
      personaId: pid,
      selectionId,
      driveFileId: "docCascadePend01",
      title: "P",
      mimeType: "text/plain",
      modifiedTime: new Date(),
    });
    await db.insert(driveCheckSettings).values({ personaId: pid, ownerId });
    await db.insert(driveChecks).values({
      id: randomUUID(),
      ownerId,
      personaId: pid,
      trigger: "manual",
    });
    await db.insert(driveDocumentCreations).values({
      id: randomUUID(),
      ownerId,
      personaId: pid,
      origin: "owner_text",
      docType: "doc",
      title: "Doc",
      contentBlobPath: "drive-docs/y.md",
      contentHash: "b".repeat(64),
      status: "prepared",
    });

    await deletePersonaRow(db, ownerId, pid);

    const counts = await db.execute(sql`
      select
        (select count(*) from drive_files where persona_id = ${pid}) as files,
        (select count(*) from drive_selections where persona_id = ${pid}) as selections,
        (select count(*) from drive_selection_files where selection_id = ${selectionId}) as members,
        (select count(*) from drive_pending_additions where persona_id = ${pid}) as pending,
        (select count(*) from drive_check_settings where persona_id = ${pid}) as settings,
        (select count(*) from drive_checks where persona_id = ${pid}) as checks,
        (select count(*) from drive_document_creations where persona_id = ${pid}) as creations
    `);
    const row = (counts as unknown as { rows: Record<string, unknown>[] })
      .rows[0];
    for (const v of Object.values(row)) expect(Number(v)).toBe(0);
  });
});
