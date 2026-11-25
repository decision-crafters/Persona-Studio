import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createGateway, type LanguageModel } from "ai";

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
    openaiCompatible: "configured" | "missing";
  };
  embeddings: "gateway" | "openai-compatible" | "none";
};

/** Model ids for the OpenAI-compatible endpoint use this provider prefix. */
export const OPENAI_COMPATIBLE = "openai-compatible";

/**
 * Any OpenAI-compatible chat endpoint (owner request 2026-11-08), for example OpenRouter,
 * Together, Groq, vLLM, LM Studio or a self-hosted Ollama. Configured by the deployer in
 * the environment (trusted like OLLAMA_BASE_URL, so a local address is allowed); the key
 * is optional and never returned.
 */
export function openAICompatibleConfig(
  env: Env = process.env,
): { baseURL: string; apiKey?: string; name: string } | null {
  const baseURL = clean(env.OPENAI_COMPATIBLE_BASE_URL);
  if (!baseURL) return null;
  try {
    const url = new URL(baseURL);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  } catch {
    return null;
  }
  return {
    baseURL: baseURL.replace(/\/+$/, ""),
    apiKey: clean(env.OPENAI_COMPATIBLE_API_KEY),
    name: (clean(env.OPENAI_COMPATIBLE_NAME) ?? "OpenAI-compatible").slice(
      0,
      40,
    ),
  };
}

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
  const openaiCompatible = openAICompatibleConfig(env)
    ? "configured"
    : "missing";
  const configured =
    isMockProvider(env) ||
    ollama === "configured" ||
    gateway !== "missing" ||
    openaiCompatible === "configured";
  return {
    chatProvider: configured ? "configured" : "missing",
    providers: { ollama, gateway, openaiCompatible },
    embeddings: embeddingMode(env),
  };
}

/**
 * The Ollama Cloud model used when neither OLLAMA_MODEL nor a workspace or persona model is
 * set. Chosen 2026-11-25 (owner) over gpt-oss:120b after a comparison on Ollama Cloud:
 * cited answers, a two-step tool turn, the outcome draft's JSON, honest refusals and planted
 * instructions all passed, and it was the fastest of the newer models.
 */
export const DEFAULT_OLLAMA_MODEL = "deepseek-v4.1-flash";

export function defaultChatModelId(env: Env = process.env): string {
  return `ollama:${clean(env.OLLAMA_MODEL) ?? DEFAULT_OLLAMA_MODEL}`;
}

export function parseModelId(id: string): { provider: string; model: string } {
  const i = id.indexOf(":");
  if (i <= 0 || i === id.length - 1)
    throw new Error(`Invalid model id "${id}" (expected provider:model)`);
  return { provider: id.slice(0, i), model: id.slice(i + 1) };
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

/**
 * The chat model for a "provider:model" id. The test mock (AI_PROVIDER=mock) lives in
 * ./mock-model and is imported only when selected, so production code never loads it
 * (009 P8). It is refused on a production deployment.
 */
export async function getChatModel(
  id: string = defaultChatModelId(),
  env: Env = process.env,
): Promise<LanguageModel> {
  if (isMockProvider(env)) {
    // 017 T009: scripted benchmark models, for the benchmark's own tests.
    if (id.startsWith("mock:bench-")) {
      const { createBenchMockModel } = await import("./mock-bench-models");
      return createBenchMockModel(id.slice("mock:".length));
    }
    const { createMockChatModel } = await import("./mock-model");
    return createMockChatModel();
  }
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
  if (provider === OPENAI_COMPATIBLE) {
    const config = openAICompatibleConfig(env);
    if (!config)
      throw new ProviderNotConfiguredError(
        "Set OPENAI_COMPATIBLE_BASE_URL to use this model",
      );
    return createOpenAICompatible({
      name: "openai-compatible",
      baseURL: config.baseURL,
      ...(config.apiKey ? { apiKey: config.apiKey } : {}),
      includeUsage: true,
    }).chatModel(model);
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
