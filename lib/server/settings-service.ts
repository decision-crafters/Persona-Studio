import "server-only";
import { displayModelName } from "@/lib/models/display-name";
import { z } from "zod";
import type { Db } from "./db/client";
import { workspaceSettings } from "./db/schema";
import { fail, ok, type ActionResult } from "./actions/result";
import {
  defaultChatModelId,
  gatewayAuth,
  isMockProvider,
  OPENAI_COMPATIBLE,
  openAICompatibleConfig,
  parseModelId,
  providerStatus,
  type ProviderStatus,
} from "./ai/providers";
import { testChatModel as runTest } from "./ai/test-model";
import { ingestionMode } from "./queue";
import { consumeRateLimit, rateLimitMessage } from "./rate-limit";
import { guardedFetch } from "./ssrf";
import { logError } from "./log";

/**
 * Settings (001 T105, FR-030, FR-031; R6). Reports whether keys are present, never their
 * values (FR-025). The default model is the owner's choice when set, otherwise the
 * deployment's (`OLLAMA_MODEL`); a persona's own choice wins over both.
 */
export type Features = { rooms: boolean; evolution: boolean; demo?: boolean };

// Moved to ./model-choice (007): workflow steps need them without this module's imports.
export { resolveChatModelId, workspaceRow } from "./model-choice";
import { resolveChatModelId, workspaceRow } from "./model-choice";
import { BENCH_MOCK_IDS } from "./ai/bench-mock-ids";

export type SettingsDTO = {
  defaultChatModel: string;
  /** True when the owner picked it (otherwise it's the deployment's default). */
  defaultChosen: boolean;
  deploymentDefault: string;
  providers: ProviderStatus["providers"];
  chatProvider: ProviderStatus["chatProvider"];
  embeddings: ProviderStatus["embeddings"];
  ingestion: "queue" | "inline";
  features: Features;
};

export async function getSettings(
  db: Db,
  ownerId: string,
): Promise<ActionResult<SettingsDTO>> {
  const row = await workspaceRow(db, ownerId);
  const status = providerStatus();
  const deploymentDefault = defaultChatModelId();
  return ok({
    defaultChatModel: row?.defaultChatModel ?? deploymentDefault,
    defaultChosen: !!row?.defaultChatModel,
    deploymentDefault,
    providers: status.providers,
    chatProvider: status.chatProvider,
    embeddings: status.embeddings,
    ingestion: ingestionMode(),
    features: row?.features ?? { rooms: false, evolution: false },
  });
}

export type ChatModelOption = {
  id: string;
  label: string;
  /** Which provider runs it. */
  via: "ollama" | "gateway" | "openai-compatible" | "mock";
  /** Display name of the group (the configured endpoint's name, for openai-compatible). */
  group?: string;
};

const OLLAMA_TAGS = "https://ollama.com/api/tags";
/** The AI Gateway's public model list (no key needed). */
const GATEWAY_MODELS = "https://ai-gateway.vercel.sh/v1/models";
const CACHE_MS = 60 * 60_000;
// Best-effort caches of public lists, not durable state (constitution VII).
let cache: { at: number; models: ChatModelOption[] } | null = null;
let gatewayCache: { at: number; models: ChatModelOption[] } | null = null;
let compatibleCache: { at: number; models: ChatModelOption[] } | null = null;

/** Test hook. */
export function resetChatModelCacheForTests() {
  cache = null;
  gatewayCache = null;
  compatibleCache = null;
}

type ListOpts = {
  fetchImpl?: typeof fetch;
  resolve?: (host: string) => Promise<string[]>;
  now?: number;
};

async function fetchJson(url: string, opts: ListOpts): Promise<unknown> {
  const { response } = await guardedFetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(8_000),
    ...(opts.fetchImpl ? { fetchImpl: opts.fetchImpl } : {}),
    ...(opts.resolve ? { resolve: opts.resolve } : {}),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/**
 * The AI Gateway's language models (owner request 2026-11-08: a push-button Vercel
 * deploy usually has the Gateway, not an Ollama key). Ids become "provider:model", which
 * `getChatModel` routes through the Gateway. Listed only when the Gateway is configured.
 */
/**
 * The OpenAI-compatible endpoint's models (`GET {base}/models`, the OpenAI standard).
 * The endpoint is deployer configuration, trusted like OLLAMA_BASE_URL, so a local
 * address is allowed; redirects are still refused and the key is sent only there.
 */
async function compatibleModels(now: number, opts: ListOpts) {
  const config = openAICompatibleConfig();
  if (!config) return [];
  if (compatibleCache && now - compatibleCache.at <= CACHE_MS)
    return compatibleCache.models;
  try {
    const res = await (opts.fetchImpl ?? fetch)(`${config.baseURL}/models`, {
      headers: {
        accept: "application/json",
        ...(config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {}),
      },
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { data?: { id?: unknown }[] };
    const models = (body.data ?? [])
      .map((m) => m.id)
      .filter(
        (id): id is string =>
          typeof id === "string" && id.length > 0 && id.length <= 160,
      )
      .slice(0, 300)
      .map((id) => ({
        id: `${OPENAI_COMPATIBLE}:${id}`,
        label: displayModelName(`${OPENAI_COMPATIBLE}:${id}`),
        via: "openai-compatible" as const,
        group: config.name,
      }));
    compatibleCache = { at: now, models };
    return models;
  } catch (e) {
    logError("settings", e, { step: "list-compatible-models" });
    return [];
  }
}

async function gatewayModels(now: number, opts: ListOpts) {
  if (gatewayAuth() === "missing") return [];
  if (gatewayCache && now - gatewayCache.at <= CACHE_MS)
    return gatewayCache.models;
  try {
    const body = (await fetchJson(GATEWAY_MODELS, opts)) as {
      data?: { id?: unknown; type?: unknown; name?: unknown }[];
    };
    const models = (body.data ?? [])
      .filter((m) => m.type === undefined || m.type === "language")
      .map((m) => m.id)
      .filter(
        (id): id is string =>
          typeof id === "string" &&
          /^[\w.-]+\/[\w.:-]+$/.test(id) &&
          id.length <= 120,
      )
      .slice(0, 300)
      .map((id) => {
        const slash = id.indexOf("/");
        return {
          id: `${id.slice(0, slash)}:${id.slice(slash + 1)}`,
          label: displayModelName(
            `${id.slice(0, slash)}:${id.slice(slash + 1)}`,
          ),
          via: "gateway" as const,
        };
      });
    gatewayCache = { at: now, models };
    return models;
  } catch (e) {
    logError("settings", e, { step: "list-gateway-models" });
    return [];
  }
}

/**
 * Ollama Cloud's public model list (no key), cached for an hour, fetched through the
 * guarded outbound path (009 O1–O3). Falls back to the current defaults when it can't be
 * reached, so the picker always has something to show.
 */
export async function listChatModels(
  db: Db,
  ownerId: string,
  opts: ListOpts = {},
): Promise<ActionResult<ChatModelOption[]>> {
  const now = opts.now ?? Date.now();
  const row = await workspaceRow(db, ownerId);
  if (!cache || now - cache.at > CACHE_MS) {
    try {
      const body = (await fetchJson(OLLAMA_TAGS, opts)) as {
        models?: { name?: unknown; model?: unknown }[];
      };
      const names = (body.models ?? [])
        .map((m) => (typeof m.name === "string" ? m.name : m.model))
        .filter((n): n is string => typeof n === "string" && n.length <= 120)
        .slice(0, 200);
      cache = {
        at: now,
        models: names.map((n) => ({
          id: `ollama:${n}`,
          label: displayModelName(`ollama:${n}`),
          via: "ollama" as const,
        })),
      };
    } catch (e) {
      logError("settings", e, { step: "list-models" });
      cache = null;
    }
  }
  const list: ChatModelOption[] = [
    ...(cache?.models ?? []),
    ...(await gatewayModels(now, opts)),
    ...(await compatibleModels(now, opts)),
    // 017 T009: the mock provider's benchmark models, for the benchmark's own tests.
    ...(isMockProvider()
      ? BENCH_MOCK_IDS.map((id) => ({
          id,
          label: displayModelName(id),
          via: "mock" as const,
        }))
      : []),
  ];
  // The current defaults are always offered, even when a list can't be reached.
  const always = [
    ...new Set([defaultChatModelId(), row?.defaultChatModel].filter(Boolean)),
  ] as string[];
  for (const id of always)
    if (!list.some((m) => m.id === id))
      list.unshift(
        id.startsWith("ollama:")
          ? { id, label: displayModelName(id), via: "ollama" }
          : id.startsWith(`${OPENAI_COMPATIBLE}:`)
            ? {
                id,
                label: displayModelName(id),
                via: "openai-compatible",
                group: openAICompatibleConfig()?.name,
              }
            : { id, label: displayModelName(id), via: "gateway" },
      );
  return ok(list);
}

const modelId = z
  .string()
  .trim()
  .max(160)
  .refine((v) => {
    try {
      parseModelId(v);
      return true;
    } catch {
      return false;
    }
  }, "Use a model id like ollama:deepseek-v4.1-flash");

/** Sets (or, with null, clears) the workspace's default chat model. */
export async function setDefaultChatModel(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ model: string | null }>> {
  const parsed = z.object({ model: modelId.nullable() }).safeParse(input);
  if (!parsed.success)
    return fail(
      "invalid_input",
      "Use a model id like ollama:deepseek-v4.1-flash",
    );
  const model = parsed.data.model;
  await db
    .insert(workspaceSettings)
    .values({ ownerId, defaultChatModel: model })
    .onConflictDoUpdate({
      target: workspaceSettings.ownerId,
      set: { defaultChatModel: model, updatedAt: new Date() },
    });
  return ok({ model });
}

/**
 * 002 FR-004: turns Rooms on or off for the workspace. Off hides rooms; it never deletes
 * them. Other feature flags are kept as they are.
 */
export async function setRoomsEnabled(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ rooms: boolean }>> {
  const parsed = z.object({ enabled: z.boolean() }).safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Choose on or off");
  const current = (await workspaceRow(db, ownerId))?.features ?? {
    rooms: false,
    evolution: false,
  };
  const features = { ...current, rooms: parsed.data.enabled };
  await db
    .insert(workspaceSettings)
    .values({ ownerId, features })
    .onConflictDoUpdate({
      target: workspaceSettings.ownerId,
      set: { features, updatedAt: new Date() },
    });
  return ok({ rooms: features.rooms });
}

/**
 * 016 FR-013: the public demo on or off. Off by default; it never touches the other switches.
 * Until the threat rows DM1–DM8 close (016 PR4, T044), it can't be turned on in Vercel
 * production (FR-017, analyze C1). Turning it off always works.
 */
export async function setDemoEnabled(
  db: Db,
  ownerId: string,
  input: unknown,
  env: Record<string, string | undefined> = process.env,
): Promise<ActionResult<{ demo: boolean }>> {
  const parsed = z.object({ enabled: z.boolean() }).strict().safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Choose on or off");
  if (parsed.data.enabled && env.VERCEL_ENV === "production")
    return fail(
      "forbidden",
      "The public demo can't be turned on in production until its security review is complete.",
    );
  const current = (await workspaceRow(db, ownerId))?.features ?? {
    rooms: false,
    evolution: false,
  };
  const features = { ...current, demo: parsed.data.enabled };
  await db
    .insert(workspaceSettings)
    .values({ ownerId, features })
    .onConflictDoUpdate({
      target: workspaceSettings.ownerId,
      set: { features, updatedAt: new Date() },
    });
  return ok({ demo: parsed.data.enabled });
}

/** One short request to the model; counts against the reply rate limit (009 U4). */
export async function testChatModel(
  db: Db,
  ownerId: string,
  input: unknown,
  run: typeof runTest = runTest,
): Promise<ActionResult<{ ok: boolean; latencyMs?: number; error?: string }>> {
  const parsed = z.object({ model: modelId.optional() }).safeParse(input ?? {});
  if (!parsed.success)
    return fail(
      "invalid_input",
      "Use a model id like ollama:deepseek-v4.1-flash",
    );
  const limit = await consumeRateLimit(db, ownerId, "chat_reply");
  if (!limit.ok)
    return fail(
      "rate_limited",
      rateLimitMessage("chat_reply", limit.retryAfterSeconds),
    );
  const row = await workspaceRow(db, ownerId);
  return ok(
    await run(
      parsed.data.model ?? resolveChatModelId(null, row?.defaultChatModel),
    ),
  );
}
