import { randomBytes, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { memoryItems } from "@/lib/server/db/schema";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { createConversation } from "@/lib/server/repos/conversations";
import { createPersona } from "@/lib/server/repos/personas";
import {
  createMemoryTool,
  MAX_PROPOSALS_PER_REPLY,
} from "@/lib/server/ai/memory-tool";
import { chatRequest, seedUser } from "./helpers";

/**
 * Threat-model I9: a reply can't propose more than MAX_PROPOSALS_PER_REPLY memories,
 * even when the model calls the tool several times in one step (the calls run
 * concurrently), or when the reply resumes after an approval card in a new request.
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
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

/** A model that calls propose_memory `n` times in its first step, then stops. */
function proposingModel(n: number) {
  return new MockLanguageModelV4({
    provider: "mock",
    modelId: "many-memories",
    doStream: async (options) => {
      const afterTool =
        (options.prompt as { role: string }[]).at(-1)?.role === "tool";
      const calls = afterTool
        ? []
        : Array.from({ length: n }, (_, i) => ({
            type: "tool-call" as const,
            toolCallId: `call-${randomUUID()}-${i}`,
            toolName: "propose_memory",
            input: JSON.stringify({ text: `The user likes topic ${i}.` }),
          }));
      return {
        stream: simulateReadableStream({
          chunks: [
            ...calls,
            {
              type: "finish" as const,
              usage,
              finishReason: afterTool
                ? { unified: "stop" as const, raw: "stop" }
                : { unified: "tool-calls" as const, raw: "tool_calls" },
            },
          ],
        }),
      };
    },
  });
}

describe("memory proposals per reply (I9)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;

  const proposalsFor = (originMessageId: string) =>
    db
      .select({ id: memoryItems.id })
      .from(memoryItems)
      .where(
        and(
          eq(memoryItems.ownerId, ownerId),
          eq(memoryItems.originMessageId, originMessageId),
        ),
      );

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
  });

  it("a step that calls the tool more often than allowed stores only the limit", async () => {
    const conversation = await createConversation(db, ownerId, personaId);
    const userId = `u-${randomUUID()}`;
    const chunks = await chunksOf(
      await handleChat(
        chatRequest({
          conversationId: conversation.id,
          personaId,
          message: {
            id: userId,
            role: "user",
            parts: [{ type: "text", text: "Remember everything about me." }],
          },
        }),
        {
          db,
          ownerId,
          model: proposingModel(MAX_PROPOSALS_PER_REPLY + 2),
          embed: async () => null,
        },
      ),
    );
    expect(
      chunks.filter((c) => c.type === "data-memory-proposal"),
    ).toHaveLength(MAX_PROPOSALS_PER_REPLY);
    expect(await proposalsFor(userId)).toHaveLength(MAX_PROPOSALS_PER_REPLY);
  });

  it("a reply resumed in a new request keeps the same limit", async () => {
    const conversation = await createConversation(db, ownerId, personaId);
    const userId = `u-${randomUUID()}`;
    await chunksOf(
      await handleChat(
        chatRequest({
          conversationId: conversation.id,
          personaId,
          message: {
            id: userId,
            role: "user",
            parts: [{ type: "text", text: "Remember three things." }],
          },
        }),
        {
          db,
          ownerId,
          model: proposingModel(MAX_PROPOSALS_PER_REPLY),
          embed: async () => null,
        },
      ),
    );
    expect(await proposalsFor(userId)).toHaveLength(MAX_PROPOSALS_PER_REPLY);
    // The same reply, continued after an approval card: a fresh tool for the same
    // user message.
    const { tools } = await createMemoryTool(db, ownerId, {
      personaId,
      originMessageId: userId,
    });
    await expect(
      tools.propose_memory.execute!({ text: "One more thing." }, {
        toolCallId: randomUUID(),
        messages: [],
      } as never),
    ).rejects.toThrow("Too many memory proposals in one reply.");
    expect(await proposalsFor(userId)).toHaveLength(MAX_PROPOSALS_PER_REPLY);
  });
});
