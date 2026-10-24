import { describe, expect, it } from "vitest";
import { MockLanguageModelV4 } from "ai/test";
import {
  TEST_MAX_OUTPUT_TOKENS,
  testChatModel,
} from "@/lib/server/ai/test-model";

const usage = (reasoning: number, text: number) => ({
  inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: reasoning + text, text, reasoning },
});

describe("testChatModel", () => {
  it("asks for enough output tokens for reasoning models", async () => {
    let asked: number | undefined;
    const model = new MockLanguageModelV4({
      doGenerate: async (opts) => {
        asked = opts.maxOutputTokens;
        return {
          content: [{ type: "text", text: "ok" }],
          finishReason: { unified: "stop", raw: "stop" },
          usage: usage(40, 1),
          warnings: [],
        };
      },
    });
    const r = await testChatModel("ollama:gpt-oss:120b", model);
    expect(r.ok).toBe(true);
    expect(asked).toBe(TEST_MAX_OUTPUT_TOKENS);
    expect(TEST_MAX_OUTPUT_TOKENS).toBeGreaterThanOrEqual(128);
  });

  it("counts a reasoning-only reply cut off by length as reachable", async () => {
    const model = new MockLanguageModelV4({
      doGenerate: async () => ({
        content: [{ type: "reasoning", text: "thinking" }],
        finishReason: { unified: "length", raw: "length" },
        usage: usage(20, 0),
        warnings: [],
      }),
    });
    expect((await testChatModel("ollama:gpt-oss:120b", model)).ok).toBe(true);
  });

  it("reports a provider error without the key", async () => {
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        throw new Error("401 Unauthorized");
      },
    });
    expect(await testChatModel("ollama:x", model)).toMatchObject({
      ok: false,
      error: "The provider rejected the key",
    });
  });
});
