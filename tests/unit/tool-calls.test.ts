import assert from "node:assert/strict";
import { test } from "vitest";
import { mockData } from "@/lib/mock-data";
import {
  decideToolCall,
  finishToolCall,
  mockToolResult,
} from "@/lib/tool-calls";
import type { ToolCall } from "@/lib/types";

const calls = mockData.personas.sage.toolCalls;
const [read, write1, write2] = calls;
const now = "2026-10-18T23:50:00.000Z";
function byId(list: ToolCall[], id: string): ToolCall {
  const call = list.find((c) => c.id === id);
  if (!call) throw new Error(`missing tool call ${id}`);
  return call;
}

test("approve moves a pending write to running, then completed", () => {
  const running = decideToolCall(calls, write1.id, "approve", now);
  const call = byId(running, write1.id);
  assert.equal(call.status, "running");
  assert.equal(call.decidedAt, now);
  const done = finishToolCall(running, write1.id, {
    ok: true,
    result: mockToolResult(call),
  });
  const finished = byId(done, write1.id);
  assert.equal(finished.status, "completed");
  assert.deepEqual(
    (finished.result as { changed: unknown }).changed,
    write1.args,
  );
});

test("decline marks only that call declined and the other stays pending", () => {
  const next = decideToolCall(calls, write1.id, "decline", now);
  assert.equal(byId(next, write1.id).status, "declined");
  assert.equal(byId(next, write2.id).status, "pending");
  assert.equal(byId(next, read.id).status, "completed");
  assert.equal(byId(calls, write1.id).status, "pending");
});

test("decisions are ignored for read calls and already-decided calls", () => {
  assert.deepEqual(decideToolCall(calls, read.id, "approve", now), calls);
  const declined = decideToolCall(calls, write1.id, "decline", now);
  assert.deepEqual(
    decideToolCall(declined, write1.id, "approve", now),
    declined,
  );
  assert.deepEqual(
    finishToolCall(declined, write1.id, { ok: true, result: {} }),
    declined,
  );
});

test("a running call can fail", () => {
  const running = decideToolCall(calls, write2.id, "approve", now);
  const failed = finishToolCall(running, write2.id, {
    ok: false,
    error: "Notion returned 500",
  });
  const call = byId(failed, write2.id);
  assert.equal(call.status, "failed");
  assert.deepEqual(call.result, { error: "Notion returned 500" });
});
