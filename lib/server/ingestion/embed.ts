import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createGateway, embedMany, type EmbeddingModel } from "ai";
import { embeddingMode, type Env } from "../ai/providers";
import { logError, logWarn } from "../log";

/** Optional embeddings (research R2): fixed at 1536 dimensions; EMBEDDING_MODEL=none skips. */
export const EMBEDDING_DIMENSIONS = 1536;

export function embeddingModelId(env: Env = process.env): string | null {
  if (embeddingMode(env) === "none") return null;
  return env.EMBEDDING_MODEL?.trim() || "openai/text-embedding-3-small";
}

function model(id: string, env: Env): EmbeddingModel {
  if (embeddingMode(env) === "openai-compatible")
    return createOpenAICompatible({
      name: "embeddings",
      baseURL: env.EMBEDDING_BASE_URL!,
      apiKey: env.EMBEDDING_API_KEY,
    }).embeddingModel(id);
  return createGateway({
    apiKey: env.AI_GATEWAY_API_KEY?.trim() || undefined,
  }).embeddingModel(id);
}

/** Returns null when embeddings are off or fail (retrieval then falls back to lexical). */
export async function embedTexts(
  values: string[],
  env: Env = process.env,
): Promise<{ model: string; embeddings: number[][] } | null> {
  const id = embeddingModelId(env);
  if (!id || !values.length) return null;
  try {
    const { embeddings } = await embedMany({
      model: model(id, env),
      values,
      maxParallelCalls: 2,
    });
    if (embeddings.some((e) => e.length !== EMBEDDING_DIMENSIONS)) {
      logWarn(
        "embed",
        `returned a dimension other than ${EMBEDDING_DIMENSIONS}; skipping`,
        { model: id },
      );
      return null;
    }
    return { model: id, embeddings };
  } catch (e) {
    logWarn("embed", "embedding failed; keeping lexical-only chunks", {
      model: id,
    });
    logError("embed", e);
    return null;
  }
}

export async function embedQuery(
  text: string,
  env: Env = process.env,
): Promise<number[] | null> {
  const r = await embedTexts([text], env);
  return r?.embeddings[0] ?? null;
}
