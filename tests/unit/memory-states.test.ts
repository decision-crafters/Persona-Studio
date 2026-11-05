import { describe, expect, it } from "vitest";
import {
  MEMORY_TEXT_MAX,
  decideInputSchema,
  isSimilarMemory,
  transition,
} from "@/lib/memory-states";
import {
  PROPOSE_MEMORY_TOOL,
  approvalFor,
  chatApprovalFor,
  type PolicyTool,
} from "@/lib/server/mcp/policy";

/**
 * T088: the memory state machine (FR-026, FR-027, SC-012; data-model.md `memory_items`).
 *   proposed ──accept(text?)──▶ accepted ──edit──▶ accepted
 *   proposed ──reject──▶ rejected (terminal)
 *   accepted ──delete──▶ deleted
 * Plus the C-12 approval rule: only `propose_memory` skips the tool approval card.
 */
describe("memory transitions", () => {
  it("accepts a proposal as proposed or after editing it", () => {
    expect(transition("proposed", { type: "accept" }, "Likes tea")).toEqual({
      ok: true,
      status: "accepted",
      text: "Likes tea",
    });
    expect(
      transition("proposed", { type: "accept", text: "  Likes green tea " }),
    ).toEqual({ ok: true, status: "accepted", text: "Likes green tea" });
  });

  it("rejects a proposal, and a rejected proposal is never stored text", () => {
    expect(transition("proposed", { type: "reject" })).toEqual({
      ok: true,
      status: "rejected",
    });
  });

  it("edits and deletes accepted memories only", () => {
    expect(transition("accepted", { type: "edit", text: "New" })).toEqual({
      ok: true,
      status: "accepted",
      text: "New",
    });
    expect(transition("accepted", { type: "delete" })).toEqual({
      ok: true,
      status: "deleted",
    });
    for (const s of ["proposed", "rejected", "deleted"] as const) {
      expect(transition(s, { type: "edit", text: "x" })).toMatchObject({
        ok: false,
        code: "conflict",
      });
      expect(transition(s, { type: "delete" })).toMatchObject({
        ok: false,
        code: "conflict",
      });
    }
  });

  it("refuses to decide twice", () => {
    for (const s of ["accepted", "rejected", "deleted"] as const) {
      expect(transition(s, { type: "accept" }, "x")).toMatchObject({
        ok: false,
        code: "conflict",
      });
      expect(transition(s, { type: "reject" })).toMatchObject({
        ok: false,
        code: "conflict",
      });
    }
  });

  it("refuses empty or over-long text", () => {
    expect(
      transition("proposed", { type: "accept", text: "   " }),
    ).toMatchObject({ ok: false, code: "invalid_input" });
    expect(
      transition("accepted", {
        type: "edit",
        text: "x".repeat(MEMORY_TEXT_MAX + 1),
      }),
    ).toMatchObject({ ok: false, code: "invalid_input" });
  });
});

describe("decision input", () => {
  it("takes exactly one memory: there is no bulk accept", () => {
    expect(
      decideInputSchema.safeParse({ memoryId: "m1", decision: "accept" })
        .success,
    ).toBe(true);
    expect(
      decideInputSchema.safeParse({
        memoryIds: ["m1", "m2"],
        decision: "accept",
      }).success,
    ).toBe(false);
    expect(
      decideInputSchema.safeParse({
        memoryId: ["m1", "m2"],
        decision: "accept",
      }).success,
    ).toBe(false);
    expect(
      decideInputSchema.safeParse({
        memoryId: "m1",
        decision: "accept",
        all: true,
      }).success,
    ).toBe(false);
  });

  it("allows edited text only with accept", () => {
    expect(
      decideInputSchema.safeParse({
        memoryId: "m1",
        decision: "accept",
        text: "Edited",
      }).success,
    ).toBe(true);
    expect(
      decideInputSchema.safeParse({
        memoryId: "m1",
        decision: "reject",
        text: "Edited",
      }).success,
    ).toBe(false);
  });
});

describe("similar memories", () => {
  it("flags the same idea with different case or punctuation", () => {
    expect(
      isSimilarMemory(
        "Prefers three contrasting options.",
        "prefers three contrasting options",
      ),
    ).toBe(true);
    expect(
      isSimilarMemory(
        "The user prefers three contrasting options",
        "Prefers three contrasting options when brainstorming",
      ),
    ).toBe(true);
  });
  it("does not flag unrelated memories", () => {
    expect(isSimilarMemory("Prefers tea", "Writes fantasy novels")).toBe(false);
  });
});

describe("tool approval with propose_memory (C-12)", () => {
  const read: PolicyTool = {
    kind: "read",
    permission: "approval",
    drifted: false,
    sourceEnabled: true,
  };
  it("lets propose_memory run without a tool card: the proposal card is the approval", () => {
    expect(chatApprovalFor(PROPOSE_MEMORY_TOOL, undefined)).toBe(
      "not-applicable",
    );
  });
  it("still denies any other tool without a policy", () => {
    for (const name of [
      "propose_memories",
      "Propose_Memory",
      "x__propose_memory",
      "",
    ])
      expect(chatApprovalFor(name, undefined)).toEqual(approvalFor(undefined));
    expect(approvalFor(undefined)).toMatchObject({ type: "denied" });
  });
  it("leaves MCP tools on the normal path", () => {
    expect(chatApprovalFor("notes__lookup_note", read)).toEqual({
      type: "user-approval",
    });
  });
});
