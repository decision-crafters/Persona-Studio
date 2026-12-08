import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToolCallCard } from "@/components/chat/tool-call-card";
import { toolCallFromPart, withGrants } from "@/lib/chat/tool-view";
import type { Persona, ToolCall } from "@/lib/types";

vi.mock("server-only", () => ({}));

/**
 * 027 T022, T027 (FR-002, FR-003): the card's third choice. It shows only when the
 * descriptor offers a grant, never preselected, and names the number of calls. The page adds
 * `grant: true` only to answers the owner approved for the session.
 */
const ctx = { conversationId: "c1", personaId: "p1" };
const part = (grantOffer: unknown, state = "approval-requested") =>
  ({
    type: "dynamic-tool",
    toolName: "notes__lookup_note",
    toolCallId: "t1",
    input: { title: "x" },
    state,
    approval: {
      id: "a1",
      descriptor: { kind: "read", toolName: "lookup_note", grantOffer },
      ...(state === "approval-requested" ? {} : { approved: true }),
    },
  }) as never;

describe("a card's grant offer", () => {
  it("comes from the descriptor, on a waiting card only", () => {
    expect(toolCallFromPart(part({ allowance: 25 }), ctx).grantOffer).toBe(25);
    expect(toolCallFromPart(part({ allowance: 50 }), ctx).grantOffer).toBe(50);
    expect(
      toolCallFromPart(part({ allowance: 25 }, "approval-responded"), ctx)
        .grantOffer,
    ).toBeUndefined();
  });

  it("no offer, or a malformed one, offers nothing", () => {
    for (const offer of [
      null,
      undefined,
      {},
      { allowance: 0 },
      { allowance: 101 },
      { allowance: 2.5 },
      { allowance: "25" },
    ])
      expect(toolCallFromPart(part(offer), ctx).grantOffer).toBeUndefined();
  });
});

describe("the card's third choice", () => {
  const persona = {
    id: "p1",
    name: "Wren",
    accent: "#7a8f5c",
    avatar: { kind: "preset", index: 0 },
  } as Persona;
  const call = (grantOffer?: number): ToolCall => ({
    id: "t1",
    approvalId: "a1",
    personaId: "p1",
    toolName: "lookup_note",
    sourceName: "Fake notes",
    kind: "read",
    args: { title: "x" },
    status: "pending",
    ...(grantOffer ? { grantOffer } : {}),
  });
  const html = (c: ToolCall) =>
    renderToStaticMarkup(
      createElement(ToolCallCard, { call: c, persona, onDecide: () => {} }),
    );

  it("shows with an offer, after Approve, naming the calls", () => {
    const out = html(call(25));
    expect(out).toContain(
      "Approve, and allow for the rest of this session (up to 25 calls)",
    );
    expect(out.indexOf(">Approve<")).toBeLessThan(
      out.indexOf("Approve, and allow"),
    );
    // Nothing is preselected or the default.
    expect(out).not.toMatch(/autofocus|aria-pressed="true"|checked/i);
  });

  it("a granted call reads as allowed for the session, not approved by you", () => {
    const out = html({
      ...call(),
      status: "completed",
      decidedBy: "session",
      decisionNote: "Allowed for this session",
    });
    expect(out).toContain("Allowed for this session · completed");
    expect(out).not.toContain("Approved by you");
  });

  it("isn't there without an offer", () => {
    expect(html(call())).not.toContain("allow for the rest of this session");
  });
});

describe("withGrants", () => {
  it("adds grant: true only to approvals the owner granted", () => {
    const granted = new Set(["a1", "a3"]);
    expect(
      withGrants(
        [
          { approvalId: "a1", approved: true },
          { approvalId: "a2", approved: true },
          { approvalId: "a3", approved: false },
        ],
        granted,
      ),
    ).toEqual([
      { approvalId: "a1", approved: true, grant: true },
      { approvalId: "a2", approved: true },
      { approvalId: "a3", approved: false },
    ]);
  });
});
