import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getSource, listSources } from "@/lib/server/repos/knowledge";
import {
  countSelectionsForSource,
  findDriveFile,
  listSelections,
} from "@/lib/server/repos/drive";
import {
  addDriveFiles,
  addDriveFolder,
  previewDriveFolder,
  removeDriveSelection,
} from "@/lib/server/drive/selections";
import { connectFakeDrive } from "./drive-helpers";

/**
 * 006 T034 (US3, FR-012, FR-013): a folder is previewed (add and skip, with reasons),
 * refused over the folder limit, and added as one confirmed selection. A file in several
 * selections has one source, which stays while any selection includes it.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

describe("Drive folders", () => {
  let ctx: Awaited<ReturnType<typeof connectFakeDrive>>;
  beforeAll(async () => {
    ctx = await connectFakeDrive();
  });
  afterAll(() => ctx.fake.close());

  const base = () => ({
    personaId: ctx.personaId,
    toolSourceId: ctx.toolSourceId,
  });

  it("previews a folder's direct children with add and skip reasons", async () => {
    const r = await previewDriveFolder(ctx.db, ctx.ownerId, {
      ...base(),
      folderId: "folderLighthouse01",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.add.map((i) => i.driveId).sort()).toEqual(
      ["docLighthouseLog01", "mdLighthouseNote01", "pdfLighthouseMap01"].sort(),
    );
    expect(r.data.skip).toEqual([
      expect.objectContaining({
        driveId: "sheetLighthouse001",
        skipReason: "unsupported_type",
      }),
    ]);
    expect(r.data.total).toBe(4);
  });

  it("refuses a folder over the 200-file limit, stating it", async () => {
    const drive = ctx.fake.drive!;
    drive.files.set("folderHugeTest001", {
      id: "folderHugeTest001",
      title: "Huge",
      mimeType: "application/vnd.google-apps.folder",
      parentId: "root",
      modifiedTime: "2026-11-01T10:00:00.000Z",
    });
    for (let i = 0; i < 201; i++)
      drive.files.set(`txtHuge${String(i).padStart(6, "0")}`, {
        id: `txtHuge${String(i).padStart(6, "0")}`,
        title: `Note ${i}.txt`,
        mimeType: "text/plain",
        parentId: "folderHugeTest001",
        modifiedTime: "2026-11-01T10:00:00.000Z",
        text: `Note ${i}`,
      });
    const r = await previewDriveFolder(ctx.db, ctx.ownerId, {
      ...base(),
      folderId: "folderHugeTest001",
    });
    expect(!r.ok && r.error.code).toBe("invalid_input");
    expect(!r.ok && r.error.message).toMatch(/200/);
    const add = await addDriveFolder(ctx.db, ctx.ownerId, {
      ...base(),
      folderId: "folderHugeTest001",
      confirm: true,
    });
    expect(!add.ok && add.error.code).toBe("invalid_input");
  });

  it("needs confirm: true", async () => {
    const r = await addDriveFolder(ctx.db, ctx.ownerId, {
      ...base(),
      folderId: "folderLighthouse01",
    });
    expect(!r.ok && r.error.code).toBe("invalid_input");
  });

  it("adds a folder as one selection, sharing a file added on its own", async () => {
    const single = await addDriveFiles(ctx.db, ctx.ownerId, {
      ...base(),
      fileIds: ["docLighthouseLog01"],
    });
    if (!single.ok) throw new Error(single.error.message);
    const docSource = single.data.added[0].sourceId;

    const r = await addDriveFolder(ctx.db, ctx.ownerId, {
      ...base(),
      folderId: "folderLighthouse01",
      confirm: true,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.added.map((a) => a.fileId).sort()).toEqual(
      ["mdLighthouseNote01", "pdfLighthouseMap01"].sort(),
    );
    expect(r.data.skipped).toEqual([
      { fileId: "sheetLighthouse001", reason: "unsupported_type" },
    ]);
    // The doc is in both selections, with one source (FR-013).
    expect(await countSelectionsForSource(ctx.db, ctx.ownerId, docSource)).toBe(
      2,
    );
    const docs = (await listSources(ctx.db, ctx.ownerId, ctx.personaId)).filter(
      (s) => s.title === "Keeper's log",
    );
    expect(docs).toHaveLength(1);
    const folder = (
      await listSelections(ctx.db, ctx.ownerId, ctx.personaId)
    ).find((s) => s.kind === "folder");
    expect(folder).toMatchObject({
      driveId: "folderLighthouse01",
      title: "Lighthouse research",
    });
    expect(folder!.confirmedAt).toBeInstanceOf(Date);
  });

  it("removing a selection removes only sources no other selection holds", async () => {
    const folder = (
      await listSelections(ctx.db, ctx.ownerId, ctx.personaId)
    ).find((s) => s.kind === "folder")!;
    const r = await removeDriveSelection(ctx.db, ctx.ownerId, {
      selectionId: folder.id,
    });
    expect(r.ok).toBe(true);
    const doc = await findDriveFile(
      ctx.db,
      ctx.ownerId,
      ctx.personaId,
      "docLighthouseLog01",
    );
    const pdf = await findDriveFile(
      ctx.db,
      ctx.ownerId,
      ctx.personaId,
      "pdfLighthouseMap01",
    );
    expect((await getSource(ctx.db, ctx.ownerId, doc!.sourceId))!.status).toBe(
      "ready",
    );
    expect((await getSource(ctx.db, ctx.ownerId, pdf!.sourceId))!.status).toBe(
      "deleted",
    );
    expect(r.ok && r.data.removed).toEqual(
      expect.arrayContaining([pdf!.sourceId]),
    );
    expect(r.ok && r.data.removed).not.toContain(doc!.sourceId);
  });

  it("can't remove another owner's selection", async () => {
    const other = await connectFakeDrive({ personaName: "Other" });
    try {
      const sel = (await listSelections(ctx.db, ctx.ownerId, ctx.personaId))[0];
      const r = await removeDriveSelection(other.db, other.ownerId, {
        selectionId: sel.id,
      });
      expect(!r.ok && r.error.code).toBe("not_found");
    } finally {
      await other.fake.close();
    }
  });
});
