import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getSource } from "@/lib/server/repos/knowledge";
import { findDriveFile, getDriveFile } from "@/lib/server/repos/drive";
import { addDriveFiles, addDriveFolder } from "@/lib/server/drive/selections";
import { runDriveCheck } from "@/lib/server/drive/check";
import { connectFakeDrive } from "./drive-helpers";

/**
 * 006 T036 (US3, FR-009, SC-004): checking folder selections. A file missing from a
 * complete listing is removed: as trashed when Google says so (live check L6), otherwise
 * as moved_out. A file also added on its own is still checked by itself. A changed folder
 * file gets a new version; a listing cut short removes nothing.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

describe("checking Drive folders", () => {
  let ctx: Awaited<ReturnType<typeof connectFakeDrive>>;
  const check = () =>
    runDriveCheck(ctx.db, ctx.ownerId, ctx.personaId, "manual");
  const sourceOf = async (fileId: string) =>
    (await findDriveFile(ctx.db, ctx.ownerId, ctx.personaId, fileId))!.sourceId;

  beforeAll(async () => {
    ctx = await connectFakeDrive();
    const r = await addDriveFolder(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      folderId: "folderLighthouse01",
      confirm: true,
    });
    if (!r.ok) throw new Error(r.error.message);
  });
  afterAll(() => ctx.fake.close());
  beforeEach(() => {
    ctx.fake.drive!.fail = null;
  });

  it("indexes a changed folder file as a new version", async () => {
    const f = ctx.fake.drive!.files.get("mdLighthouseNote01")!;
    f.text = "# Notes\n\nThe fog bell was replaced by a horn in 1952.";
    f.modifiedTime = "2026-11-05T10:00:00.000Z";
    const r = await check();
    expect(r).toMatchObject({ outcome: "complete", changed: 1, removed: 0 });
    const source = await getSource(
      ctx.db,
      ctx.ownerId,
      await sourceOf("mdLighthouseNote01"),
    );
    expect(source).toMatchObject({ version: 2 });
  });

  it("removes nothing when the listing is cut short", async () => {
    ctx.fake.drive!.files.get("pdfLighthouseMap01")!.parentId = "root";
    ctx.fake.drive!.fail = "rate_limited";
    const r = await check();
    expect(r).toMatchObject({ outcome: "partial", removed: 0 });
    const source = await getSource(
      ctx.db,
      ctx.ownerId,
      await sourceOf("pdfLighthouseMap01"),
    );
    expect(source!.status).toBe("ready");
  });

  it("removes a file moved out of the folder (moved_out)", async () => {
    const r = await check();
    expect(r).toMatchObject({ outcome: "complete", removed: 1 });
    const id = await sourceOf("pdfLighthouseMap01");
    expect((await getSource(ctx.db, ctx.ownerId, id))!.status).toBe("deleted");
    expect((await getDriveFile(ctx.db, ctx.ownerId, id))!.removedReason).toBe(
      "moved_out",
    );
  });

  it("removes a trashed file with the reason trashed", async () => {
    ctx.fake.drive!.files.get("docLighthouseLog01")!.trashed = true;
    const r = await check();
    expect(r).toMatchObject({ removed: 1 });
    const id = await sourceOf("docLighthouseLog01");
    expect((await getSource(ctx.db, ctx.ownerId, id))!.status).toBe("deleted");
    expect((await getDriveFile(ctx.db, ctx.ownerId, id))!.removedReason).toBe(
      "trashed",
    );
  });

  it("checks a file also added on its own when it leaves the folder (live check L6)", async () => {
    // The note is in the folder and also added by itself; then it's trashed.
    const single = await addDriveFiles(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      fileIds: ["mdLighthouseNote01"],
    });
    expect(single.ok).toBe(true);
    ctx.fake.drive!.files.get("mdLighthouseNote01")!.trashed = true;
    const r = await check();
    expect(r).toMatchObject({ outcome: "complete", removed: 1 });
    const id = await sourceOf("mdLighthouseNote01");
    expect((await getSource(ctx.db, ctx.ownerId, id))!.status).toBe("deleted");
    expect((await getDriveFile(ctx.db, ctx.ownerId, id))!.removedReason).toBe(
      "trashed",
    );
  });
});
