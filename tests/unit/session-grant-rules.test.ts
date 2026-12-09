import { describe, expect, test } from "vitest";
import {
  GRANT_IDLE_MS,
  SESSION_READ_GRANT_REVIEWED,
  type PolicyTool,
} from "@/lib/server/mcp/policy";
import {
  allowanceAfter,
  grantOffer,
  passageWindowStart,
  sessionOpen,
  type GrantRow,
} from "@/lib/server/grants/rules";

/** 027 T004: the pure rules for sessions, the allowance and the grant offer. */
const NOW = new Date("2026-12-06T12:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);

const read = (over: Partial<PolicyTool> = {}): PolicyTool => ({
  kind: "read",
  permission: "approval",
  drifted: false,
  sourceEnabled: true,
  ...over,
});
const current = { fingerprint: "fp1", serverUrl: "https://mcp.example/notes" };
const grant = (over: Partial<GrantRow> = {}): GrantRow => ({
  grantsMade: 1,
  allowance: 25,
  callsUsed: 25,
  fingerprint: "fp1",
  serverUrl: "https://mcp.example/notes",
  stopped: false,
  ...over,
});
const offer = (over: Partial<Parameters<typeof grantOffer>[0]> = {}) =>
  grantOffer({
    reviewed: true,
    tool: read(),
    current,
    grant: null,
    early: false,
    ...over,
  });

describe("sessionOpen", () => {
  test("an own session is open within 30 minutes of its last activity", () => {
    const s = (lastActivityAt: Date) => ({
      kind: "own" as const,
      endedAt: null,
      lastActivityAt,
      roundRunning: false,
    });
    expect(sessionOpen(s(ago(GRANT_IDLE_MS - 1)), NOW)).toEqual({ open: true });
    expect(sessionOpen(s(ago(GRANT_IDLE_MS)), NOW)).toEqual({
      open: false,
      reason: "idle",
    });
  });

  test("a running room round keeps an own session open however long ago its activity", () => {
    expect(
      sessionOpen(
        {
          kind: "own",
          endedAt: null,
          lastActivityAt: ago(3 * GRANT_IDLE_MS),
          roundRunning: true,
        },
        NOW,
      ),
    ).toEqual({ open: true });
  });

  test("an ended session stays ended", () => {
    expect(
      sessionOpen(
        {
          kind: "own",
          endedAt: ago(1000),
          lastActivityAt: NOW,
          roundRunning: true,
        },
        NOW,
      ),
    ).toEqual({ open: false, reason: "ended" });
    expect(
      sessionOpen({ kind: "run", endedAt: ago(1000), runEnded: false }, NOW),
    ).toEqual({ open: false, reason: "ended" });
  });

  test("a run's session has no idle rule and closes when its run ends", () => {
    expect(
      sessionOpen({ kind: "run", endedAt: null, runEnded: false }, NOW),
    ).toEqual({ open: true });
    expect(
      sessionOpen({ kind: "run", endedAt: null, runEnded: true }, NOW),
    ).toEqual({ open: false, reason: "run_ended" });
  });
});

describe("allowanceAfter", () => {
  test("25, then 75, then 100", () => {
    expect([1, 2, 3].map(allowanceAfter)).toEqual([25, 75, 100]);
  });
  test("refuses anything else", () => {
    for (const n of [0, 4, 1.5, -1])
      expect(() => allowanceAfter(n)).toThrow(RangeError);
  });
});

describe("grantOffer", () => {
  test("a first grant covers 25 calls", () => {
    expect(offer()).toEqual({ kind: "first", allowance: 25 });
  });

  test("escalates to 50, then to the remaining 25, then offers nothing", () => {
    expect(offer({ grant: grant() })).toEqual({
      kind: "escalate",
      allowance: 50,
    });
    expect(
      offer({ grant: grant({ grantsMade: 2, allowance: 75, callsUsed: 75 }) }),
    ).toEqual({ kind: "escalate", allowance: 25 });
    expect(
      offer({
        grant: grant({ grantsMade: 3, allowance: 100, callsUsed: 100 }),
      }),
    ).toBeNull();
  });

  test("offers nothing while calls remain and nothing changed", () => {
    expect(offer({ grant: grant({ callsUsed: 10 }) })).toBeNull();
  });

  test("a changed tool or server with calls left offers a re-grant of what remains, at any step", () => {
    expect(
      offer({ grant: grant({ callsUsed: 10, fingerprint: "fp0" }) }),
    ).toEqual({ kind: "regrant", allowance: 15 });
    expect(
      offer({
        grant: grant({
          grantsMade: 3,
          allowance: 100,
          callsUsed: 90,
          serverUrl: "https://old.example/mcp",
        }),
      }),
    ).toEqual({ kind: "regrant", allowance: 10 });
  });

  test("never for a write, unknown, disabled, Off, automatic or drifted tool, or a tool with no fingerprint (FR-002)", () => {
    for (const tool of [
      read({ permission: "auto" }),
      read({ kind: "write" }),
      read({ kind: "unknown" }),
      read({ sourceEnabled: false }),
      read({ permission: "off" }),
      read({ drifted: true }),
      undefined,
    ])
      expect(offer({ tool })).toBeNull();
    expect(offer({ current: { ...current, fingerprint: null } })).toBeNull();
  });

  test("never with the gate off, on an early card, or for a stopped grant", () => {
    expect(offer({ reviewed: false })).toBeNull();
    expect(offer({ early: true })).toBeNull();
    expect(offer({ grant: grant({ stopped: true }) })).toBeNull();
  });

  test("the gate is open in code since PR4, tied to its passed review record", () => {
    // unit/mcp-policy.test.ts ties the literal to reviews/grant.md and to SG-A1's signature.
    expect(SESSION_READ_GRANT_REVIEWED).toBe(true);
  });
});

describe("passageWindowStart", () => {
  const conversationStartedAt = ago(10 * GRANT_IDLE_MS);
  test("a run's session reads from the run's start", () => {
    expect(
      passageWindowStart({
        run: { startedAt: ago(1000) },
        previousOwnSession: { lastActivityAt: ago(5) },
        conversationStartedAt,
      }),
    ).toEqual(ago(1000));
  });
  test("an own session reads from the previous own session's last activity, else the conversation's start", () => {
    expect(
      passageWindowStart({
        run: null,
        previousOwnSession: { lastActivityAt: ago(2 * GRANT_IDLE_MS) },
        conversationStartedAt,
      }),
    ).toEqual(ago(2 * GRANT_IDLE_MS));
    expect(
      passageWindowStart({
        run: null,
        previousOwnSession: null,
        conversationStartedAt,
      }),
    ).toEqual(conversationStartedAt);
  });
});
