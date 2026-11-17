import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { rateLimitCounters, tools } from "@/lib/server/db/schema";
import { createPersona } from "@/lib/server/repos/personas";
import {
  addToolSource,
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import { DriveError, withDriveSession } from "@/lib/server/drive/client";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";

/**
 * 006 T006 (contracts/drive-tools.md): the model-free Drive client sends the documented
 * arguments, refuses tools that are missing, drifted or off before any call, validates
 * results, maps errors, and charges every call to `tool_execution`.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

const READ_TOOLS = [
  "search_files",
  "get_file_metadata",
  "read_file_content",
  "list_recent_files",
];

describe("Drive client", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  let sourceId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;

  const toolRow = async (name: string) =>
    (
      await db
        .select()
        .from(tools)
        .where(
          and(eq(tools.ownerId, ownerId), eq(tools.toolSourceId, sourceId)),
        )
    ).find((t) => t.name === name)!;

  const toolExecutions = async () =>
    (
      await db
        .select()
        .from(rateLimitCounters)
        .where(
          and(
            eq(rateLimitCounters.ownerId, ownerId),
            eq(rateLimitCounters.action, "tool_execution"),
          ),
        )
    ).reduce((n, r) => n + r.count, 0);

  const session = <T>(
    fn: Parameters<typeof withDriveSession<T>>[3],
  ): Promise<T> => withDriveSession(db, ownerId, sourceId, fn);

  const codeOf = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch (e) {
      if (e instanceof DriveError) return e.code;
      throw e;
    }
    return "no error";
  };

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Ada" })).id;
    fake = await startFakeMcpServer({
      drive: {},
      requireAuth: "Bearer drive-test-token",
    });
    const added = await addToolSource(db, ownerId, {
      personaId,
      name: "Fake Drive",
      url: fake.url,
      transport: "http",
      authHeaderName: "Authorization",
      authHeaderValue: "Bearer drive-test-token",
    });
    if (!added.ok) throw new Error(added.error.message);
    sourceId = added.data.id;
    await testToolSource(db, ownerId, { id: sourceId });
    const [src] = await listToolSourcesWithTools(db, ownerId, personaId);
    for (const name of [...READ_TOOLS, "create_file"])
      await setToolPermission(db, ownerId, {
        toolId: src.tools.find((t) => t.name === name)!.id,
        permission: "approval",
      });
  });
  afterAll(() => fake.close());
  beforeEach(() => {
    fake.drive!.fail = null;
    fake.calls.length = 0;
    fake.options.requireAuth = "Bearer drive-test-token";
  });

  it("lists recent files with Google's arguments and fields", async () => {
    const page = await session((s) => s.listRecent());
    expect(fake.calls.at(-1)).toEqual({
      name: "list_recent_files",
      arguments: {
        orderBy: "lastModified",
        pageSize: 25,
        excludeContentSnippets: true,
      },
    });
    const doc = page.files.find((f) => f.id === "docLighthouseLog01")!;
    expect(doc).toMatchObject({
      title: "Keeper's log",
      mimeType: "application/vnd.google-apps.document",
      parentId: "folderLighthouse01",
      viewUrl: "https://drive.google.com/file/d/docLighthouseLog01/view",
      modifiedTime: "2026-11-01T10:00:00.000Z",
    });
  });

  it("escapes title searches and lists folder children across pages", async () => {
    const found = await session((s) => s.searchByTitle("Keeper's"));
    expect(fake.calls.at(-1)!.arguments.query).toBe(
      "title contains 'Keeper\\'s'",
    );
    expect(found.files.map((f) => f.id)).toEqual(["docLighthouseLog01"]);

    const all = await session((s) =>
      s.listAllChildren("folderLighthouse01", 2),
    );
    expect(all.map((f) => f.id).sort()).toEqual(
      [
        "docLighthouseLog01",
        "mdLighthouseNote01",
        "pdfLighthouseMap01",
        "sheetLighthouse001",
      ].sort(),
    );
    const listCalls = fake.calls.filter((c) => c.name === "search_files");
    expect(listCalls.at(-1)!.arguments.query).toBe(
      "parentId = 'folderLighthouse01'",
    );
    expect(listCalls.length).toBeGreaterThan(2); // paged
  });

  it("reads metadata and text", async () => {
    const meta = await session((s) => s.getMetadata("docLighthouseLog01"));
    expect(meta.modifiedTime).toBe("2026-11-01T10:00:00.000Z");
    expect(await session((s) => s.readContent("docLighthouseLog01"))).toEqual({
      text: "The keeper's log records that the lamp was relit on 3 May 1923 after the storm.",
    });
    fake.drive!.fail = "text_unsupported";
    expect(await session((s) => s.readContent("docLighthouseLog01"))).toEqual({
      unsupported: true,
    });
  });

  it("refuses a bad id before sending anything", async () => {
    expect(await codeOf(session((s) => s.getMetadata("x'; drop")))).toBe(
      "invalid_input",
    );
    expect(await codeOf(session((s) => s.listAllChildren("short")))).toBe(
      "invalid_input",
    );
    expect(fake.calls).toEqual([]);
  });

  it("refuses an off, drifted or missing tool before any call", async () => {
    const meta = await toolRow("get_file_metadata");
    await db
      .update(tools)
      .set({ permission: "off" })
      .where(eq(tools.id, meta.id));
    expect(
      await codeOf(session((s) => s.getMetadata("docLighthouseLog01"))),
    ).toBe("drive_tool_off");
    await db
      .update(tools)
      .set({ permission: "approval", drifted: true })
      .where(eq(tools.id, meta.id));
    expect(
      await codeOf(session((s) => s.getMetadata("docLighthouseLog01"))),
    ).toBe("drive_tool_drifted");
    // A stored fingerprint that no longer matches the live definition is drift too.
    await db
      .update(tools)
      .set({ drifted: false, fingerprint: "stale" })
      .where(eq(tools.id, meta.id));
    expect(
      await codeOf(session((s) => s.getMetadata("docLighthouseLog01"))),
    ).toBe("drive_tool_drifted");
    expect(fake.calls.filter((c) => c.name === "get_file_metadata")).toEqual(
      [],
    );
    // The owner accepts the change: the stored fingerprint matches the live one again.
    await db
      .update(tools)
      .set({
        drifted: false,
        permission: "approval",
        fingerprint: meta.fingerprint,
      })
      .where(eq(tools.id, meta.id));
    expect(
      await codeOf(session((s) => s.getMetadata("docLighthouseLog01"))),
    ).toBe("no error");
    expect(
      await codeOf(
        withDriveSession(db, ownerId, "no-such-source", (s) => s.listRecent()),
      ),
    ).toBe("drive_tool_missing");
  });

  it("maps errors", async () => {
    fake.drive!.fail = "rate_limited";
    expect(await codeOf(session((s) => s.listRecent()))).toBe("drive_limit");
    fake.drive!.fail = "quota";
    expect(await codeOf(session((s) => s.listRecent()))).toBe("drive_limit");
    fake.drive!.fail = "unavailable";
    expect(await codeOf(session((s) => s.listRecent()))).toBe(
      "drive_unavailable",
    );
    // A refused listing names no file, so it doesn't say "deleted or unshared"
    // (live check L2); the code stays file_gone, so checks still remove nothing.
    fake.drive!.fail = "forbidden";
    const refused = await session((s) => s.listRecent()).catch((e) => e);
    expect(refused).toMatchObject({ code: "file_gone" });
    expect(refused.message).toMatch(/refused to list/);
    expect(refused.message).not.toMatch(/deleted/);
    fake.drive!.fail = "malformed";
    expect(await codeOf(session((s) => s.listRecent()))).toBe(
      "drive_unexpected_response",
    );
    fake.drive!.fail = null;
    expect(
      await codeOf(session((s) => s.getMetadata("noSuchFile000001"))),
    ).toBe("file_gone");
    fake.drive!.files.get("txtOrchardNotes01")!.accessRemoved = true;
    expect(
      await codeOf(session((s) => s.getMetadata("txtOrchardNotes01"))),
    ).toBe("file_gone");
    fake.drive!.files.get("txtOrchardNotes01")!.accessRemoved = false;
    fake.options.requireAuth = "Bearer rotated";
    expect(await codeOf(session((s) => s.listRecent()))).toBe("sign_in_needed");
  });

  it("charges every call to tool_execution", async () => {
    const before = await toolExecutions();
    await session(async (s) => {
      await s.listRecent();
      await s.getMetadata("docLighthouseLog01");
    });
    expect((await toolExecutions()) - before).toBe(2);
  });

  it("creates a file with the documented arguments", async () => {
    const created = await session((s) =>
      s.createFile({
        title: "Summary",
        parentId: "folderLighthouse01",
        contentMimeType: "text/markdown",
        textContent: "# Summary",
      }),
    );
    expect(fake.calls.at(-1)).toEqual({
      name: "create_file",
      arguments: {
        title: "Summary",
        parentId: "folderLighthouse01",
        contentMimeType: "text/markdown",
        textContent: "# Summary",
      },
    });
    expect(created.mimeType).toBe("application/vnd.google-apps.document");
    expect(fake.drive!.created).toHaveLength(1);
  });
});
