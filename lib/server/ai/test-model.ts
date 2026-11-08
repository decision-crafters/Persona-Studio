import { generateText, type LanguageModel } from "ai";
import { redact } from "../log";
import {
  defaultChatModelId,
  getChatModel,
  ProviderNotConfiguredError,
} from "./providers";

/**
 * testChatModel (server-actions.md › Settings). Reasoning models such as gpt-oss spend
 * their first tokens thinking, so a one-token request returns no text (finish=length).
 * The budget is large enough for a short reply, and any completed call counts as ok.
 */
export const TEST_MAX_OUTPUT_TOKENS = 256;

export async function testChatModel(
  modelId: string = defaultChatModelId(),
  model?: LanguageModel,
): Promise<{ ok: boolean; latencyMs?: number; error?: string }> {
  const started = Date.now();
  try {
    const result = await generateText({
      model: model ?? (await getChatModel(modelId)),
      prompt: "Reply with the single word: ok",
      maxOutputTokens: TEST_MAX_OUTPUT_TOKENS,
      maxRetries: 0,
      timeout: 20_000,
    });
    const latencyMs = Date.now() - started;
    const produced =
      result.text.trim().length > 0 ||
      (result.reasoningText ?? "").length > 0 ||
      (result.usage.outputTokens ?? 0) > 0;
    return produced
      ? { ok: true, latencyMs }
      : { ok: false, latencyMs, error: "The model returned nothing" };
  } catch (e) {
    if (e instanceof ProviderNotConfiguredError)
      return { ok: false, error: e.message };
    const msg = (e as Error).message ?? "Request failed";
    // 001 T112 / FR-025: provider errors can echo part of a key ("Incorrect API key
    // provided: sk-…"); this text goes to the browser, so it's redacted first.
    return {
      ok: false,
      error: /401|unauthor|api key/i.test(msg)
        ? "The provider rejected the key"
        : redact(msg).slice(0, 200),
    };
  }
}
