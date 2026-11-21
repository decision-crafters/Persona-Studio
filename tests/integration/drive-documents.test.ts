import { createHash, randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createMockChatModel } from "@/lib/server/ai/mock-model";
import { handleChat } from "@/lib/server/chat/handle-chat";
import {
  createConversation,
  listMessages,
} from "@/lib/server/repos/conversations";
import { getCreation } from "@/lib/server/repos/drive";
import { addDriveFiles } from "@/lib/server/drive/selections";
import {
  confirmDriveDocument,
  listDriveFolders,
  prepareDriveDocument,
} from "@/lib/server/drive/documents";
import { chatRequest } from "./helpers";
import { connectFakeDrive, DRIVE_READ_TOOLS } from "./drive-helpers";

/**
 * 006 T045 (US5, FR-019–FR-024, SC-008): Save to Drive. The content (with its Sources
 * section) is built and hashed on the server before approval; confirming claims the
 * creation once and calls create_file once with exactly that content. Only new files are
 * made; a failure is recorded and never retried.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

describe("Save to Drive", () => {
  let ctx: Awaited<ReturnType<typeof connectFakeDrive>>;
  let replyId: string;
  const creates = () => ctx.fake.calls.filter((c) => c.name === "create_file");

  beforeAll(async () => {
    ctx = await connectFakeDrive({
      tools: [...DRIVE_READ_TOOLS, "create_file"],
    });
    const added = await addDriveFiles(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      fileIds: ["docLighthouseLog01"],
    });
    if (!added.ok) throw new Error(added.error.message);
    const conversation = await createConversation(
      ctx.db,
      ctx.ownerId,
      ctx.personaId,
    );
    const res = await handleChat(
      chatRequest({
        conversationId: conversation.id,
        personaId: ctx.personaId,
        message: {
          id: `u-${randomUUID()}`,
          role: "user",
          parts: [{ type: "text", text: "When was the lamp relit?" }],
        },
      }),
      {
        db: ctx.db,
        ownerId: ctx.ownerId,
        model: createMockChatModel(),
        embed: async () => null,
      },
    );
    await res.text();
    const [, answer] = await listMessages(ctx.db, ctx.ownerId, conversation.id);
    replyId = answer.id;
  });
  afterAll(() => ctx.fake.close());
  beforeEach(() => {
    ctx.fake.drive!.fail = null;
  });

  const prepareReply = () =>
    prepareDriveDocument(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      origin: "reply",
      messageId: replyId,
    });

  it("prepares a reply with its Sources section, creating nothing", async () => {
    const before = creates().length;
    const r = await prepareReply();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data).toMatchObject({
      origin: "reply",
      docType: "doc",
      parentId: null,
      parentTitle: "My Drive",
      sourceCount: 1,
    });
    expect(r.data.content).toContain("relit");
    expect(r.data.content).toContain("## Sources");
    expect(r.data.content).toContain(
      "Keeper's log — https://drive.google.com/file/d/docLighthouseLog01/view",
    );
    const row = await getCreation(ctx.db, ctx.ownerId, r.data.creationId);
    expect(row).toMatchObject({ status: "prepared", origin: "reply" });
    expect(row!.contentHash).toBe(
      createHash("sha256").update(r.data.content).digest("hex"),
    );
    expect(creates().length).toBe(before);
  });

  it("creates exactly one file with the stored content, once", async () => {
    const prepared = await prepareReply();
    if (!prepared.ok) throw new Error(prepared.error.message);
    const id = prepared.data.creationId;
    const before = creates().length;
    const r = await confirmDriveDocument(ctx.db, ctx.ownerId, {
      creationId: id,
      title: "Lamp answer",
      parentId: "folderLighthouse01",
      // Content from the client is never used (FR-020).
      content: "Injected content",
    } as never);
    expect(r.ok && r.data).toMatchObject({
      status: "created",
      createdAs: "doc",
      viewUrl: expect.stringMatching(/^https:\/\/drive\.google\.com\//),
    });
    expect(creates().length - before).toBe(1);
    expect(creates().at(-1)!.arguments).toMatchObject({
      title: "Lamp answer",
      parentId: "folderLighthouse01",
      contentMimeType: "text/markdown",
      textContent: prepared.data.content,
    });
    const row = await getCreation(ctx.db, ctx.ownerId, id);
    expect(row).toMatchObject({
      status: "created",
      title: "Lamp answer",
      parentId: "folderLighthouse01",
    });
    expect(row!.approvedAt).toBeInstanceOf(Date);
    expect(row!.createdFileId).toBeTruthy();

    const again = await confirmDriveDocument(ctx.db, ctx.ownerId, {
      creationId: id,
      title: "Lamp answer",
    });
    expect(!again.ok && again.error.code).toBe("conflict");
    expect(creates().length - before).toBe(1);
  });

  it("two concurrent confirms create one file (DR5)", async () => {
    const prepared = await prepareReply();
    if (!prepared.ok) throw new Error(prepared.error.message);
    const before = creates().length;
    const results = await Promise.all(
      [1, 2].map(() =>
        confirmDriveDocument(ctx.db, ctx.ownerId, {
          creationId: prepared.data.creationId,
          title: "Raced",
        }),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(creates().length - before).toBe(1);
  });

  it("makes a new file even when the title exists, changing nothing else", async () => {
    const existing = new Map(
      [...ctx.fake.drive!.files.entries()].map(([k, v]) => [k, { ...v }]),
    );
    for (let i = 0; i < 2; i++) {
      const p = await prepareDriveDocument(ctx.db, ctx.ownerId, {
        personaId: ctx.personaId,
        toolSourceId: ctx.toolSourceId,
        origin: "owner_text",
        text: "Meeting notes: check the lamp.",
      });
      if (!p.ok) throw new Error(p.error.message);
      await confirmDriveDocument(ctx.db, ctx.ownerId, {
        creationId: p.data.creationId,
        title: "Notes",
      });
    }
    const notes = ctx.fake.drive!.created.filter((f) => f.title === "Notes");
    expect(notes).toHaveLength(2);
    for (const [id, file] of existing)
      expect(ctx.fake.drive!.files.get(id)).toEqual(file);
    // create_file is the only write tool ever sent (SC-008), and its arguments never
    // name an existing file (DR7).
    expect(ctx.fake.calls.filter((c) => c.name === "copy_file")).toEqual([]);
    for (const c of ctx.fake.calls.filter((c) => c.name === "create_file"))
      for (const key of Object.keys(c.arguments ?? {}))
        expect([
          "title",
          "parentId",
          "contentMimeType",
          "textContent",
          "disableConversionToGoogleType",
        ]).toContain(key);
  });

  it("records a failure and never retries it", async () => {
    const p = await prepareDriveDocument(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      origin: "owner_text",
      text: "Will fail.",
    });
    if (!p.ok) throw new Error(p.error.message);
    ctx.fake.drive!.fail = "unavailable";
    const before = creates().length;
    const r = await confirmDriveDocument(ctx.db, ctx.ownerId, {
      creationId: p.data.creationId,
      title: "Will fail",
    });
    expect(r.ok && r.data.status).toBe("failed");
    expect(r.ok && r.data.error).toBeTruthy();
    expect(creates().length - before).toBe(1);
    ctx.fake.drive!.fail = null;
    const again = await confirmDriveDocument(ctx.db, ctx.ownerId, {
      creationId: p.data.creationId,
      title: "Will fail",
    });
    expect(!again.ok && again.error.code).toBe("conflict");
    expect(creates().length - before).toBe(1);
  });

  it("refuses content changed after preparing (hash check)", async () => {
    const p = await prepareDriveDocument(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      origin: "owner_text",
      text: "Original text.",
    });
    if (!p.ok) throw new Error(p.error.message);
    const row = await getCreation(ctx.db, ctx.ownerId, p.data.creationId);
    await ctx.blob.put(
      row!.contentBlobPath,
      new TextEncoder().encode("Tampered text."),
      "text/markdown",
    );
    const before = creates().length;
    const r = await confirmDriveDocument(ctx.db, ctx.ownerId, {
      creationId: p.data.creationId,
      title: "Tampered",
    });
    expect(r.ok).toBe(false);
    expect(creates().length).toBe(before);
  });

  it("validates input and ownership", async () => {
    const tooLong = await prepareDriveDocument(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      origin: "owner_text",
      text: "x".repeat(50_001),
    });
    expect(!tooLong.ok && tooLong.error.code).toBe("invalid_input");
    const p = await prepareDriveDocument(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      origin: "owner_text",
      text: "Title check.",
    });
    if (!p.ok) throw new Error(p.error.message);
    for (const title of ["", "x".repeat(201)]) {
      const r = await confirmDriveDocument(ctx.db, ctx.ownerId, {
        creationId: p.data.creationId,
        title,
      });
      expect(!r.ok && r.error.code).toBe("invalid_input");
    }
    const brief = await prepareDriveDocument(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      origin: "brief",
      runId: "no-runs-yet",
    });
    // 007 T074 turned briefs on; an unknown run is not found.
    expect(!brief.ok && brief.error.code).toBe("not_found");
    const other = await connectFakeDrive({
      personaName: "Other",
      tools: [...DRIVE_READ_TOOLS, "create_file"],
    });
    try {
      const foreign = await prepareDriveDocument(other.db, other.ownerId, {
        personaId: other.personaId,
        toolSourceId: other.toolSourceId,
        origin: "reply",
        messageId: replyId,
      });
      expect(!foreign.ok && foreign.error.code).toBe("not_found");
      const steal = await confirmDriveDocument(other.db, other.ownerId, {
        creationId: p.data.creationId,
        title: "Mine now",
      });
      expect(!steal.ok && steal.error.code).toBe("not_found");
    } finally {
      await other.fake.close();
    }
  });

  it("refuses when create_file is off", async () => {
    const off = await connectFakeDrive({ personaName: "No create" });
    try {
      const r = await prepareDriveDocument(off.db, off.ownerId, {
        personaId: off.personaId,
        toolSourceId: off.toolSourceId,
        origin: "owner_text",
        text: "Hello.",
      });
      expect(!r.ok && r.error.message).toMatch(/turned off/);
    } finally {
      await off.fake.close();
    }
  });

  it("lists folders for the save dialog", async () => {
    const r = await listDriveFolders(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
    });
    expect(r.ok && r.data.folders.map((f) => f.driveId)).toEqual([
      "folderLighthouse01",
    ]);
  });
});
