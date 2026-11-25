import { describe, expect, test } from "vitest";
import {
  defaultChatModelId,
  getChatModel,
  isMockProvider,
  ollamaApiKey,
  parseModelId,
  ProviderNotConfiguredError,
  providerStatus,
} from "@/lib/server/ai/providers";

describe("provider factory (T013)", () => {
  test("reads OLLAMA_API_KEY, falls back to the OLLAMA_CLOUD_API_KEY alias, and prefers the canonical name", () => {
    expect(ollamaApiKey({ OLLAMA_API_KEY: "a" })).toBe("a");
    expect(ollamaApiKey({ OLLAMA_CLOUD_API_KEY: "b" })).toBe("b");
    expect(
      ollamaApiKey({ OLLAMA_API_KEY: "a", OLLAMA_CLOUD_API_KEY: "b" }),
    ).toBe("a");
    expect(
      ollamaApiKey({ OLLAMA_API_KEY: "  ", OLLAMA_CLOUD_API_KEY: "b" }),
    ).toBe("b");
  });

  test("reports missing when no key is set, without exposing values", () => {
    const status = providerStatus({ EMBEDDING_MODEL: "none" });
    expect(status).toEqual({
      chatProvider: "missing",
      providers: {
        ollama: "missing",
        gateway: "missing",
        openaiCompatible: "missing",
      },
      embeddings: "none",
    });
    const configured = providerStatus({ OLLAMA_CLOUD_API_KEY: "secret-value" });
    expect(configured.chatProvider).toBe("configured");
    expect(JSON.stringify(configured)).not.toContain("secret-value");
  });

  test("throws provider_not_configured for the default model without a key", async () => {
    await expect(getChatModel(defaultChatModelId({}), {})).rejects.toThrow(
      ProviderNotConfiguredError,
    );
  });

  test("builds an Ollama model from the alias key", async () => {
    const model = await getChatModel("ollama:gpt-oss:120b", {
      OLLAMA_CLOUD_API_KEY: "k",
    });
    expect(typeof model === "object" && model.modelId).toBe("gpt-oss:120b");
  });

  test("refuses AI_PROVIDER=mock in production", async () => {
    expect(isMockProvider({ AI_PROVIDER: "mock" })).toBe(true);
    expect(() =>
      isMockProvider({ AI_PROVIDER: "mock", VERCEL_ENV: "production" }),
    ).toThrow(/refused/);
    await expect(
      getChatModel("ollama:x", {
        AI_PROVIDER: "mock",
        VERCEL_ENV: "production",
      }),
    ).rejects.toThrow();
  });

  test("model ids are provider:model and OLLAMA_MODEL overrides the default", () => {
    expect(parseModelId("ollama:gpt-oss:120b")).toEqual({
      provider: "ollama",
      model: "gpt-oss:120b",
    });
    expect(() => parseModelId("nocolon")).toThrow();
    expect(defaultChatModelId({ OLLAMA_MODEL: "qwen3:32b" })).toBe(
      "ollama:qwen3:32b",
    ); // 2026-11-25 (owner): the default moved from gpt-oss:120b to a newer model.
    expect(defaultChatModelId({})).toBe("ollama:deepseek-v4.1-flash");
  });
});
