import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { driveSelections, rateLimitCounters } from "@/lib/server/db/schema";
import { listSources } from "@/lib/server/repos/knowledge";
import { listDriveFiles, listSelectionFiles } from "@/lib/server/repos/drive";
import {
  addDriveFiles,
  browseDrive,
  listDriveToolSources,
} from "@/lib/server/drive/selections";
import { connectFakeDrive } from "./drive-helpers";

/**
 * 006 T015 (US1, FR-001, FR-002, FR-004, FR-013): the owner browses their Drive and adds
 * files. Only the confirmed files are added, each once, each charged to source_ingest.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

describe("adding Drive files", () => {
  let ctx: Awaited<ReturnType<typeof connectFakeDrive>>;
  beforeAll(async () => {
    ctx = await connectFakeDrive();
  });
  afterAll(() => ctx.fake.close());

  it("lists the persona's Drive tool sources", async () => {
    const r = await listDriveToolSources(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
    });
    expect(r.ok && r.data.sources).toEqual([
      expect.objectContaining({
        toolSourceId: ctx.toolSourceId,
        name: "Fake Drive",
        status: "connected",
        toolsOff: [],
        canCreate: false,
      }),
    ]);
  });

  it("browses recent files, a folder and a title search with labels", async () => {
    const recent = await browseDrive(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
    });
    expect(recent.ok).toBe(true);
    const folder = await browseDrive(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      folderId: "folderLighthouse01",
    });
    const items = folder.ok ? folder.data.items : [];
    const byId = Object.fromEntries(items.map((i) => [i.driveId, i]));
    expect(byId.docLighthouseLog01).toMatchObject({
      supported: true,
      alreadyAdded: false,
      isFolder: false,
    });
    expect(byId.sheetLighthouse001).toMatchObject({
      supported: false,
      skipReason: "unsupported_type",
    });
    const search = await browseDrive(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      query: "orchard",
    });
    expect(search.ok && search.data.items.map((i) => i.driveId)).toEqual([
      "txtOrchardNotes01",
    ]);
  });

  it("adds exactly the confirmed supported files and queues indexing", async () => {
    const before = await listSources(ctx.db, ctx.ownerId, ctx.personaId);
    const r = await addDriveFiles(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      fileIds: [
        "docLighthouseLog01",
        "pdfLighthouseMap01",
        "sheetLighthouse001",
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.added).toHaveLength(2);
    expect(r.data.skipped).toEqual([
      { fileId: "sheetLighthouse001", reason: "unsupported_type" },
    ]);
    const after = await listSources(ctx.db, ctx.ownerId, ctx.personaId);
    expect(after.length - before.length).toBe(2);
    const drive = after.filter((s) => s.kind === "drive");
    expect(drive.map((s) => s.title).sort()).toEqual(
      ["Harbor map.pdf", "Keeper's log"].sort(),
    );
    // Ingested inline in tests: ready with passages.
    for (const s of drive) expect(s.status).toBe("ready");
    const files = await listDriveFiles(ctx.db, ctx.ownerId, ctx.personaId);
    expect(files.map((f) => f.driveFileId).sort()).toEqual(
      ["docLighthouseLog01", "pdfLighthouseMap01"].sort(),
    );
    // One confirmed file selection per added file, each holding its source (SC-002).
    const selections = await ctx.db
      .select()
      .from(driveSelections)
      .where(eq(driveSelections.personaId, ctx.personaId));
    expect(selections.filter((s) => s.kind === "file")).toHaveLength(2);
    for (const s of selections) {
      expect(s.confirmedAt).toBeInstanceOf(Date);
      expect(await listSelectionFiles(ctx.db, ctx.ownerId, s.id)).toHaveLength(
        1,
      );
    }
  });

  it("never adds the same file twice (US1-5)", async () => {
    const r = await addDriveFiles(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      fileIds: ["docLighthouseLog01"],
    });
    expect(r.ok && r.data).toEqual({
      added: [],
      skipped: [{ fileId: "docLighthouseLog01", reason: "already_added" }],
    });
    const browse = await browseDrive(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      folderId: "folderLighthouse01",
    });
    expect(
      browse.ok &&
        browse.data.items.find((i) => i.driveId === "docLighthouseLog01")
          ?.alreadyAdded,
    ).toBe(true);
  });

  it("charges each addition to source_ingest", async () => {
    const counted = async () =>
      (
        await ctx.db
          .select()
          .from(rateLimitCounters)
          .where(
            and(
              eq(rateLimitCounters.ownerId, ctx.ownerId),
              eq(rateLimitCounters.action, "source_ingest"),
            ),
          )
      ).reduce((n, row) => n + row.count, 0);
    const before = await counted();
    await addDriveFiles(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      fileIds: ["mdLighthouseNote01"],
    });
    expect((await counted()) - before).toBe(1);
  });

  it("refuses bad input and another persona's tool source", async () => {
    const tooMany = await addDriveFiles(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      fileIds: Array.from(
        { length: 51 },
        (_, i) => `docTooMany${String(i).padStart(6, "0")}`,
      ),
    });
    expect(!tooMany.ok && tooMany.error.code).toBe("invalid_input");
    const empty = await addDriveFiles(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      fileIds: [],
    });
    expect(!empty.ok && empty.error.code).toBe("invalid_input");
    const other = await connectFakeDrive({ personaName: "Other" });
    try {
      const wrongSource = await addDriveFiles(ctx.db, ctx.ownerId, {
        personaId: ctx.personaId,
        toolSourceId: other.toolSourceId,
        fileIds: ["txtOrchardNotes01"],
      });
      expect(!wrongSource.ok && wrongSource.error.code).toBe("not_found");
    } finally {
      await other.fake.close();
    }
  });

  it("names the hint when the Drive tools are off", async () => {
    const off = await connectFakeDrive({ tools: [] });
    try {
      const sources = await listDriveToolSources(off.db, off.ownerId, {
        personaId: off.personaId,
      });
      expect(sources.ok && sources.data.sources[0].toolsOff.sort()).toEqual(
        [
          "get_file_metadata",
          "list_recent_files",
          "read_file_content",
          "search_files",
        ].sort(),
      );
      const r = await browseDrive(off.db, off.ownerId, {
        personaId: off.personaId,
        toolSourceId: off.toolSourceId,
      });
      expect(!r.ok && r.error.message).toMatch(/turned off/);
    } finally {
      await off.fake.close();
    }
  });
});

describe("adding a Drive file again after removing it", () => {
  it("adds it as a new source", async () => {
    const ctx = await connectFakeDrive({ personaName: "Again" });
    try {
      const { removeSource } = await import("@/lib/server/knowledge-service");
      const first = await addDriveFiles(ctx.db, ctx.ownerId, {
        personaId: ctx.personaId,
        toolSourceId: ctx.toolSourceId,
        fileIds: ["txtOrchardNotes01"],
      });
      if (!first.ok) throw new Error(first.error.message);
      await removeSource(ctx.db, ctx.ownerId, first.data.added[0].sourceId);
      const browse = await browseDrive(ctx.db, ctx.ownerId, {
        personaId: ctx.personaId,
        toolSourceId: ctx.toolSourceId,
        query: "orchard",
      });
      expect(browse.ok && browse.data.items[0].alreadyAdded).toBe(false);
      const again = await addDriveFiles(ctx.db, ctx.ownerId, {
        personaId: ctx.personaId,
        toolSourceId: ctx.toolSourceId,
        fileIds: ["txtOrchardNotes01"],
      });
      expect(again.ok && again.data.added).toHaveLength(1);
      expect(again.ok && again.data.added[0].sourceId).not.toBe(
        first.data.added[0].sourceId,
      );
    } finally {
      await ctx.fake.close();
    }
  });
});
