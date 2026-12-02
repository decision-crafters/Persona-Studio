import { beforeAll, describe, expect, it } from "vitest";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import {
  createConversation,
  listMessages,
} from "@/lib/server/repos/conversations";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { createMockChatModel } from "@/lib/server/ai/mock-model";
import { chatRequest, seedCitedConversation } from "./helpers";

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

/**
 * A model that streams one word every 250 ms (about 10 s in all), so a stop sent after the
 * first word lands midway even on a loaded CI machine. (The remaining flakiness was the
 * Request being garbage-collected mid-stream, which disconnected its signal; fixed by
 * lib/server/request-signal.ts.)
 */
function slowModel() {
  const words = Array.from({ length: 40 }, (_, i) => `word${i} `);
  return new MockLanguageModelV4({
    provider: "mock",
    modelId: "mock-slow",
    doStream: async () => ({
      stream: simulateReadableStream({
        chunkDelayInMs: 250,
        chunks: [
          { type: "text-start" as const, id: "t" },
          ...words.map((delta) => ({
            type: "text-delta" as const,
            id: "t",
            delta,
          })),
          { type: "text-end" as const, id: "t" },
          {
            type: "finish" as const,
            usage,
            finishReason: { unified: "stop" as const, raw: "stop" },
          },
        ],
      }),
    }),
  });
}

/** T063: a stopped reply is saved once as `stopped` and is not duplicated on return. */
describe("stopping a reply", () => {
  let ctx: Awaited<ReturnType<typeof seedCitedConversation>>;
  beforeAll(async () => {
    ctx = await seedCitedConversation();
  });

  it("persists the partial reply once with status `stopped`", async () => {
    const conv = await createConversation(ctx.db, ctx.ownerId, ctx.personaId);
    const controller = new AbortController();
    const res = await handleChat(
      chatRequest(
        {
          conversationId: conv.id,
          personaId: ctx.personaId,
          message: {
            id: "stop-u1",
            role: "user",
            parts: [{ type: "text", text: "Tell me a long story" }],
          },
        },
        controller.signal,
      ),
      {
        db: ctx.db,
        ownerId: ctx.ownerId,
        model: slowModel(),
        embed: async () => null,
      },
    );
    expect(res.status).toBe(200);

    // Read until the first words arrive, then stop, then drain what is left.
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let seen = "";
    while (!seen.includes("text-delta")) {
      const { value, done } = await reader.read();
      if (done) break;
      seen += decoder.decode(value);
    }
    controller.abort();
    while (!(await reader.read()).done);

    // onEnd persists asynchronously after the stream closes.
    let rows = await listMessages(ctx.db, ctx.ownerId, conv.id);
    for (let i = 0; i < 40 && rows.length < 2; i++) {
      await new Promise((r) => setTimeout(r, 25));
      rows = await listMessages(ctx.db, ctx.ownerId, conv.id);
    }
    expect(rows.map((r) => r.role)).toEqual(["user", "assistant"]);
    const assistant = rows[1];
    expect(assistant.metadata).toMatchObject({ status: "stopped" });
    // #83: in direct chat the owner's own Stop stops a reply, so no cause is claimed.
    expect(assistant.metadata?.stopReason).toBeUndefined();
    const text = (assistant.parts as { type: string; text?: string }[])
      .filter((p) => p.type === "text")
      .map((p) => p.text)
      .join("");
    expect(text).toContain("word0");
    expect(text).not.toContain("word39");

    // Returning to the conversation and continuing never duplicates the stopped reply.
    const next = await handleChat(
      chatRequest({
        conversationId: conv.id,
        personaId: ctx.personaId,
        message: {
          id: "stop-u2",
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
    await next.text();
    const after = await listMessages(ctx.db, ctx.ownerId, conv.id);
    expect(after.map((r) => r.role)).toEqual([
      "user",
      "assistant",
      "user",
      "assistant",
    ]);
    expect(after.filter((r) => r.id === assistant.id)).toHaveLength(1);
    expect(after[1].metadata).toMatchObject({ status: "stopped" });
    expect(after[3].metadata).toMatchObject({ status: "complete" });
  });
});
