import { randomUUID } from "node:crypto";
import type { Db } from "@/lib/server/db/client";
import type { LanguageModel } from "ai";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { createConversation } from "@/lib/server/repos/conversations";
import { chatRequest } from "./helpers";

/** 010 test helpers: one chat turn asking for a tool, and one approval. */
export type Chunk = Record<string, unknown> & { type: string };

export const chunksOf = async (res: Response): Promise<Chunk[]> =>
  (await res.text())
    .split("\n")
    .filter((l) => l.startsWith("data: ") && l !== "data: [DONE]")
    .map((l) => JSON.parse(l.slice(6)) as Chunk);

export async function askForTool(
  db: Db,
  ownerId: string,
  personaId: string,
  model: LanguageModel,
  tool = "lookup_note",
) {
  const conversationId = (await createConversation(db, ownerId, personaId)).id;
  const chunks = await chunksOf(
    await handleChat(
      chatRequest({
        conversationId,
        personaId,
        message: {
          id: `u-${randomUUID()}`,
          role: "user",
          parts: [{ type: "text", text: `Please call the ${tool} tool.` }],
        },
      }),
      { db, ownerId, model, embed: async () => null },
    ),
  );
  const card = chunks.find((c) => c.type === "tool-approval-request") as
    { approvalId: string } | undefined;
  return { conversationId, chunks, card };
}

export async function approve(
  db: Db,
  ownerId: string,
  personaId: string,
  model: LanguageModel,
  conversationId: string,
  approvalId: string,
) {
  return chunksOf(
    await handleChat(
      chatRequest({
        conversationId,
        personaId,
        approvals: [{ approvalId, approved: true }],
      }),
      { db, ownerId, model, embed: async () => null },
    ),
  );
}
