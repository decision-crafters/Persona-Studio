import type { ToolCall } from "./types";

export type ToolDecision = "approve" | "decline";

/** Delay before a mock approved write call finishes. */
export const mockToolRunMs = 1500;

/** Pending write call → running (approve) or declined. Other calls are unchanged. */
export function decideToolCall(
  calls: ToolCall[],
  id: string,
  decision: ToolDecision,
  now: string,
): ToolCall[] {
  return calls.map((call) =>
    call.id === id && call.kind === "write" && call.status === "pending"
      ? {
          ...call,
          status: decision === "approve" ? "running" : "declined",
          decidedAt: now,
        }
      : call,
  );
}

/** Running call → completed (with a result) or failed. */
export function finishToolCall(
  calls: ToolCall[],
  id: string,
  outcome: { ok: true; result: unknown } | { ok: false; error: string },
): ToolCall[] {
  return calls.map((call) =>
    call.id === id && call.status === "running"
      ? outcome.ok
        ? { ...call, status: "completed", result: outcome.result }
        : { ...call, status: "failed", result: { error: outcome.error } }
      : call,
  );
}

/** Mock result for a completed write, echoing what was changed. */
export function mockToolResult(call: ToolCall): unknown {
  return {
    ok: true,
    source: call.sourceName,
    tool: call.toolName,
    changed: call.args,
    url: `https://example.com/${call.sourceName.toLowerCase()}/${call.id}`,
  };
}
