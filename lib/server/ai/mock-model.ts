import { simulateReadableStream, type LanguageModel } from "ai";
import { MockLanguageModelV4 } from "ai/test";

/**
 * Test-only mock chat model (AI_PROVIDER=mock, unit/integration/e2e tests). Kept out of
 * providers.ts so production model code never imports it (009 FR-027, threat-model P8);
 * getChatModel loads it with a dynamic import only when the mock provider is selected.
 */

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
