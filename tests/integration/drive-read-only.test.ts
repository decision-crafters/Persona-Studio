import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addDriveFiles,
  addDriveFolder,
  decidePendingDriveFiles,
  listPendingDriveFiles,
} from "@/lib/server/drive/selections";
import { checkDriveNow } from "@/lib/server/drive/status";
import { connectFakeDrive, DRIVE_READ_TOOLS } from "./drive-helpers";

/**
 * 006 FR-014 (threat row DR4): adding, indexing and checking Drive sources only read.
 * Even with `create_file` turned on, a file pick, a folder add, a check that finds a
 * change and a new file, and a confirmed pending addition send nothing but read tools.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

const READ_ONLY = new Set([
  ...DRIVE_READ_TOOLS,
  "download_file_content",
  "get_file_permissions",
]);

describe("the Drive indexing path never writes (FR-014)", () => {
  let ctx: Awaited<ReturnType<typeof connectFakeDrive>>;
  beforeAll(async () => {
    ctx = await connectFakeDrive({
      tools: [...DRIVE_READ_TOOLS, "create_file"],
    });
  });
  afterAll(() => ctx.fake.close());

  it("adds, checks and confirms with read tools only", async () => {
    const base = { personaId: ctx.personaId, toolSourceId: ctx.toolSourceId };
    const added = await addDriveFiles(ctx.db, ctx.ownerId, {
      ...base,
      fileIds: ["docLighthouseLog01"],
    });
    expect(added.ok).toBe(true);
    const folder = await addDriveFolder(ctx.db, ctx.ownerId, {
      ...base,
      folderId: "folderLighthouse01",
      confirm: true,
    });
    expect(folder.ok).toBe(true);

    const drive = ctx.fake.drive!;
    const log = drive.files.get("docLighthouseLog01")!;
    drive.files.set(log.id, {
      ...log,
      text: `${log.text} Repainted in 1931.`,
      modifiedTime: "2026-11-10T10:00:00.000Z",
    });
    drive.files.set("txtFogNotes0001", {
      id: "txtFogNotes0001",
      title: "Fog notes.txt",
      mimeType: "text/plain",
      parentId: "folderLighthouse01",
      modifiedTime: "2026-11-10T10:00:00.000Z",
      text: "Fog horn tested.",
    });
    const checked = await checkDriveNow(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
    });
    expect(checked.ok && checked.data.outcome).toBe("complete");
    const pending = await listPendingDriveFiles(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
    });
    const ids = pending.ok ? pending.data.pending.map((p) => p.id) : [];
    expect(ids).toHaveLength(1);
    const confirmed = await decidePendingDriveFiles(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      ids,
      decision: "confirm",
    });
    expect(confirmed.ok).toBe(true);

    const sent = ctx.fake.calls.map((c) => c.name);
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.filter((name) => !READ_ONLY.has(name))).toEqual([]);
    expect(drive.created).toEqual([]);
  });
});
