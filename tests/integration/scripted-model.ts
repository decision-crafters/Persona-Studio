import { randomUUID } from "node:crypto";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";

/**
 * A test model that answers with `reply` and, when the named tool is offered, calls it with
 * `input` in the same step; after a tool result it says "Noted." (or `opts.afterTool`). It records every prompt
 * and tool list it saw, so tests can check what a turn was told and offered.
 */
const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

export function scriptedModel(
  reply: string,
  call?: { toolName: string; input: Record<string, unknown> },
  opts: { afterTool?: string } = {},
) {
  const seen: { prompt: string; tools: string[] }[] = [];
  const model = new MockLanguageModelV4({
    provider: "mock",
    modelId: "scripted",
    doStream: async (options) => {
      const tools = ((options.tools ?? []) as { name: string }[]).map(
        (t) => t.name,
      );
      seen.push({ prompt: JSON.stringify(options.prompt), tools });
      const afterTool =
        (options.prompt as { role: string }[]).at(-1)?.role === "tool";
      const calls =
        !afterTool && call && tools.includes(call.toolName)
          ? [
              {
                type: "tool-call" as const,
                toolCallId: `call-${randomUUID()}`,
                toolName: call.toolName,
                input: JSON.stringify(call.input),
              },
            ]
          : [];
      return {
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start" as const, id: "t" },
            {
              type: "text-delta" as const,
              id: "t",
              delta: afterTool ? (opts.afterTool ?? "Noted.") : reply,
            },
            { type: "text-end" as const, id: "t" },
            ...calls,
            {
              type: "finish" as const,
              usage,
              finishReason: calls.length
                ? { unified: "tool-calls" as const, raw: "tool_calls" }
                : { unified: "stop" as const, raw: "stop" },
            },
          ],
        }),
      };
    },
  });
  return Object.assign(model, { seen });
}
