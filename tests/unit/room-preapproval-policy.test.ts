import { describe, expect, test, vi } from "vitest";
import {
  approvalFor,
  ROOM_TIME_GUARD_MS,
  roomApprovalFor,
  type PolicyTool,
  type RoomContext,
} from "@/lib/server/mcp/policy";
import { ROOM_PREAPPROVAL_REASON } from "@/lib/chat/tool-view";

/**
 * 022 T015, T022 (contract "The decision"; FR-005, FR-007; research R2, R6, R7): a call in a
 * room gets no card only when the gate is on, the turn is covered, the tool is an exposed
 * read tool, its arguments are short, the request is under 180 s, and the server reserved
 * the call. Anything else is exactly `approvalFor`: a card, or denied.
 */
const read: PolicyTool = {
  kind: "read",
  permission: "approval",
  drifted: false,
  sourceEnabled: true,
};
const startedAt = 1_000_000;
const ctx: RoomContext = {
  roomId: "room",
  roundId: "round",
  messageId: "msg",
  covered: true,
  startedAt,
};
const call = { input: { title: "Lamp" }, now: startedAt + 1000 };
const yes = async () => true as const;
const card = { type: "user-approval" };

describe("roomApprovalFor", () => {
  test("all good: reserved and approved, with the room's reason", async () => {
    const reserve = vi.fn(yes);
    expect(await roomApprovalFor(read, ctx, call, true, reserve)).toEqual({
      type: "approved",
      reason: ROOM_PREAPPROVAL_REASON,
    });
    expect(reserve).toHaveBeenCalledOnce();
  });

  test("gate off, no context or a turn not covered: exactly approvalFor, nothing reserved", async () => {
    for (const [c, reviewed] of [
      [ctx, false],
      [undefined, true],
      [{ ...ctx, covered: false }, true],
    ] as const) {
      const reserve = vi.fn(yes);
      expect(await roomApprovalFor(read, c, call, reviewed, reserve)).toEqual(
        approvalFor(read),
      );
      expect(reserve).not.toHaveBeenCalled();
    }
  });

  test("not read, not exposed, or no tool: exactly approvalFor, nothing reserved", async () => {
    const tools: (PolicyTool | undefined)[] = [
      { ...read, kind: "write" },
      { ...read, kind: "unknown" },
      { ...read, drifted: true },
      { ...read, sourceEnabled: false },
      { ...read, permission: "off" },
      undefined,
    ];
    for (const t of tools) {
      const reserve = vi.fn(yes);
      expect(await roomApprovalFor(t, ctx, call, true, reserve)).toEqual(
        approvalFor(t),
      );
      expect(reserve).not.toHaveBeenCalled();
    }
  });

  test("no entry, a changed tool or server, the switch off, a cap or the round ended: the server refuses, so a card", async () => {
    // The repo re-reads all of these under the round's lock; the policy only sees its answer.
    expect(
      await roomApprovalFor(read, ctx, call, true, async () => false),
    ).toEqual(card);
  });

  test("a reservation that fails gives a card, never approved", async () => {
    expect(
      await roomApprovalFor(read, ctx, call, true, async () => {
        throw new Error("db down");
      }),
    ).toEqual(card);
  });

  test("arguments over the limit: a card, nothing reserved", async () => {
    const reserve = vi.fn(yes);
    expect(
      await roomApprovalFor(
        read,
        ctx,
        { ...call, input: { q: "x".repeat(300) } },
        true,
        reserve,
      ),
    ).toEqual(card);
    expect(reserve).not.toHaveBeenCalled();
  });
});

describe("the 180-second guard (T022, research R7)", () => {
  test("the guard is 180 s", () => {
    expect(ROOM_TIME_GUARD_MS).toBe(180_000);
  });

  test("a call 180 s into the request runs; at 181 s it gets a card", async () => {
    expect(
      await roomApprovalFor(
        read,
        ctx,
        { ...call, now: startedAt + 180_000 },
        true,
        yes,
      ),
    ).toMatchObject({ type: "approved" });
    const reserve = vi.fn(yes);
    expect(
      await roomApprovalFor(
        read,
        ctx,
        { ...call, now: startedAt + 181_000 },
        true,
        reserve,
      ),
    ).toEqual(card);
    expect(reserve).not.toHaveBeenCalled();
  });

  test("a resumed reply's request starts its own clock", async () => {
    const resumed = { ...ctx, startedAt: startedAt + 200_000 };
    expect(
      await roomApprovalFor(
        read,
        resumed,
        { ...call, now: startedAt + 201_000 },
        true,
        yes,
      ),
    ).toMatchObject({ type: "approved" });
  });
});
