import { describe, expect, it } from "vitest";
import { EARLY_NOTES, toolCallFromPart } from "@/lib/chat/tool-view";

/**
 * 027 T034 (FR-010, FR-011): a waiting card that a session grant sent back says why. The note
 * comes from the descriptor's `earlyReason`, only on a card still waiting.
 */
const ctx = { conversationId: "c1", personaId: "p1" };
const part = (earlyReason?: string, state = "approval-requested") =>
  ({
    type: "dynamic-tool",
    toolName: "notes__lookup_note",
    toolCallId: "t1",
    input: { title: "x" },
    state,
    approval: {
      id: "a1",
      descriptor: {
        kind: "read",
        toolName: "lookup_note",
        grantOffer: null,
        ...(earlyReason ? { earlyReason } : {}),
      },
      ...(state === "approval-requested" ? {} : { approved: true }),
    },
  }) as never;

describe("a card's early reason", () => {
  it("a copied passage says so", () => {
    expect(toolCallFromPart(part("copied_passage"), ctx).earlyNote).toBe(
      "This request repeats words from another reply or a tool result.",
    );
  });

  it("each reason has its own note", () => {
    for (const r of ["too_long", "allowance_used"] as const)
      expect(toolCallFromPart(part(r), ctx).earlyNote).toBe(EARLY_NOTES[r]);
  });

  it("no reason, an unknown one, or a decided card: no note", () => {
    expect(toolCallFromPart(part(), ctx).earlyNote).toBeUndefined();
    expect(toolCallFromPart(part("planted"), ctx).earlyNote).toBeUndefined();
    expect(
      toolCallFromPart(part("copied_passage", "approval-responded"), ctx)
        .earlyNote,
    ).toBeUndefined();
  });
});
