import { randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMockChatModel } from "@/lib/server/ai/mock-model";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { citations } from "@/lib/server/db/schema";
import { getCitation } from "@/lib/server/repos/citations";
import {
  createConversation,
  listMessages,
} from "@/lib/server/repos/conversations";
import { addDriveFiles } from "@/lib/server/drive/selections";
import { chatRequest } from "./helpers";
import { connectFakeDrive } from "./drive-helpers";

/**
 * 006 T017 (FR-006): a cited Drive passage links back to the file, with its version and
 * the existing current/changed/removed status.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

describe("Drive citations", () => {
  let ctx: Awaited<ReturnType<typeof connectFakeDrive>>;
  beforeAll(async () => {
    ctx = await connectFakeDrive();
    const r = await addDriveFiles(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      fileIds: ["docLighthouseLog01"],
    });
    if (!r.ok) throw new Error(r.error.message);
  });
  afterAll(() => ctx.fake.close());

  it("cites the Drive passage with its link and version", async () => {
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
    const [row] = await ctx.db
      .select()
      .from(citations)
      .where(eq(citations.messageId, answer.id));
    expect(row).toBeDefined();
    const dto = await getCitation(ctx.db, ctx.ownerId, row.id);
    expect(dto).toMatchObject({
      sourceKind: "drive",
      sourceTitle: "Keeper's log",
      sourceVersion: 1,
      status: "current",
      sourceLink: "https://drive.google.com/file/d/docLighthouseLog01/view",
    });
    expect(dto!.passage).toContain("relit on 3 May 1923");
  });

  it("gives non-Drive citations no link", async () => {
    // A citation whose source isn't a Drive file has no sourceLink.
    const [row] = await ctx.db.select().from(citations).limit(1);
    await ctx.db
      .update(citations)
      .set({ sourceKind: "text", sourceId: null })
      .where(eq(citations.id, row.id));
    const dto = await getCitation(ctx.db, ctx.ownerId, row.id);
    expect(dto!.sourceLink).toBeUndefined();
  });
});
