import { randomBytes, randomUUID } from "node:crypto";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { createConversation } from "@/lib/server/repos/conversations";
import { createPersona } from "@/lib/server/repos/personas";
import { chatRequest, seedUser } from "./helpers";

/**
 * #222: on an OpenAI-compatible endpoint, a reasoning model's tool-using turn failed on its
 * second step, because the reasoning was sent back as `reasoning_content`, which the
 * endpoint rejects. For that provider the turn now leaves reasoning out of the replayed
 * messages; other providers keep it.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

type Chunk = Record<string, unknown> & { type: string };
const chunksOf = async (res: Response): Promise<Chunk[]> =>
  (await res.text())
    .split("\n")
    .filter((l) => l.startsWith("data: ") && l !== "data: [DONE]")
    .map((l) => JSON.parse(l.slice(6)) as Chunk);

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 1 },
};

type PromptMessage = { role: string; content: unknown };

/** Reasons and calls a tool, then answers; refuses a replayed reasoning part like the endpoint. */
function reasoningModel(provider: string) {
  return new MockLanguageModelV4({
    provider,
    modelId: "gpt-oss-like",
    doStream: async (options) => {
      const prompt = options.prompt as PromptMessage[];
      const afterTool = prompt.at(-1)?.role === "tool";
      const replayed = prompt.some(
        (m) =>
          m.role === "assistant" &&
          Array.isArray(m.content) &&
          (m.content as { type: string }[]).some((p) => p.type === "reasoning"),
      );
      if (afterTool && replayed)
        throw new Error(
          "'messages.2' : for 'role:assistant' the following must be satisfied[('messages.2' : property 'reasoning_content' is unsupported)]",
        );
      if (afterTool)
        return {
          stream: simulateReadableStream({
            chunks: [
              { type: "text-start" as const, id: "t" },
              { type: "text-delta" as const, id: "t", delta: "Noted." },
              { type: "text-end" as const, id: "t" },
              {
                type: "finish" as const,
                usage,
                finishReason: { unified: "stop" as const, raw: "stop" },
              },
            ],
          }),
        };
      return {
        stream: simulateReadableStream({
          chunks: [
            { type: "reasoning-start" as const, id: "r" },
            {
              type: "reasoning-delta" as const,
              id: "r",
              delta: "The user stated a preference; propose it.",
            },
            { type: "reasoning-end" as const, id: "r" },
            {
              type: "tool-call" as const,
              toolCallId: `call-${randomUUID()}`,
              toolName: "propose_memory",
              input: JSON.stringify({ text: "The user likes tea." }),
            },
            {
              type: "finish" as const,
              usage,
              finishReason: {
                unified: "tool-calls" as const,
                raw: "tool_calls",
              },
            },
          ],
        }),
      };
    },
  });
}

describe("replayed reasoning on OpenAI-compatible endpoints (#222)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
  });

  const turn = async (provider: string) => {
    const conversation = await createConversation(db, ownerId, personaId);
    return chunksOf(
      await handleChat(
        chatRequest({
          conversationId: conversation.id,
          personaId,
          message: {
            id: `u-${randomUUID()}`,
            role: "user",
            parts: [{ type: "text", text: "I like tea, remember that." }],
          },
        }),
        {
          db,
          ownerId,
          model: reasoningModel(provider),
          embed: async () => null,
        },
      ),
    );
  };

  it("a tool-using turn on a reasoning model finishes", async () => {
    const chunks = await turn("openai-compatible.chat");
    expect(chunks.some((c) => c.type === "error")).toBe(false);
    expect(
      chunks.some((c) => c.type === "text-delta" && c.delta === "Noted."),
    ).toBe(true);
  });

  it("other providers still get their reasoning back (the control)", async () => {
    const chunks = await turn("anthropic.messages");
    expect(chunks.some((c) => c.type === "error")).toBe(true);
  });
});
