import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getSource, listSources } from "@/lib/server/repos/knowledge";
import { findDriveFile } from "@/lib/server/repos/drive";
import { addDriveFiles } from "@/lib/server/drive/selections";
import { DRIVE_REQUIRED_READ_TOOLS } from "@/lib/server/drive/recognize";
import { connectFakeDrive } from "./drive-helpers";

/**
 * 006 T016 (FR-004, FR-005, SC-005): a Drive file is read with read_file_content, its
 * text stored as the version file, and indexed through 001's pipeline. Unreadable, empty
 * or oversized text is never partly indexed. The indexing path sends read tools only.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

const READ_ONLY = new Set<string>([
  ...DRIVE_REQUIRED_READ_TOOLS,
  "list_recent_files",
]);

describe("indexing Drive files", () => {
  let ctx: Awaited<ReturnType<typeof connectFakeDrive>>;
  beforeAll(async () => {
    ctx = await connectFakeDrive();
  });
  afterAll(() => ctx.fake.close());

  it("stores the Drive text as the version file and indexes it", async () => {
    const r = await addDriveFiles(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      fileIds: ["docLighthouseLog01"],
    });
    expect(r.ok).toBe(true);
    const file = await findDriveFile(
      ctx.db,
      ctx.ownerId,
      ctx.personaId,
      "docLighthouseLog01",
    );
    const source = await getSource(ctx.db, ctx.ownerId, file!.sourceId);
    expect(source).toMatchObject({
      kind: "drive",
      status: "ready",
      version: 1,
    });
    expect(source!.passageCount).toBeGreaterThan(0);
    expect(source!.blobPath).toBe(
      `drive/${ctx.ownerId}/${ctx.personaId}/${source!.id}/v1.txt`,
    );
    const stored = await ctx.blob.get(source!.blobPath!);
    expect(new TextDecoder().decode(stored!.bytes)).toBe(
      "The keeper's log records that the lamp was relit on 3 May 1923 after the storm.",
    );
    expect(file).toMatchObject({
      title: "Keeper's log",
      mimeType: "application/vnd.google-apps.document",
      viewUrl: "https://drive.google.com/file/d/docLighthouseLog01/view",
      toolSourceId: ctx.toolSourceId,
    });
    expect(file!.modifiedTime.toISOString()).toBe("2026-11-01T10:00:00.000Z");
  });

  it("skips unreadable, empty and oversized files, indexing nothing partial", async () => {
    const drive = ctx.fake.drive!;
    drive.files.set("txtEmptyNotes0001", {
      id: "txtEmptyNotes0001",
      title: "Empty.txt",
      mimeType: "text/plain",
      parentId: "root",
      modifiedTime: "2026-11-01T10:00:00.000Z",
      text: "   ",
    });
    drive.files.set("txtBigNotes00001", {
      id: "txtBigNotes00001",
      title: "Big.txt",
      mimeType: "text/plain",
      parentId: "root",
      modifiedTime: "2026-11-01T10:00:00.000Z",
      text: "x".repeat(2 * 1024 * 1024),
      fileSize: 10,
    });
    const before = (await listSources(ctx.db, ctx.ownerId, ctx.personaId))
      .length;
    process.env.KNOWLEDGE_MAX_FILE_MB = "1";
    try {
      drive.fail = null;
      const r = await addDriveFiles(ctx.db, ctx.ownerId, {
        personaId: ctx.personaId,
        toolSourceId: ctx.toolSourceId,
        fileIds: ["txtEmptyNotes0001", "txtBigNotes00001"],
      });
      expect(r.ok && r.data.skipped).toEqual([
        { fileId: "txtEmptyNotes0001", reason: "unreadable" },
        { fileId: "txtBigNotes00001", reason: "too_large" },
      ]);
      drive.fail = "text_unsupported";
      const unreadable = await addDriveFiles(ctx.db, ctx.ownerId, {
        personaId: ctx.personaId,
        toolSourceId: ctx.toolSourceId,
        fileIds: ["mdLighthouseNote01"],
      });
      expect(unreadable.ok && unreadable.data.skipped).toEqual([
        { fileId: "mdLighthouseNote01", reason: "unreadable" },
      ]);
    } finally {
      delete process.env.KNOWLEDGE_MAX_FILE_MB;
      drive.fail = null;
    }
    expect((await listSources(ctx.db, ctx.ownerId, ctx.personaId)).length).toBe(
      before,
    );
  });

  it("sends only read tools while adding and indexing (SC-005)", async () => {
    ctx.fake.calls.length = 0;
    await addDriveFiles(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      fileIds: ["txtOrchardNotes01"],
    });
    expect(ctx.fake.calls.length).toBeGreaterThan(0);
    for (const call of ctx.fake.calls)
      expect(READ_ONLY.has(call.name)).toBe(true);
    expect(ctx.fake.drive!.created).toEqual([]);
  });
});
