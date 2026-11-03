import { randomUUID } from "node:crypto";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { createPersona } from "@/lib/server/repos/personas";
import {
  createConversation,
  listMessages,
} from "@/lib/server/repos/conversations";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { chatRequest, seedUser } from "./helpers";

/** Token counts are saved on the assistant message's metadata (data-model `usage?`). */
function modelWithUsage(input: number | undefined, output: number | undefined) {
  const usage = {
    inputTokens: {
      total: input,
      noCache: input,
      cacheRead: undefined,
      cacheWrite: undefined,
    },
    outputTokens: { total: output, text: output, reasoning: undefined },
  };
  const finishReason = { unified: "stop" as const, raw: "stop" };
  return new MockLanguageModelV4({
    provider: "mock",
    modelId: "mock",
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "text-start" as const, id: "t" },
          { type: "text-delta" as const, id: "t", delta: "Hello there." },
          { type: "text-end" as const, id: "t" },
          { type: "finish" as const, usage, finishReason },
        ],
      }),
    }),
  });
}

async function chatOnce(model: MockLanguageModelV4) {
  process.env.EMBEDDING_MODEL = "none";
  const db = await getDb();
  const ownerId = await seedUser();
  const persona = await createPersona(db, ownerId, { name: "Counter" });
  const conversation = await createConversation(db, ownerId, persona.id);
  const res = await handleChat(
    chatRequest({
      conversationId: conversation.id,
      personaId: persona.id,
      message: {
        id: `u-${randomUUID()}`,
        role: "user",
        parts: [{ type: "text", text: "Hello?" }],
      },
    }),
    { db, ownerId, model, embed: async () => null },
  );
  const streamed = await res.text();
  const [, answer] = await listMessages(db, ownerId, conversation.id);
  return { answer, streamed };
}

describe("token usage on assistant messages", () => {
  it("saves input and output token counts the provider reports", async () => {
    const { answer, streamed } = await chatOnce(modelWithUsage(69, 20));
    expect(answer.role).toBe("assistant");
    expect(answer.metadata).toMatchObject({
      status: "complete",
      usage: { inputTokens: 69, outputTokens: 20 },
    });
    // The client receives the same counts in the message metadata.
    expect(streamed).toContain('"usage":{"inputTokens":69,"outputTokens":20}');
  });

  it("saves the reply without usage when the provider reports none", async () => {
    const { answer } = await chatOnce(modelWithUsage(undefined, undefined));
    expect(answer.metadata).toMatchObject({ status: "complete" });
    expect(answer.metadata).not.toHaveProperty("usage");
    expect(answer.parts).toContainEqual(
      expect.objectContaining({ type: "text", text: "Hello there." }),
    );
  });
});
