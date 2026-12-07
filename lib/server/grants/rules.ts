import {
  GRANT_IDLE_MS,
  GRANT_STEPS,
  isExposed,
  type PolicyTool,
} from "@/lib/server/mcp/policy";

/**
 * 027: the pure rules behind session read grants (data-model.md). No database, no clock of
 * their own: callers pass the stored rows and `now`, so each rule is tested on its own and a
 * removal check can switch one off.
 */

/** A session as the rules see it: a room run's, or a chat's or room's own. */
export type SessionState =
  | { kind: "run"; endedAt: Date | null; runEnded: boolean }
  | {
      kind: "own";
      endedAt: Date | null;
      lastActivityAt: Date;
      /** A room round is running (a long round waiting on cards is still activity). */
      roundRunning: boolean;
    };

export type SessionCheck =
  { open: true } | { open: false; reason: "ended" | "idle" | "run_ended" };

/**
 * Whether a session is open (data-model.md "Open"). A run's session has no idle rule: it
 * closes exactly when its run ends. An own session closes after `GRANT_IDLE_MS` with no
 * activity, unless a room round is running.
 */
export function sessionOpen(s: SessionState, now: Date): SessionCheck {
  if (s.endedAt) return { open: false, reason: "ended" };
  if (s.kind === "run")
    return s.runEnded ? { open: false, reason: "run_ended" } : { open: true };
  if (s.roundRunning) return { open: true };
  return now.getTime() - s.lastActivityAt.getTime() < GRANT_IDLE_MS
    ? { open: true }
    : { open: false, reason: "idle" };
}

/** The cumulative allowance after the owner's `grantsMade`-th grant: 25, 75, 100. */
export function allowanceAfter(grantsMade: number): number {
  if (!Number.isInteger(grantsMade) || grantsMade < 1 || grantsMade > 3)
    throw new RangeError(`grantsMade must be 1, 2 or 3, not ${grantsMade}`);
  return GRANT_STEPS[grantsMade - 1];
}

/** A stored grant, as the rules see it. */
export type GrantRow = {
  grantsMade: number;
  allowance: number;
  callsUsed: number;
  fingerprint: string;
  serverUrl: string;
  stopped: boolean;
};

/**
 * What the card's grant would give, counting the card's own call:
 * - `first`: no grant yet, 25 calls;
 * - `escalate`: the allowance is used and fewer than three grants were made: 50, then 25;
 * - `regrant`: the tool or its server changed while calls remain: what remains, at any step,
 *   without raising the allowance (data-model.md "Stopped or changed").
 */
export type GrantOffer = {
  kind: "first" | "escalate" | "regrant";
  allowance: number;
};

/**
 * The grant a read tool's card may offer (027 FR-001, FR-002, FR-008; research R7). Display
 * only: the server re-checks everything when the owner decides. Nothing for a tool that isn't
 * an exposed read tool set to "Needs approval", with the gate off, on an early card (too long, or a copied passage),
 * for a stopped grant, or once 100 calls are used.
 */
export function grantOffer(input: {
  reviewed: boolean;
  tool: PolicyTool | undefined;
  /** The tool as it is defined now; no fingerprint means drift can't be checked. */
  current: { fingerprint: string | null; serverUrl: string };
  grant: GrantRow | null;
  early: boolean;
}): GrantOffer | null {
  const { tool, current, grant } = input;
  if (!input.reviewed || input.early) return null;
  // FR-002: only a read tool set to "Needs approval"; an automatic one never has a card.
  if (
    !tool ||
    tool.kind !== "read" ||
    tool.permission !== "approval" ||
    !isExposed(tool)
  )
    return null;
  if (!current.fingerprint) return null;
  if (!grant) return { kind: "first", allowance: allowanceAfter(1) };
  if (grant.stopped) return null;
  const changed =
    grant.fingerprint !== current.fingerprint ||
    grant.serverUrl !== current.serverUrl;
  if (changed && grant.callsUsed < grant.allowance)
    return { kind: "regrant", allowance: grant.allowance - grant.callsUsed };
  if (grant.callsUsed >= grant.allowance && grant.grantsMade < 3)
    return {
      kind: "escalate",
      allowance: allowanceAfter(grant.grantsMade + 1) - grant.allowance,
    };
  return null;
}

/**
 * Where the copied-passage check starts reading a session's text (data-model.md "Passage
 * window"): a run's start for a run's session; for an own session, the previous own session's
 * last activity, or the conversation's start. It over-covers rather than under-covers, so a
 * tool result read before the first grant is in the window (FR-011).
 */
export function passageWindowStart(input: {
  run: { startedAt: Date } | null;
  previousOwnSession: { lastActivityAt: Date } | null;
  conversationStartedAt: Date;
}): Date {
  if (input.run) return input.run.startedAt;
  return (
    input.previousOwnSession?.lastActivityAt ?? input.conversationStartedAt
  );
}
