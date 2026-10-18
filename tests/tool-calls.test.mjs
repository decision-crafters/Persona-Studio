import assert from "node:assert/strict";
import test from "node:test";
import { mockData } from "../lib/mock-data.ts";
import {
  decideToolCall,
  finishToolCall,
  mockToolResult,
} from "../lib/tool-calls.ts";

const calls = mockData.personas.sage.toolCalls;
const [read, write1, write2] = calls;
const now = "2026-10-18T23:50:00.000Z";

test("approve moves a pending write to running, then completed", () => {
  const running = decideToolCall(calls, write1.id, "approve", now);
  const call = running.find((c) => c.id === write1.id);
  assert.equal(call.status, "running");
  assert.equal(call.decidedAt, now);
  const done = finishToolCall(running, write1.id, {
    ok: true,
    result: mockToolResult(call),
  });
  const finished = done.find((c) => c.id === write1.id);
  assert.equal(finished.status, "completed");
  assert.deepEqual(finished.result.changed, write1.args);
});

test("decline marks only that call declined and the other stays pending", () => {
  const next = decideToolCall(calls, write1.id, "decline", now);
  assert.equal(next.find((c) => c.id === write1.id).status, "declined");
  assert.equal(next.find((c) => c.id === write2.id).status, "pending");
  assert.equal(next.find((c) => c.id === read.id).status, "completed");
  assert.equal(calls.find((c) => c.id === write1.id).status, "pending");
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
  const call = failed.find((c) => c.id === write2.id);
  assert.equal(call.status, "failed");
  assert.deepEqual(call.result, { error: "Notion returned 500" });
});
