import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createGateway, simulateReadableStream, type LanguageModel } from "ai";
import { MockLanguageModelV4 } from "ai/test";

/**
 * Model provider factory (research R1/R2, constitution VI).
 * Model ids are "provider:model". Ollama Cloud is the default and needs one key,
 * read from OLLAMA_API_KEY or its alias OLLAMA_CLOUD_API_KEY (OLLAMA_API_KEY wins).
 * Secrets are read here only and never returned to callers.
 */
export type Env = Record<string, string | undefined>;

export class ProviderNotConfiguredError extends Error {
  readonly code = "provider_not_configured";
  constructor(message = "No chat model provider is configured") {
    super(message);
  }
}

const clean = (v: string | undefined) => (v && v.trim() ? v.trim() : undefined);

export function ollamaApiKey(env: Env = process.env): string | undefined {
  return clean(env.OLLAMA_API_KEY) ?? clean(env.OLLAMA_CLOUD_API_KEY);
}

export function isMockProvider(env: Env = process.env): boolean {
  if (env.AI_PROVIDER !== "mock") return false;
  if (env.VERCEL_ENV === "production") {
    throw new Error("AI_PROVIDER=mock is refused in production");
  }
  return true;
}

export type ProviderStatus = {
  chatProvider: "configured" | "missing";
  providers: {
    ollama: "configured" | "missing";
    gateway: "oidc" | "key" | "missing";
  };
  embeddings: "gateway" | "openai-compatible" | "none";
};

export function gatewayAuth(
  env: Env = process.env,
): "oidc" | "key" | "missing" {
  if (clean(env.AI_GATEWAY_API_KEY)) return "key";
  if (clean(env.VERCEL_OIDC_TOKEN)) return "oidc";
  return "missing";
}

export function embeddingMode(
  env: Env = process.env,
): ProviderStatus["embeddings"] {
  const model = clean(env.EMBEDDING_MODEL) ?? "openai/text-embedding-3-small";
  if (model === "none") return "none";
  if (clean(env.EMBEDDING_BASE_URL)) return "openai-compatible";
  return gatewayAuth(env) === "missing" ? "none" : "gateway";
}

/** Reports presence only, never values (FR-025, FR-031). */
export function providerStatus(env: Env = process.env): ProviderStatus {
  const ollama = ollamaApiKey(env) ? "configured" : "missing";
  const gateway = gatewayAuth(env);
  const configured =
    isMockProvider(env) || ollama === "configured" || gateway !== "missing";
  return {
    chatProvider: configured ? "configured" : "missing",
    providers: { ollama, gateway },
    embeddings: embeddingMode(env),
  };
}

export function defaultChatModelId(env: Env = process.env): string {
  return `ollama:${clean(env.OLLAMA_MODEL) ?? "gpt-oss:120b"}`;
}

export function parseModelId(id: string): { provider: string; model: string } {
  const i = id.indexOf(":");
  if (i <= 0 || i === id.length - 1)
    throw new Error(`Invalid model id "${id}" (expected provider:model)`);
  return { provider: id.slice(0, i), model: id.slice(i + 1) };
}

/**
 * Deterministic reply for the mock provider: cites passage [1] when the instructions
 * contain passages, otherwise says the knowledge does not cover the question.
 */
export function mockReplyFor(prompt: unknown): string {
  const raw = JSON.stringify(prompt);
  const m = /<passage n=\\"1\\"[^>]*>\\n([\s\S]*?)\\n<\/passage>/.exec(raw);
  // R4: an accepted memory shows in the reply, so tests can see it was applied.
  const memory = /<memories>\\n[^\\]*?\\n- ([^\\]*?)\\n/.exec(raw)?.[1];
  const remembered = memory ? ` I'll keep in mind: ${memory}` : "";
  if (!m)
    return `My knowledge doesn't cover that yet, so I can't answer it from my sources.${remembered}`;
  const first = m[1]
    .replace(/\\n/g, " ")
    .split(/(?<=[.!?])\s/)[0]
    .slice(0, 200);
  return `From what I know: ${first} [1]${remembered}`;
}

type MockPrompt = Array<{
  role: string;
  content: unknown;
}>;
type MockToolResult = {
  type: string;
  toolName?: string;
  output?: { type: string; value?: unknown };
};

/**
 * Tool behavior of the mock model (R3 tests): when a `…__lookup_note` tool is offered
 * and the user asks about a note, it calls the tool; after a tool result it answers
 * from it with the result's citation label, or acknowledges a decline or an error.
 * R4: when `propose_memory` is offered and the user states a preference ("I prefer …"),
 * it proposes remembering it.
 */
export function mockToolStep(
  prompt: MockPrompt,
  tools: Array<{ type: string; name: string }> | undefined,
):
  | { kind: "call"; toolName: string; input: Record<string, unknown> }
  | { kind: "reply"; text: string }
  | null {
  const last = prompt.at(-1);
  if (last?.role === "tool" && Array.isArray(last.content)) {
    const results = (last.content as MockToolResult[]).filter(
      (c) => c.type === "tool-result",
    );
    const lines = results.map((r) => {
      const out = r.output;
      if (r.toolName === "propose_memory")
        return out?.type === "error-text" || out?.type === "error-json"
          ? "I couldn't suggest remembering that."
          : "I've suggested remembering that. Accept the card if you'd like me to keep it in mind.";
      if (out?.type === "execution-denied")
        return "All right, I won't look that up.";
      if (out?.type === "error-text" || out?.type === "error-json")
        return "The notes tool failed, so I can't check that right now.";
      const value = (out?.value ?? {}) as {
        citation?: string;
        content?: string;
      };
      return `From the note: ${value.content ?? ""} [${value.citation ?? "T1"}]`;
    });
    return lines.length ? { kind: "reply", text: lines.join(" ") } : null;
  }
  if (last?.role !== "user") return null;
  const userText = JSON.stringify(last.content);
  const preference = /\bI prefer ([^."\\]+)/i.exec(userText)?.[1]?.trim();
  if (preference && tools?.some((t) => t.name === "propose_memory"))
    return {
      kind: "call",
      toolName: "propose_memory",
      input: { text: `Prefers ${preference}.` },
    };
  const lookup = tools?.find((t) => /__lookup_note$/.test(t.name));
  if (!lookup || !/\bnote\b/i.test(userText)) return null;
  const title =
    /note (?:titled|called|about) \\?"?([^"\\?.]+)/i
      .exec(userText)?.[1]
      ?.trim() ?? "Harbor schedule";
  return { kind: "call", toolName: lookup.name, input: { title } };
}

/** Deterministic model for tests and e2e (AI_PROVIDER=mock). */
export function createMockChatModel(text?: string): LanguageModel {
  const usage = {
    inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 1, text: 1, reasoning: 0 },
  };
  const finishReason = { unified: "stop" as const, raw: "stop" };
  return new MockLanguageModelV4({
    provider: "mock",
    modelId: "mock",
    doGenerate: async (options) => ({
      content: [{ type: "text", text: text ?? mockReplyFor(options.prompt) }],
      finishReason,
      usage,
      warnings: [],
    }),
    doStream: async (options) => {
      const step = text
        ? null
        : mockToolStep(
            options.prompt as MockPrompt,
            options.tools as Array<{ type: string; name: string }> | undefined,
          );
      if (step?.kind === "call")
        return {
          stream: simulateReadableStream({
            chunks: [
              {
                type: "tool-call" as const,
                toolCallId: `call-${crypto.randomUUID()}`,
                toolName: step.toolName,
                input: JSON.stringify(step.input),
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
      const reply =
        text ??
        (step?.kind === "reply" ? step.text : mockReplyFor(options.prompt));
      return {
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start" as const, id: "t" },
            ...reply.split(/(?<= )/).map((delta) => ({
              type: "text-delta" as const,
              id: "t",
              delta,
            })),
            { type: "text-end" as const, id: "t" },
            { type: "finish" as const, usage, finishReason },
          ],
        }),
      };
    },
  });
}

/**
 * Ollama Cloud (or a self-hosted Ollama) through its OpenAI-compatible API.
 * `includeUsage` sends `stream_options.include_usage`; without it Ollama streams no
 * usage chunk and token counts come back empty. Ollama reports the standard
 * `prompt_tokens` / `completion_tokens` names, which the provider already maps.
 */
export function createOllamaChatModel(
  model: string,
  opts: { apiKey: string; baseURL: string; fetch?: typeof fetch },
): LanguageModel {
  return createOpenAICompatible({
    name: "ollama",
    baseURL: opts.baseURL,
    apiKey: opts.apiKey,
    includeUsage: true,
    fetch: opts.fetch,
  }).chatModel(model);
}

export function getChatModel(
  id: string = defaultChatModelId(),
  env: Env = process.env,
): LanguageModel {
  if (isMockProvider(env)) return createMockChatModel();
  const { provider, model } = parseModelId(id);
  if (provider === "ollama") {
    const apiKey = ollamaApiKey(env);
    if (!apiKey)
      throw new ProviderNotConfiguredError(
        "Add an Ollama Cloud key (OLLAMA_API_KEY)",
      );
    return createOllamaChatModel(model, {
      apiKey,
      baseURL: clean(env.OLLAMA_BASE_URL) ?? "https://ollama.com/v1",
    });
  }
  // Other providers (openai, anthropic, …) go through the Vercel AI Gateway.
  const auth = gatewayAuth(env);
  if (auth === "missing")
    throw new ProviderNotConfiguredError(
      `Provider "${provider}" needs the AI Gateway`,
    );
  return createGateway({ apiKey: clean(env.AI_GATEWAY_API_KEY) })(
    `${provider}/${model}`,
  );
}
