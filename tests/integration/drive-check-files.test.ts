import { randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createMockChatModel } from "@/lib/server/ai/mock-model";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { citations } from "@/lib/server/db/schema";
import { getCitation } from "@/lib/server/repos/citations";
import {
  createConversation,
  listMessages,
} from "@/lib/server/repos/conversations";
import { getSource } from "@/lib/server/repos/knowledge";
import { getDriveFile, listChecks } from "@/lib/server/repos/drive";
import { addDriveFiles } from "@/lib/server/drive/selections";
import { runDriveCheck } from "@/lib/server/drive/check";
import { chatRequest } from "./helpers";
import { connectFakeDrive } from "./drive-helpers";

/**
 * 006 T027 (US2, FR-008, FR-009, FR-011, FR-017): checking file selections. A changed
 * file gets a new version (old citations keep theirs), a renamed file keeps its source, a
 * gone file is removed with a reason, an expired sign-in pauses without removing, and a
 * rate limit stops the check for now.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

describe("checking Drive files", () => {
  let ctx: Awaited<ReturnType<typeof connectFakeDrive>>;
  const sourceOf: Record<string, string> = {};

  const check = () =>
    runDriveCheck(ctx.db, ctx.ownerId, ctx.personaId, "manual");

  beforeAll(async () => {
    ctx = await connectFakeDrive();
    const r = await addDriveFiles(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      fileIds: [
        "docLighthouseLog01",
        "txtOrchardNotes01",
        "pdfLighthouseMap01",
      ],
    });
    if (!r.ok) throw new Error(r.error.message);
    for (const a of r.data.added) sourceOf[a.fileId] = a.sourceId;
  });
  afterAll(() => ctx.fake.close());
  beforeEach(() => {
    ctx.fake.drive!.fail = null;
    ctx.fake.options.requireAuth = "Bearer drive-test-token";
  });

  it("finds nothing to do when nothing changed", async () => {
    const r = await check();
    expect(r).toMatchObject({ outcome: "complete", changed: 0, removed: 0 });
    const file = await getDriveFile(
      ctx.db,
      ctx.ownerId,
      sourceOf.docLighthouseLog01,
    );
    expect(file!.lastCheckedAt).toBeInstanceOf(Date);
  });

  it("indexes a changed file as a new version; old citations keep theirs", async () => {
    // Cite the original passage first.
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
    const [cited] = await ctx.db
      .select()
      .from(citations)
      .where(eq(citations.messageId, answer.id));

    const doc = ctx.fake.drive!.files.get("docLighthouseLog01")!;
    doc.text =
      "The keeper's log records that the lamp was relit on 9 June 1924.";
    doc.modifiedTime = "2026-11-03T09:00:00.000Z";
    const r = await check();
    expect(r).toMatchObject({ outcome: "complete", changed: 1, removed: 0 });

    const source = await getSource(
      ctx.db,
      ctx.ownerId,
      sourceOf.docLighthouseLog01,
    );
    expect(source).toMatchObject({ version: 2, status: "ready" });
    const stored = await ctx.blob.get(source!.blobPath!);
    expect(new TextDecoder().decode(stored!.bytes)).toContain("9 June 1924");
    const file = await getDriveFile(ctx.db, ctx.ownerId, source!.id);
    expect(file!.modifiedTime.toISOString()).toBe("2026-11-03T09:00:00.000Z");

    const old = await getCitation(ctx.db, ctx.ownerId, cited.id);
    expect(old).toMatchObject({ status: "changed", sourceVersion: 1 });
    expect(old!.passage).toContain("3 May 1923");
  });

  it("keeps a renamed file's source and updates its title", async () => {
    const f = ctx.fake.drive!.files.get("pdfLighthouseMap01")!;
    f.title = "Harbor map (1931).pdf";
    f.modifiedTime = "2026-11-04T09:00:00.000Z";
    await check();
    const file = await getDriveFile(
      ctx.db,
      ctx.ownerId,
      sourceOf.pdfLighthouseMap01,
    );
    expect(file!.title).toBe("Harbor map (1931).pdf");
    const source = await getSource(
      ctx.db,
      ctx.ownerId,
      sourceOf.pdfLighthouseMap01,
    );
    expect(source).toMatchObject({
      title: "Harbor map (1931).pdf",
      status: "ready",
    });
  });

  it("pauses on an expired sign-in and removes nothing (FR-011, SC-004)", async () => {
    ctx.fake.options.requireAuth = "Bearer rotated";
    ctx.fake.drive!.files.get("txtOrchardNotes01")!.accessRemoved = true;
    const r = await check();
    expect(r).toMatchObject({ outcome: "paused", removed: 0 });
    expect(r.reason).toMatch(/sign in/i);
    const source = await getSource(
      ctx.db,
      ctx.ownerId,
      sourceOf.txtOrchardNotes01,
    );
    expect(source!.status).toBe("ready");
  });

  it("stops for now on a rate limit, removing nothing (FR-017)", async () => {
    ctx.fake.drive!.fail = "rate_limited";
    const r = await check();
    expect(r).toMatchObject({ outcome: "partial", removed: 0 });
    const source = await getSource(
      ctx.db,
      ctx.ownerId,
      sourceOf.txtOrchardNotes01,
    );
    expect(source!.status).toBe("ready");
  });

  it("removes a file that's gone or unshared, with a reason (FR-009)", async () => {
    // Still unshared from the paused case; now the check can see it.
    const r = await check();
    expect(r).toMatchObject({ outcome: "complete", removed: 1 });
    const source = await getSource(
      ctx.db,
      ctx.ownerId,
      sourceOf.txtOrchardNotes01,
    );
    expect(source!.status).toBe("deleted");
    const file = await getDriveFile(
      ctx.db,
      ctx.ownerId,
      sourceOf.txtOrchardNotes01,
    );
    expect(file!.removedReason).toBe("deleted_or_unshared");
    // 001: the snapshot stays for old citations.
    expect(await ctx.blob.get(source!.blobPath!)).not.toBeNull();
  });

  it("removes a trashed file with the reason trashed (live check L6)", async () => {
    ctx.fake.drive!.files.get("pdfLighthouseMap01")!.trashed = true;
    const r = await check();
    expect(r).toMatchObject({ outcome: "complete", removed: 1 });
    const source = await getSource(
      ctx.db,
      ctx.ownerId,
      sourceOf.pdfLighthouseMap01,
    );
    expect(source!.status).toBe("deleted");
    const file = await getDriveFile(
      ctx.db,
      ctx.ownerId,
      sourceOf.pdfLighthouseMap01,
    );
    expect(file!.removedReason).toBe("trashed");
  });

  it("records each check with its counts", async () => {
    const checks = await listChecks(ctx.db, ctx.ownerId, ctx.personaId);
    // Newest first; the first is the trashed-file check.
    expect(checks.map((c) => c.outcome)).toEqual([
      "complete",
      "complete",
      "partial",
      "paused",
      "complete",
      "complete",
      "complete",
    ]);
    expect(checks[0]).toMatchObject({ removed: 1, trigger: "manual" });
    for (const c of checks) expect(c.finishedAt).toBeInstanceOf(Date);
  });
});
