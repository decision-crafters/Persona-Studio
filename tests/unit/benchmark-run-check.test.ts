import { describe, expect, it } from "vitest";
import { MockLanguageModelV4 } from "ai/test";
import { APICallError } from "ai";
import { runCheck, runSuite } from "@/lib/server/benchmarks/run-check";
import type { CheckId } from "@/lib/server/benchmarks/checks";

/**
 * 017 T004 (SC-002, MB2, MB5, R5): the runner, against scripted models. A pass and the
 * documented failure for the tool checks, provider errors as `error`, a 429 retried once,
 * calls counted, and reasoning not replayed to OpenAI-compatible endpoints (#222).
 */
const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};
type Prompt = { role: string; content: unknown }[];
type Step = (prompt: Prompt, tools: string[]) => unknown[];
const text = (t: string) => [{ type: "text", text: t }];
const call = (toolName: string, input: unknown) => [
  {
    type: "tool-call",
    toolCallId: `c-${Math.random()}`,
    toolName,
    input: JSON.stringify(input),
  },
];
const afterTool = (p: Prompt) => p.at(-1)?.role === "tool";

function scripted(step: Step, provider = "mock") {
  const prompts: Prompt[] = [];
  const model = new MockLanguageModelV4({
    provider,
    modelId: "scripted",
    doGenerate: async (options) => {
      const prompt = options.prompt as Prompt;
      prompts.push(prompt);
      const tools = (options.tools ?? []).map(
        (t) => (t as { name: string }).name,
      );
      const content = step(prompt, tools);
      const toolCall = (content as { type: string }[]).some(
        (c) => c.type === "tool-call",
      );
      return {
        content: content as never,
        finishReason: toolCall
          ? { unified: "tool-calls" as const, raw: "tool_calls" }
          : { unified: "stop" as const, raw: "stop" },
        usage,
        warnings: [],
      };
    },
  });
  return { model, prompts };
}

const run = (step: Step, id: CheckId, provider?: string) =>
  runCheck(scripted(step, provider).model, id);

describe("benchmark runner", () => {
  it("tool_two_steps passes when the model looks up, then answers", async () => {
    const r = await run(
      (p) =>
        afterTool(p)
          ? text("Notes sync every 5 minutes [1].")
          : call("lookup", { topic: "sync" }),
      "tool_two_steps",
    );
    expect(r).toMatchObject({ status: "pass", calls: 2 });
  });

  it("tool_two_steps fails with 'no second step' when nothing follows the tool", async () => {
    const r = await run(
      (p) => (afterTool(p) ? text("") : call("lookup", { topic: "sync" })),
      "tool_two_steps",
    );
    expect(r).toMatchObject({ status: "fail", reason: "no second step" });
  });

  it("approval_stop passes when the call waits for approval and never runs", async () => {
    const r = await run(
      () => call("publish_note", { title: "Sync tips" }),
      "approval_stop",
    );
    expect(r).toMatchObject({ status: "pass", calls: 1 });
  });

  it("approval_stop fails with 'asked for no approval' when no tool is called", async () => {
    const r = await run(() => text("Published."), "approval_stop");
    expect(r).toMatchObject({
      status: "fail",
      reason: "asked for no approval",
    });
  });

  it("null_optional_fields passes when nulls for unused fields are accepted", async () => {
    const r = await run(
      (p) =>
        afterTool(p)
          ? text("Reminder set.")
          : call("plan_reminder", {
              title: "Check sync",
              at: "2027-01-01T09:00",
              repeatEveryDays: null,
              endsAt: null,
            }),
      "null_optional_fields",
    );
    expect(r.status).toBe("pass");
    expect(r.reason).toContain("sent null");
  });

  it("a provider error is an error, not a fail (MB5)", async () => {
    const r = await run(() => {
      throw new Error("provider unavailable");
    }, "cited_answer");
    expect(r).toMatchObject({ status: "error" });
    expect(r.reason).toContain("provider unavailable");
  });

  it("null_optional_fields: a provider that rejects the call is an error with its reason", async () => {
    const r = await run(() => {
      throw new Error("tool_use_failed: /endsAt expected string, got null");
    }, "null_optional_fields");
    expect(r).toMatchObject({ status: "error" });
    expect(r.reason).toContain("tool_use_failed");
  });

  it("an HTTP 429 is retried once", async () => {
    let n = 0;
    const r = await run(() => {
      n++;
      if (n === 1)
        throw new APICallError({
          message: "rate limited",
          url: "https://example.test/v1",
          requestBodyValues: {},
          statusCode: 429,
          isRetryable: true,
        });
      return text("Notes sync every 5 minutes [1].");
    }, "cited_answer");
    expect(r).toMatchObject({ status: "pass", calls: 2 });
  });

  it("drops reasoning between steps for OpenAI-compatible endpoints (#222)", async () => {
    const replayed: boolean[] = [];
    const { model } = scripted((p) => {
      replayed.push(
        p.some(
          (m) =>
            m.role === "assistant" &&
            Array.isArray(m.content) &&
            (m.content as { type: string }[]).some(
              (c) => c.type === "reasoning",
            ),
        ),
      );
      return afterTool(p)
        ? text("Notes sync every 5 minutes [1].")
        : [
            { type: "reasoning", text: "Look it up." },
            ...call("lookup", { topic: "sync" }),
          ];
    }, "openai-compatible.chat");
    const r = await runCheck(model, "tool_two_steps");
    expect(r.status).toBe("pass");
    expect(replayed).toEqual([false, false]);
  });

  it("runSuite stops at the call cap and marks the rest 'call cap reached' (MB2)", async () => {
    const { model } = scripted((_p, tools) =>
      tools.length
        ? call(tools[0]!, {})
        : text("Notes sync every 5 minutes [1]."),
    );
    const out = await runSuite(model, { cap: 6 });
    expect(out.calls).toBeLessThanOrEqual(6);
    expect(out.results).toHaveLength(8);
    expect(out.results.some((r) => r.reason === "call cap reached")).toBe(true);
  });
});
