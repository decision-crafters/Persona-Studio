import { describe, expect, it } from "vitest";
import { toolCallFromPart } from "@/lib/chat/tool-view";

/**
 * 012 PR9b (T057; contracts/runs-inbox.md): a tool card says who decided the call. A
 * schedule's pre-approval and an expired deadline read differently from the owner's own
 * approve or decline, and neither offers buttons.
 */
const ctx = { conversationId: "c1", personaId: "p1" };
const base = {
  type: "dynamic-tool" as const,
  toolName: "notes__lookup_note",
  toolCallId: "t1",
  input: { title: "Harbor schedule" },
};

describe("who decided a tool call", () => {
  it("a schedule's pre-approval is labelled with the schedule", () => {
    const call = toolCallFromPart(
      {
        ...base,
        state: "output-available",
        output: { content: "Ferry at 07:40." },
        approval: {
          id: "a1",
          approved: true,
          reason: "Pre-approved by schedule Morning lookups",
          isAutomatic: true,
        },
      } as never,
      ctx,
    );
    expect(call).toMatchObject({
      status: "completed",
      decidedBy: "schedule",
      decisionNote: "Pre-approved by schedule Morning lookups",
    });
  });

  const roomPart = {
    ...base,
    state: "output-available",
    output: { content: "Ferry at 07:40." },
    approval: {
      id: "a1",
      approved: true,
      reason: "Pre-approved for this room",
      isAutomatic: true,
    },
  } as never;

  it("a call the server recorded as the room's is labelled as the room's, not a schedule's (022)", () => {
    const call = toolCallFromPart(roomPart, {
      ...ctx,
      roomDecided: new Set([(roomPart as { toolCallId: string }).toolCallId]),
    });
    expect(call).toMatchObject({
      status: "completed",
      decidedBy: "room",
      decisionNote: "Pre-approved for this room",
    });
  });

  it("the room's reason text alone earns no mark, room's or schedule's (#104 review)", () => {
    const call = toolCallFromPart(roomPart, ctx);
    expect(call.status).toBe("completed");
    expect(call).toMatchObject({
      decidedBy: "automatic",
      decisionNote: "Ran without a card",
    });
    const other = toolCallFromPart(roomPart, {
      ...ctx,
      roomDecided: new Set(["another-call"]),
    });
    expect(other.decidedBy).toBe("automatic");
  });

  const sessionPart = {
    ...base,
    state: "output-available",
    output: { content: "Ferry at 07:40." },
    approval: {
      id: "a1",
      approved: true,
      reason: "Allowed for this session",
      isAutomatic: true,
    },
  } as never;

  it("a call the server recorded as run under a session grant is labelled so (027)", () => {
    const call = toolCallFromPart(sessionPart, {
      ...ctx,
      sessionDecided: new Set([
        (sessionPart as { toolCallId: string }).toolCallId,
      ]),
    });
    expect(call).toMatchObject({
      status: "completed",
      decidedBy: "session",
      decisionNote: "Allowed for this session",
    });
  });

  it("a granted call whose server descriptor carries the mark is labelled so (027 R8)", () => {
    const part = {
      ...(sessionPart as object),
      approval: {
        ...(sessionPart as { approval: object }).approval,
        descriptor: {
          kind: "read",
          toolName: "lookup_note",
          decidedBy: "session",
        },
      },
    } as never;
    expect(toolCallFromPart(part, ctx)).toMatchObject({
      status: "completed",
      kind: "read",
      decidedBy: "session",
      decisionNote: "Allowed for this session",
    });
  });

  it("the session's reason text alone earns no mark (027, as 022's #104 review)", () => {
    for (const sessionDecided of [undefined, new Set(["another-call"])])
      expect(
        toolCallFromPart(sessionPart, { ...ctx, sessionDecided }),
      ).toMatchObject({
        decidedBy: "automatic",
        decisionNote: "Ran without a card",
      });
  });

  it("an approval that expired at its deadline reads as expired, not declined by you", () => {
    const call = toolCallFromPart(
      {
        ...base,
        state: "approval-responded",
        approval: {
          id: "a1",
          approved: false,
          reason: "Expired, not run",
          descriptor: {
            decidedBy: "deadline",
            decidedAt: "2026-11-13T08:00:00Z",
          },
        },
      } as never,
      ctx,
    );
    expect(call).toMatchObject({ status: "declined", decidedBy: "deadline" });
  });

  it("the owner's own decision is marked as the owner's", () => {
    const call = toolCallFromPart(
      {
        ...base,
        state: "output-available",
        output: {},
        approval: { id: "a1", approved: true },
      } as never,
      ctx,
    );
    expect(call.decidedBy).toBe("owner");
  });
});
