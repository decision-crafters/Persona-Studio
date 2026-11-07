import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { createMockChatModel } from "@/lib/server/ai/mock-model";
import { retrieve } from "@/lib/server/ai/retrieval";
import { removeSource } from "@/lib/server/knowledge-service";
import { createConversation } from "@/lib/server/repos/conversations";
import { chatRequest, seedCitedConversation } from "./helpers";

/**
 * 009 threat-model D2 (FR-013): a removed knowledge source is never retrieved again,
 * neither by retrieval directly nor in a later reply. Citations keep their snapshot
 * (001 FR-013, covered in citation-snapshot.test.ts); this covers new answers only.
 */
describe("removed source is never retrieved (D2)", () => {
  it("returns no passage from a removed source and the next reply has none", async () => {
    const ctx = await seedCitedConversation();
    const before = await retrieve(
      ctx.db,
      ctx.ownerId,
      ctx.personaId,
      "When was the lamp relit?",
      { embed: async () => null },
    );
    expect(before.passages.some((p) => p.sourceId === ctx.sourceId)).toBe(true);

    expect((await removeSource(ctx.db, ctx.ownerId, ctx.sourceId)).ok).toBe(
      true,
    );

    const after = await retrieve(
      ctx.db,
      ctx.ownerId,
      ctx.personaId,
      "When was the lamp relit?",
      { embed: async () => null },
    );
    expect(after.passages.some((p) => p.sourceId === ctx.sourceId)).toBe(false);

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
    const body = await res.text();
    const reply = body
      .split("\n")
      .filter((l) => l.startsWith("data: {"))
      .map((l) => JSON.parse(l.slice(6)) as { type: string; delta?: string })
      .filter((c) => c.type === "text-delta")
      .map((c) => c.delta)
      .join("");
    expect(reply).not.toContain("1923");
    expect(reply).toContain("knowledge doesn't cover");
  });
});
