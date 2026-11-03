import { streamText } from "ai";
import { describe, expect, test } from "vitest";
import { createOllamaChatModel } from "@/lib/server/ai/providers";
import { formatUsage, toUsageMetadata } from "@/lib/chat/usage";

/**
 * Token usage from the Ollama Cloud provider. Its OpenAI-compatible endpoint sends a
 * usage chunk in a stream only when the request sets `stream_options.include_usage`
 * (checked live against gpt-oss:120b on 2026-11-02). The fake fetch below plays that
 * server: it returns usage only when the request asks for it.
 */
function sse(chunks: unknown[]): string {
  return [...chunks.map((c) => `data: ${JSON.stringify(c)}`), "data: [DONE]"]
    .map((l) => `${l}\n\n`)
    .join("");
}

const chunk = (delta: object, finish: string | null = null) => ({
  id: "chatcmpl-1",
  object: "chat.completion.chunk",
  created: 1,
  model: "gpt-oss:120b",
  choices: [{ index: 0, delta, finish_reason: finish }],
});

function fakeOllama(opts: { reportUsage: boolean }) {
  const bodies: Record<string, unknown>[] = [];
  const fetch = async (_url: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    bodies.push(body);
    const asked =
      (body.stream_options as { include_usage?: boolean } | undefined)
        ?.include_usage === true;
    const chunks: unknown[] = [
      chunk({ role: "assistant", content: "Hi" }),
      chunk({}, "stop"),
    ];
    if (opts.reportUsage && asked)
      chunks.push({
        ...chunk({}),
        choices: [],
        usage: {
          prompt_tokens: 69,
          completion_tokens: 20,
          total_tokens: 89,
          prompt_tokens_details: { cached_tokens: 48 },
        },
      });
    return new Response(sse(chunks), {
      headers: { "content-type": "text/event-stream" },
    });
  };
  return { fetch: fetch as typeof globalThis.fetch, bodies };
}

async function run(reportUsage: boolean) {
  const server = fakeOllama({ reportUsage });
  const model = createOllamaChatModel("gpt-oss:120b", {
    apiKey: "test-key",
    baseURL: "https://ollama.test/v1",
    fetch: server.fetch,
  });
  const result = streamText({ model, prompt: "Say hi" });
  const text = await result.text;
  const usage = await result.usage;
  return { text, usage, bodies: server.bodies };
}

describe("token usage from the Ollama provider", () => {
  test("asks the provider to include usage in streamed replies", async () => {
    const { bodies } = await run(true);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({
      stream: true,
      stream_options: { include_usage: true },
    });
  });

  test("maps the reported counts to input and output tokens", async () => {
    const { text, usage } = await run(true);
    expect(text).toBe("Hi");
    expect(toUsageMetadata(usage)).toEqual({
      inputTokens: 69,
      outputTokens: 20,
    });
  });

  test("leaves usage out when the provider reports none, and the reply still arrives", async () => {
    const { text, usage } = await run(false);
    expect(text).toBe("Hi");
    expect(toUsageMetadata(usage)).toBeUndefined();
  });
});

describe("toUsageMetadata", () => {
  test("returns undefined for missing or empty usage", () => {
    expect(toUsageMetadata(undefined)).toBeUndefined();
    expect(
      toUsageMetadata({ inputTokens: undefined, outputTokens: undefined }),
    ).toBeUndefined();
  });

  test("keeps a count that is present even when the other is missing", () => {
    expect(
      toUsageMetadata({ inputTokens: 5, outputTokens: undefined }),
    ).toEqual({ inputTokens: 5 });
    expect(toUsageMetadata({ inputTokens: 0, outputTokens: 3 })).toEqual({
      inputTokens: 0,
      outputTokens: 3,
    });
  });
});

describe("formatUsage", () => {
  test("formats both counts with thousands separators", () => {
    expect(formatUsage({ inputTokens: 1234, outputTokens: 20 })).toBe(
      "1,234 in · 20 out tokens",
    );
  });

  test("formats a single count", () => {
    expect(formatUsage({ outputTokens: 1 })).toBe("1 out token");
    expect(formatUsage({ inputTokens: 7 })).toBe("7 in tokens");
  });

  test("returns null when there is nothing to show", () => {
    expect(formatUsage(undefined)).toBeNull();
    expect(formatUsage({})).toBeNull();
  });
});
