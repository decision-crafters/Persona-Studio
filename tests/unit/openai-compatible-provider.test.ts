import { describe, expect, it } from "vitest";
import {
  getChatModel,
  openAICompatibleConfig,
  ProviderNotConfiguredError,
  providerStatus,
} from "@/lib/server/ai/providers";

/** Owner request 2026-11-08: any OpenAI-compatible chat endpoint as a provider. */
describe("OpenAI-compatible provider", () => {
  const env = {
    OPENAI_COMPATIBLE_BASE_URL: "https://openrouter.example/api/v1/",
    OPENAI_COMPATIBLE_API_KEY: "k-0123456789",
    OPENAI_COMPATIBLE_NAME: "OpenRouter",
  };

  it("reads its configuration, trimming the trailing slash", () => {
    expect(openAICompatibleConfig(env)).toEqual({
      baseURL: "https://openrouter.example/api/v1",
      apiKey: "k-0123456789",
      name: "OpenRouter",
    });
    expect(openAICompatibleConfig({})).toBeNull();
    expect(
      openAICompatibleConfig({ OPENAI_COMPATIBLE_BASE_URL: "ftp://x" }),
    ).toBeNull();
  });

  it("counts as a configured chat provider on its own", () => {
    expect(providerStatus(env)).toMatchObject({
      chatProvider: "configured",
      providers: { openaiCompatible: "configured" },
    });
    expect(providerStatus({}).chatProvider).toBe("missing");
  });

  it("builds a chat model for openai-compatible ids, and refuses when unset", async () => {
    const model = await getChatModel("openai-compatible:qwen2.5-7b", env);
    expect(typeof model).toBe("object");
    expect((model as { modelId?: string }).modelId).toBe("qwen2.5-7b");
    await expect(
      getChatModel("openai-compatible:qwen2.5-7b", {}),
    ).rejects.toBeInstanceOf(ProviderNotConfiguredError);
  });
});
