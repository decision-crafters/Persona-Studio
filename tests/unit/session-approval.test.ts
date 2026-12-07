import { describe, expect, test } from "vitest";
import { SESSION_GRANT_REASON } from "@/lib/chat/tool-view";
import { sessionApprovalFor, type PolicyTool } from "@/lib/server/mcp/policy";

/** 027 T020 (contract "The decision"): approved only with the gate on and a reservation. */
const read: PolicyTool = {
  kind: "read",
  permission: "approval",
  drifted: false,
  sourceEnabled: true,
};
const ok = async () => "reserved";
const approved = { type: "approved", reason: SESSION_GRANT_REASON };

describe("sessionApprovalFor", () => {
  test("a reserved or replayed call under the grant runs without a card", async () => {
    expect(
      await sessionApprovalFor(read, { input: { q: "a" } }, true, ok),
    ).toEqual(approved);
    expect(
      await sessionApprovalFor(
        read,
        { input: {} },
        true,
        async () => "replayed",
      ),
    ).toEqual(approved);
  });

  test("anything else is a card, and the server is never asked to reserve", async () => {
    let asked = 0;
    const reserve = async () => {
      asked++;
      return "reserved";
    };
    const card = { type: "user-approval" };
    expect(
      await sessionApprovalFor(read, { input: {} }, false, reserve),
    ).toEqual(card);
    for (const t of [
      { ...read, kind: "write" as const },
      { ...read, kind: "unknown" as const },
      { ...read, permission: "auto" as const },
      { ...read, drifted: true },
    ])
      expect(
        await sessionApprovalFor(t, { input: {} }, true, reserve),
      ).not.toEqual(approved);
    expect(
      await sessionApprovalFor(
        read,
        { input: { q: "x".repeat(201) } },
        true,
        reserve,
      ),
    ).toEqual(card);
    expect(asked).toBe(0);
  });

  test("a refused reservation, or one that throws, is a card", async () => {
    for (const r of [
      "no_grant",
      "stopped",
      "session_closed",
      "tool_changed",
      "allowance_used",
      "copied_passage",
    ])
      expect(
        await sessionApprovalFor(read, { input: {} }, true, async () => r),
      ).toEqual({ type: "user-approval" });
    expect(
      await sessionApprovalFor(read, { input: {} }, true, async () => {
        throw new Error("db down");
      }),
    ).toEqual({ type: "user-approval" });
  });
});
