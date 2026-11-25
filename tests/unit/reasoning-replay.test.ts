import { describe, expect, it } from "vitest";
import type { ModelMessage } from "ai";
import {
  dropsReplayedReasoning,
  withoutReasoning,
} from "@/lib/server/ai/reasoning-replay";

/** #222: which models get reasoning left out of replayed messages, and what is removed. */
describe("reasoning replay", () => {
  const model = (provider: string) =>
    ({ provider, modelId: "m", specificationVersion: "v4" }) as never;

  it("applies to the OpenAI-compatible provider only", () => {
    expect(dropsReplayedReasoning(model("openai-compatible.chat"))).toBe(true);
    expect(dropsReplayedReasoning(model("anthropic.messages"))).toBe(false);
    expect(dropsReplayedReasoning(model("ollama.chat"))).toBe(false);
    expect(dropsReplayedReasoning("openai/gpt-5" as never)).toBe(false);
  });

  it("removes reasoning from assistant messages and keeps everything else", () => {
    const messages: ModelMessage[] = [
      { role: "user", content: "I like tea." },
      {
        role: "assistant",
        content: [
          { type: "reasoning", text: "Propose it." },
          { type: "text", text: "Sure." },
          {
            type: "tool-call",
            toolCallId: "c1",
            toolName: "propose_memory",
            input: { text: "Likes tea." },
          },
        ],
      },
    ];
    const out = withoutReasoning(messages);
    expect(out[0]).toBe(messages[0]);
    expect(out[1]).toEqual({
      role: "assistant",
      content: [
        { type: "text", text: "Sure." },
        {
          type: "tool-call",
          toolCallId: "c1",
          toolName: "propose_memory",
          input: { text: "Likes tea." },
        },
      ],
    });
  });
});
