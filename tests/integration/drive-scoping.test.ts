import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { createPersona } from "@/lib/server/repos/personas";
import { insertSource } from "@/lib/server/repos/knowledge";
import {
  addSelectionFile,
  claimCreation,
  claimPending,
  countSelectionsForSource,
  deleteSelection,
  findDriveFile,
  finishCheck,
  getCheckSettings,
  getCreation,
  getDriveFile,
  getSelection,
  insertCheck,
  insertCreation,
  insertDriveFile,
  insertSelection,
  listChecks,
  listDriveFiles,
  listPending,
  listSelectionFiles,
  listSelections,
  removeSelectionFile,
  updateCreation,
  updateDriveFile,
  upsertCheckSettings,
  upsertPending,
} from "@/lib/server/repos/drive";
import { seedUser } from "./helpers";

/**
 * 006 T005, FR-016: every Drive repository method is owner-scoped. Another owner's ids
 * resolve to nothing and change nothing, and one persona's Drive rows never appear
 * under another persona.
 */
describe("Drive repositories are owner- and persona-scoped", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let owner: string;
  let other: string;
  let personaA: string;
  let personaB: string;
  let sourceId: string;
  let selectionId: string;
  let pendingId: string;
  let checkId: string;
  let creationId: string;

  beforeAll(async () => {
    db = await getDb();
    owner = await seedUser();
    other = await seedUser("Other");
    personaA = (await createPersona(db, owner, { name: "A" })).id;
    personaB = (await createPersona(db, owner, { name: "B" })).id;
    const source = await insertSource(db, owner, {
      personaId: personaA,
      kind: "drive",
      title: "Doc",
      blobPath: "drive/a/v1.txt",
    });
    sourceId = source.id;
    await insertDriveFile(db, owner, {
      sourceId,
      personaId: personaA,
      toolSourceId: null,
      driveFileId: "docScopingTest01",
      title: "Doc",
      mimeType: "text/plain",
      viewUrl: "https://drive.google.com/file/d/docScopingTest01/view",
      modifiedTime: new Date("2026-11-01T10:00:00Z"),
    });
    selectionId = (
      await insertSelection(db, owner, {
        personaId: personaA,
        toolSourceId: null,
        kind: "folder",
        driveId: "folderScoping001",
        title: "Folder",
      })
    ).id;
    await addSelectionFile(db, owner, selectionId, sourceId);
    pendingId = (await upsertPending(db, owner, {
      personaId: personaA,
      selectionId,
      driveFileId: "docScopingPend01",
      title: "New",
      mimeType: "text/plain",
      modifiedTime: new Date("2026-11-02T10:00:00Z"),
    }))!.id;
    await upsertCheckSettings(db, owner, personaA, { autoCheck: true });
    checkId = (await insertCheck(db, owner, personaA, "manual")).id;
    creationId = (
      await insertCreation(db, owner, {
        personaId: personaA,
        toolSourceId: null,
        origin: "owner_text",
        originRef: null,
        title: "Doc",
        parentId: null,
        docType: "doc",
        contentBlobPath: "drive-docs/x.md",
        contentHash: "c".repeat(64),
        status: "prepared",
      })
    ).id;
  });

  it("the owner sees their rows", async () => {
    expect(await getDriveFile(db, owner, sourceId)).not.toBeNull();
    expect(
      await findDriveFile(db, owner, personaA, "docScopingTest01"),
    ).not.toBeNull();
    expect(await listDriveFiles(db, owner, personaA)).toHaveLength(1);
    expect(await getSelection(db, owner, selectionId)).not.toBeNull();
    expect(await listSelections(db, owner, personaA)).toHaveLength(1);
    expect(await listSelectionFiles(db, owner, selectionId)).toEqual([
      sourceId,
    ]);
    expect(await countSelectionsForSource(db, owner, sourceId)).toBe(1);
    expect(await listPending(db, owner, personaA)).toHaveLength(1);
    expect(await getCheckSettings(db, owner, personaA)).not.toBeNull();
    expect(await listChecks(db, owner, personaA)).toHaveLength(1);
    expect(await getCreation(db, owner, creationId)).not.toBeNull();
  });

  it("another owner sees nothing", async () => {
    expect(await getDriveFile(db, other, sourceId)).toBeNull();
    expect(
      await findDriveFile(db, other, personaA, "docScopingTest01"),
    ).toBeNull();
    expect(await listDriveFiles(db, other, personaA)).toEqual([]);
    expect(await getSelection(db, other, selectionId)).toBeNull();
    expect(await listSelections(db, other, personaA)).toEqual([]);
    expect(await listSelectionFiles(db, other, selectionId)).toEqual([]);
    expect(await countSelectionsForSource(db, other, sourceId)).toBe(0);
    expect(await listPending(db, other, personaA)).toEqual([]);
    expect(await getCheckSettings(db, other, personaA)).toBeNull();
    expect(await listChecks(db, other, personaA)).toEqual([]);
    expect(await getCreation(db, other, creationId)).toBeNull();
  });

  it("another owner changes nothing", async () => {
    await updateDriveFile(db, other, sourceId, { title: "Hijacked" });
    expect((await getDriveFile(db, owner, sourceId))!.title).toBe("Doc");
    expect(await claimPending(db, other, pendingId, "confirmed")).toBe(false);
    expect(
      await claimCreation(db, other, creationId, "prepared", "creating"),
    ).toBe(false);
    await updateCreation(db, other, creationId, { error: "x" });
    expect((await getCreation(db, owner, creationId))!.error).toBeNull();
    await finishCheck(db, other, checkId, { outcome: "failed" });
    expect((await listChecks(db, owner, personaA))[0].outcome).toBe("running");
    await removeSelectionFile(db, other, selectionId, sourceId);
    expect(await countSelectionsForSource(db, owner, sourceId)).toBe(1);
    expect(await deleteSelection(db, other, selectionId)).toBe(false);
    expect(await getSelection(db, owner, selectionId)).not.toBeNull();
    await expect(
      upsertCheckSettings(db, other, personaA, { autoCheck: false }),
    ).rejects.toThrow();
    expect((await getCheckSettings(db, owner, personaA))!.autoCheck).toBe(true);
  });

  it("another persona of the same owner sees none of it", async () => {
    expect(
      await findDriveFile(db, owner, personaB, "docScopingTest01"),
    ).toBeNull();
    expect(await listDriveFiles(db, owner, personaB)).toEqual([]);
    expect(await listSelections(db, owner, personaB)).toEqual([]);
    expect(await listPending(db, owner, personaB)).toEqual([]);
    expect(await listChecks(db, owner, personaB)).toEqual([]);
    expect(await getCheckSettings(db, owner, personaB)).toBeNull();
  });

  it("claims change state exactly once for the owner", async () => {
    expect(await claimPending(db, owner, pendingId, "confirmed")).toBe(true);
    expect(await claimPending(db, owner, pendingId, "declined")).toBe(false);
    expect(
      await claimCreation(db, owner, creationId, "prepared", "creating"),
    ).toBe(true);
    expect(
      await claimCreation(db, owner, creationId, "prepared", "creating"),
    ).toBe(false);
  });
});
