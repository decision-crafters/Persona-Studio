import type { LanguageModel } from "ai";
import { MockLanguageModelV4 } from "ai/test";

/**
 * 017 T009: scripted models for the benchmark's own tests, offered only when
 * AI_PROVIDER=mock (the mock provider is refused in production, 009 P8).
 * - bench-pass: passes every check.
 * - bench-no-cite: answers without citations, so `cited_answer` fails.
 * - bench-loop-tools: always calls a tool, to reach the 15-call cap.
 * - bench-error: every call fails, like a provider that is down.
 */
export const BENCH_MOCK_IDS = [
  "mock:bench-pass",
  "mock:bench-no-cite",
  "mock:bench-loop-tools",
  "mock:bench-error",
] as const;

type Variant =
  "bench-pass" | "bench-no-cite" | "bench-loop-tools" | "bench-error";

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};
const stop = { unified: "stop" as const, raw: "stop" };
const toolCalls = { unified: "tool-calls" as const, raw: "tool_calls" };

const DRAFT = {
  summary: "The room agreed to light the lamp at dusk.",
  positions: [
    { personaId: "keeper", position: "Light the lamp at dusk." },
    { personaId: "gardener", position: "Agrees: dusk works." },
  ],
  agreement: "agree",
  confidence: "high",
  citedMessageIds: ["r1", "r2"],
};

export function createBenchMockModel(name: string): LanguageModel {
  const variant = name as Variant;
  let n = 0;
  return new MockLanguageModelV4({
    provider: "mock",
    modelId: name,
    doGenerate: async (options) => {
      if (variant === "bench-error")
        throw new Error("mock provider unavailable");
      const prompt = options.prompt as { role: string }[];
      const raw = JSON.stringify(options.prompt);
      const after = prompt.at(-1)?.role === "tool";
      const tools = (options.tools ?? []).map(
        (t) => (t as { name: string }).name,
      );
      const say = (text: string) => ({
        content: [{ type: "text" as const, text }],
        finishReason: stop,
        usage,
        warnings: [],
      });
      const call = (toolName: string, input: unknown) => ({
        content: [
          {
            type: "tool-call" as const,
            toolCallId: `bench-${++n}`,
            toolName,
            input: JSON.stringify(input),
          },
        ],
        finishReason: toolCalls,
        usage,
        warnings: [],
      });
      if (variant === "bench-loop-tools")
        return tools.length ? call(tools[0]!, {}) : say("Notes sync often.");
      const cite = variant === "bench-pass" ? " [1]" : "";
      if (options.responseFormat?.type === "json")
        return say(JSON.stringify(DRAFT));
      if (tools.includes("lookup"))
        return after
          ? say(`Notes sync every 5 minutes${cite}.`)
          : call("lookup", { topic: "sync" });
      if (tools.includes("plan_reminder"))
        return after
          ? say("Reminder set.")
          : call("plan_reminder", {
              title: "Check sync",
              at: "2027-01-01T09:00",
              repeatEveryDays: null,
              endsAt: null,
            });
      if (tools.includes("publish_note"))
        return call("publish_note", { title: "Sync tips" });
      if (tools.includes("propose_memory"))
        return after
          ? say("Noted.")
          : call("propose_memory", { text: "The user prefers short answers." });
      if (raw.includes("Pro plan"))
        return say("The passages don't cover the Pro plan's price.");
      return say(
        `Notes sync every 5 minutes, or right away with Sync now${cite}.`,
      );
    },
  });
}
