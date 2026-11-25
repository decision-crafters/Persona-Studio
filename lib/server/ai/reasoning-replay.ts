import type { LanguageModel, ModelMessage } from "ai";

/**
 * #222: the OpenAI-compatible provider sends an assistant message's reasoning back as
 * `reasoning_content` on the next step of a multi-step turn, and some endpoints reject that
 * field (`property 'reasoning_content' is unsupported`), failing every tool-using turn on a
 * reasoning model. For that provider only, reasoning is left out of the messages sent back.
 * Other providers keep it: some need it (for example signed thinking with tool use).
 */
export function dropsReplayedReasoning(model: LanguageModel): boolean {
  return (
    typeof model === "object" &&
    model !== null &&
    "provider" in model &&
    typeof model.provider === "string" &&
    model.provider.startsWith("openai-compatible")
  );
}

/** The messages without reasoning parts in assistant turns. */
export function withoutReasoning(messages: ModelMessage[]): ModelMessage[] {
  return messages.map((m) =>
    m.role === "assistant" && Array.isArray(m.content)
      ? { ...m, content: m.content.filter((p) => p.type !== "reasoning") }
      : m,
  );
}
