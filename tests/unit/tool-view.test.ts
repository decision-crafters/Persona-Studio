import { describe, expect, test } from "vitest";
import {
  pendingApprovalResponses,
  toolCallsFromMessages,
} from "@/lib/chat/tool-view";
import { toViewMessage } from "@/lib/chat/to-view";
import type { PersonaUIMessage } from "@/lib/chat/types";

/** T084/T085: AI SDK tool parts → approval card view model. */
const descriptor = {
  personaId: "p1",
  personaName: "Wren",
  toolName: "lookup_note",
  toolSourceName: "Fake notes",
  kind: "read" as const,
};
const base = {
  type: "dynamic-tool" as const,
  toolName: "fake_notes__lookup_note",
  input: { title: "Harbor schedule" },
};
function message(parts: unknown[]): PersonaUIMessage {
  return {
    id: "a1",
    role: "assistant",
    parts: parts as PersonaUIMessage["parts"],
  };
}
const ctx = { conversationId: "c1", personaId: "p1" };

describe("tool call view", () => {
  test("a requested approval is a pending card naming persona, tool and source", () => {
    const [call] = toolCallsFromMessages(
      [
        message([
          {
            ...base,
            toolCallId: "t1",
            state: "approval-requested",
            approval: { id: "ap1", descriptor },
          },
        ]),
      ],
      ctx,
    );
    expect(call).toEqual({
      id: "c1:t1",
      approvalId: "ap1",
      personaId: "p1",
      personaName: "Wren",
      toolName: "lookup_note",
      sourceName: "Fake notes",
      kind: "read",
      args: { title: "Harbor schedule" },
      status: "pending",
    });
  });

  test("maps decided, completed, failed and denied states with the decision time", () => {
    const decided = { ...descriptor, decidedAt: "2026-11-03T10:15:00.000Z" };
    const calls = toolCallsFromMessages(
      [
        message([
          {
            ...base,
            toolCallId: "ok",
            state: "output-available",
            output: { content: "07:40" },
            approval: { id: "a", approved: true, descriptor: decided },
          },
          {
            ...base,
            toolCallId: "err",
            state: "output-error",
            errorText: "Notes service is down.",
            approval: { id: "b", approved: true, descriptor: decided },
          },
          {
            ...base,
            toolCallId: "no",
            state: "output-denied",
            approval: { id: "c", approved: false, descriptor: decided },
          },
          {
            ...base,
            toolCallId: "wait",
            state: "approval-responded",
            approval: { id: "d", approved: true, descriptor: decided },
          },
        ]),
      ],
      { ...ctx, streaming: true },
    );
    expect(calls.map((c) => [c.status, c.decidedAt])).toEqual([
      ["completed", decided.decidedAt],
      ["failed", decided.decidedAt],
      ["declined", decided.decidedAt],
      ["running", decided.decidedAt],
    ]);
    expect(calls[0].result).toEqual({ content: "07:40" });
    expect(calls[1].error).toBe("Notes service is down.");
  });

  test("only read descriptors are shown as read; anything else as write", () => {
    const [call] = toolCallsFromMessages(
      [
        message([
          {
            ...base,
            toolCallId: "t1",
            state: "approval-requested",
            approval: { id: "ap1" },
          },
        ]),
      ],
      ctx,
    );
    expect(call).toMatchObject({
      kind: "write",
      toolName: "lookup_note",
      sourceName: "fake_notes",
    });
  });

  test("collects the answers the server hasn't seen yet", () => {
    const m = message([
      {
        ...base,
        toolCallId: "t1",
        state: "approval-responded",
        approval: { id: "ap1", approved: true },
      },
      {
        ...base,
        toolCallId: "t2",
        state: "approval-responded",
        approval: { id: "ap2", approved: false, reason: "not now" },
      },
      {
        ...base,
        toolCallId: "t3",
        state: "output-available",
        output: {},
        approval: { id: "ap3", approved: true },
      },
    ]);
    expect(pendingApprovalResponses(m)).toEqual([
      { approvalId: "ap1", approved: true },
      { approvalId: "ap2", approved: false, reason: "not now" },
    ]);
    expect(pendingApprovalResponses({ ...m, role: "user" })).toEqual([]);
  });

  test("the transcript view places a card where the tool part is", () => {
    const view = toViewMessage(
      message([
        { type: "text", text: "Let me check." },
        {
          ...base,
          toolCallId: "t1",
          state: "approval-requested",
          approval: { id: "ap1", descriptor },
        },
        {
          type: "data-tool-source-error",
          data: { sourceName: "Other", message: "Couldn't reach the server" },
        },
      ]),
      undefined,
      "c1",
    );
    expect(view.parts.map((p) => p.type)).toEqual([
      "text",
      "tool-call",
      "data-tool-source-error",
    ]);
    expect(view.parts[1]).toEqual({ type: "tool-call", toolCallId: "c1:t1" });
  });
});
