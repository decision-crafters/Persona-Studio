import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listSources } from "@/lib/server/repos/knowledge";
import {
  findDriveFile,
  listDriveFiles,
  listPending,
  listSelections,
} from "@/lib/server/repos/drive";
import {
  addDriveFolder,
  decidePendingDriveFiles,
  listPendingDriveFiles,
} from "@/lib/server/drive/selections";
import { runDriveCheck } from "@/lib/server/drive/check";
import { connectFakeDrive } from "./drive-helpers";

/**
 * 006 T035 (US3, FR-010, SC-002): a new supported file in a selected folder waits as a
 * pending addition. It isn't indexed or used until the owner confirms it; a declined
 * file isn't proposed again unless it changes. Every Drive source traces to a
 * confirmation.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

describe("pending Drive additions", () => {
  let ctx: Awaited<ReturnType<typeof connectFakeDrive>>;
  const check = () =>
    runDriveCheck(ctx.db, ctx.ownerId, ctx.personaId, "manual");
  const newFile = (id: string, title: string, modifiedTime: string) =>
    ctx.fake.drive!.files.set(id, {
      id,
      title,
      mimeType: "text/plain",
      parentId: "folderLighthouse01",
      modifiedTime,
      text: `${title}: the fog horn sounded twice in 1951.`,
    });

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

  it("proposes a new file found by a check, without indexing it", async () => {
    const before = (await listSources(ctx.db, ctx.ownerId, ctx.personaId))
      .length;
    newFile("txtNewFogNotes01", "Fog notes.txt", "2026-11-05T10:00:00.000Z");
    const r = await check();
    expect(r).toMatchObject({ outcome: "complete", addedPending: 1 });
    const pending = await listPendingDriveFiles(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
    });
    expect(pending.ok && pending.data.pending).toEqual([
      expect.objectContaining({
        title: "Fog notes.txt",
        selectionTitle: "Lighthouse research",
      }),
    ]);
    expect((await listSources(ctx.db, ctx.ownerId, ctx.personaId)).length).toBe(
      before,
    );
    expect(
      await findDriveFile(
        ctx.db,
        ctx.ownerId,
        ctx.personaId,
        "txtNewFogNotes01",
      ),
    ).toBeNull();
    // A second check doesn't propose it twice.
    const again = await check();
    expect(again).toMatchObject({ addedPending: 0 });
    expect(await listPending(ctx.db, ctx.ownerId, ctx.personaId)).toHaveLength(
      1,
    );
  });

  it("confirming adds the source and its membership; a second confirm conflicts", async () => {
    const [p] = await listPending(ctx.db, ctx.ownerId, ctx.personaId);
    const [a, b] = await Promise.all([
      decidePendingDriveFiles(ctx.db, ctx.ownerId, {
        personaId: ctx.personaId,
        ids: [p.id],
        decision: "confirm",
      }),
      decidePendingDriveFiles(ctx.db, ctx.ownerId, {
        personaId: ctx.personaId,
        ids: [p.id],
        decision: "confirm",
      }),
    ]);
    const decided = [a, b].flatMap((r) => (r.ok ? r.data.decided : []));
    const conflicts = [a, b].flatMap((r) => (r.ok ? r.data.conflicts : []));
    expect(decided).toEqual([p.id]);
    expect(conflicts).toEqual([p.id]);
    const file = await findDriveFile(
      ctx.db,
      ctx.ownerId,
      ctx.personaId,
      "txtNewFogNotes01",
    );
    expect(file).not.toBeNull();
    const sources = await listSources(ctx.db, ctx.ownerId, ctx.personaId);
    expect(sources.filter((s) => s.title === "Fog notes.txt")).toHaveLength(1);
  });

  it("a declined file isn't proposed again unless it changes", async () => {
    newFile("txtNewBellNotes1", "Bell notes.txt", "2026-11-05T10:00:00.000Z");
    await check();
    const [p] = await listPending(ctx.db, ctx.ownerId, ctx.personaId);
    expect(p.title).toBe("Bell notes.txt");
    const r = await decidePendingDriveFiles(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      ids: [p.id],
      decision: "decline",
    });
    expect(r.ok && r.data.decided).toEqual([p.id]);
    await check();
    expect(await listPending(ctx.db, ctx.ownerId, ctx.personaId)).toEqual([]);
    ctx.fake.drive!.files.get("txtNewBellNotes1")!.modifiedTime =
      "2026-11-06T10:00:00.000Z";
    const changed = await check();
    expect(changed).toMatchObject({ addedPending: 1 });
    expect(
      (await listPending(ctx.db, ctx.ownerId, ctx.personaId)).map(
        (x) => x.title,
      ),
    ).toEqual(["Bell notes.txt"]);
  });

  it("every Drive source traces to a confirmation (SC-002)", async () => {
    const selections = await listSelections(ctx.db, ctx.ownerId, ctx.personaId);
    expect(selections.every((s) => s.confirmedAt instanceof Date)).toBe(true);
    const files = await listDriveFiles(ctx.db, ctx.ownerId, ctx.personaId);
    // Fog notes came in through a confirmed pending row; the rest with the folder.
    expect(files.map((f) => f.driveFileId).sort()).toEqual(
      [
        "docLighthouseLog01",
        "mdLighthouseNote01",
        "pdfLighthouseMap01",
        "txtNewFogNotes01",
      ].sort(),
    );
  });

  it("refuses bad input and another persona's pending rows", async () => {
    const tooMany = await decidePendingDriveFiles(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      ids: [],
      decision: "confirm",
    });
    expect(!tooMany.ok && tooMany.error.code).toBe("invalid_input");
    const other = await connectFakeDrive({ personaName: "Other" });
    try {
      const [p] = await listPending(ctx.db, ctx.ownerId, ctx.personaId);
      const r = await decidePendingDriveFiles(other.db, other.ownerId, {
        personaId: other.personaId,
        ids: [p.id],
        decision: "confirm",
      });
      expect(r.ok && r.data).toEqual({ decided: [], conflicts: [p.id] });
    } finally {
      await other.fake.close();
    }
  });
});
