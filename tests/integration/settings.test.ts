import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/server/db/client";
import {
  getSettings,
  listChatModels,
  resetChatModelCacheForTests,
  resolveChatModelId,
  setDefaultChatModel,
  testChatModel,
} from "@/lib/server/settings-service";
import { seedUser } from "./helpers";

/**
 * 001 T105 (FR-030, FR-031, FR-025; R6): settings report key presence only, never values;
 * the default model is the owner's choice, else the deployment's; a persona's choice
 * wins; the public model list is fetched through the guarded path and has a fallback;
 * testing a model counts against the reply rate limit.
 */
const KEY = "sk-ollama-secret-0123456789abcdef";
const publicDns = async () => ["93.184.216.34"];

describe("settings (T105)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    resetChatModelCacheForTests();
  });

  it("reports whether keys are configured, never their values (FR-025)", async () => {
    vi.stubEnv("OLLAMA_API_KEY", KEY);
    vi.stubEnv("AI_GATEWAY_API_KEY", "gw-secret-0123456789");
    const r = await getSettings(db, ownerId);
    expect(r.ok && r.data.providers).toEqual({
      ollama: "configured",
      gateway: "key",
      openaiCompatible: "missing",
    });
    expect(JSON.stringify(r)).not.toContain(KEY);
    expect(JSON.stringify(r)).not.toContain("gw-secret");
  });

  it("uses the deployment default until the owner picks one, then the owner's", async () => {
    vi.stubEnv("OLLAMA_MODEL", "qwen3:32b");
    let r = await getSettings(db, ownerId);
    expect(r.ok && r.data).toMatchObject({
      defaultChatModel: "ollama:qwen3:32b",
      defaultChosen: false,
    });
    expect(
      (await setDefaultChatModel(db, ownerId, { model: "ollama:gpt-oss:20b" }))
        .ok,
    ).toBe(true);
    r = await getSettings(db, ownerId);
    expect(r.ok && r.data).toMatchObject({
      defaultChatModel: "ollama:gpt-oss:20b",
      defaultChosen: true,
      deploymentDefault: "ollama:qwen3:32b",
    });
    await setDefaultChatModel(db, ownerId, { model: null });
    r = await getSettings(db, ownerId);
    expect(r.ok && r.data.defaultChosen).toBe(false);
  });

  it("refuses a model id without a provider", async () => {
    expect(
      (await setDefaultChatModel(db, ownerId, { model: "gpt-oss" })).ok,
    ).toBe(false);
    expect((await setDefaultChatModel(db, ownerId, { model: "" })).ok).toBe(
      false,
    );
  });

  it("resolves persona → workspace → deployment", () => {
    const env = { OLLAMA_MODEL: "base:1" };
    expect(resolveChatModelId("ollama:p", "ollama:w", env)).toBe("ollama:p");
    expect(resolveChatModelId(null, "ollama:w", env)).toBe("ollama:w");
    expect(resolveChatModelId(null, null, env)).toBe("ollama:base:1");
  });

  it("lists the public models, caches them, and falls back when unreachable", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        models: [{ name: "gpt-oss:120b" }, { name: "qwen3:32b" }],
      }),
    );
    const r = await listChatModels(db, ownerId, {
      fetchImpl,
      resolve: publicDns,
    });
    expect(r.ok && r.data.map((m) => m.id)).toEqual(
      expect.arrayContaining(["ollama:gpt-oss:120b", "ollama:qwen3:32b"]),
    );
    await listChatModels(db, ownerId, { fetchImpl, resolve: publicDns });
    expect(fetchImpl).toHaveBeenCalledTimes(1); // cached
    resetChatModelCacheForTests();
    const down = await listChatModels(db, ownerId, {
      fetchImpl: async () => {
        throw new Error("offline");
      },
      resolve: publicDns,
    });
    expect(down.ok && down.data.length).toBeGreaterThan(0); // the defaults
  });

  it("lists the mock benchmark models only with AI_PROVIDER=mock (017)", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({ models: [{ name: "gpt-oss:120b" }] }),
    ) as unknown as typeof fetch;
    resetChatModelCacheForTests();
    vi.stubEnv("AI_PROVIDER", "mock");
    const mock = await listChatModels(db, ownerId, {
      fetchImpl,
      resolve: publicDns,
    });
    expect(
      mock.ok && mock.data.filter((m) => m.via === "mock").map((m) => m.id),
    ).toEqual([
      "mock:bench-pass",
      "mock:bench-no-cite",
      "mock:bench-loop-tools",
      "mock:bench-error",
    ]);
    vi.stubEnv("AI_PROVIDER", "");
    const real = await listChatModels(db, ownerId, {
      fetchImpl,
      resolve: publicDns,
    });
    expect(real.ok && real.data.some((m) => m.via === "mock")).toBe(false);
    resetChatModelCacheForTests();
  });

  it("lists AI Gateway language models only when the Gateway is configured", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      return url.includes("ai-gateway")
        ? Response.json({
            data: [
              { id: "openai/gpt-5", type: "language" },
              { id: "anthropic/claude-sonnet-5.5", type: "language" },
              { id: "openai/text-embedding-3-small", type: "embedding" },
            ],
          })
        : Response.json({ models: [{ name: "gpt-oss:120b" }] });
    }) as unknown as typeof fetch;

    // Real providers only: CI runs every test with AI_PROVIDER=mock, which adds the
    // mock benchmark models (017) to the list.
    vi.stubEnv("AI_PROVIDER", "");
    // No Gateway: Ollama models only, and the Gateway list isn't fetched.
    const without = await listChatModels(db, ownerId, {
      fetchImpl,
      resolve: publicDns,
    });
    expect(without.ok && without.data.every((m) => m.via === "ollama")).toBe(
      true,
    );

    resetChatModelCacheForTests();
    vi.stubEnv("AI_GATEWAY_API_KEY", "gw-secret-0123456789");
    const r = await listChatModels(db, ownerId, {
      fetchImpl,
      resolve: publicDns,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const gateway = r.data.filter((m) => m.via === "gateway").map((m) => m.id);
    // "provider:model" ids, which getChatModel routes through the Gateway.
    expect(gateway).toEqual(["openai:gpt-5", "anthropic:claude-sonnet-5.5"]);
    expect(JSON.stringify(r)).not.toContain("gw-secret");
  });

  it("lists an OpenAI-compatible endpoint's models, sending its key only there", async () => {
    vi.stubEnv("OPENAI_COMPATIBLE_BASE_URL", "http://localhost:1234/v1/");
    vi.stubEnv("OPENAI_COMPATIBLE_API_KEY", "compat-secret-0123456789");
    vi.stubEnv("OPENAI_COMPATIBLE_NAME", "LM Studio");
    const seen: { url: string; auth: string | null }[] = [];
    const fetchImpl = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input instanceof Request ? input.url : input);
        seen.push({
          url,
          auth: new Headers(init?.headers).get("authorization"),
        });
        return url.startsWith("http://localhost:1234")
          ? Response.json({
              data: [{ id: "qwen2.5-7b-instruct" }, { id: "llama-3.1-8b" }],
            })
          : Response.json({ models: [] });
      },
    ) as unknown as typeof fetch;
    const r = await listChatModels(db, ownerId, {
      fetchImpl,
      resolve: publicDns,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const compat = r.data.filter((m) => m.via === "openai-compatible");
    expect(compat.map((m) => m.id)).toEqual([
      "openai-compatible:qwen2.5-7b-instruct",
      "openai-compatible:llama-3.1-8b",
    ]);
    expect(compat.every((m) => m.group === "LM Studio")).toBe(true);
    // The key went only to the endpoint's /models, never to another host or the result.
    const withKey = seen.filter((s) => s.auth?.includes("compat-secret"));
    expect(withKey.map((s) => s.url)).toEqual([
      "http://localhost:1234/v1/models",
    ]);
    expect(JSON.stringify(r)).not.toContain("compat-secret");
    const status = await getSettings(db, ownerId);
    expect(status.ok && status.data.providers.openaiCompatible).toBe(
      "configured",
    );
    expect(JSON.stringify(status)).not.toContain("compat-secret");
  });

  it("testing a model counts against the reply rate limit", async () => {
    vi.stubEnv("RATE_LIMIT_CHAT_PER_10_MIN", "1");
    const other = await seedUser("Tester");
    const run = vi.fn(async () => ({ ok: true, latencyMs: 5 }));
    expect((await testChatModel(db, other, {}, run)).ok).toBe(true);
    const second = await testChatModel(db, other, {}, run);
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error.code).toBe("rate_limited");
    expect(run).toHaveBeenCalledTimes(1);
  });
});
