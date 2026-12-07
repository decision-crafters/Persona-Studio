/**
 * Durable step wrappers for the room-run workflow (003 contracts/run-workflow.md). Each
 * imports its implementation inside the `"use step"` body, so the workflow sandbox never
 * bundles the database or Node-only modules (007 spike). Arguments are ids only (R2).
 */
import type { RunEndReason } from "./plan";

export async function beginRoomRunDurable(runId: string) {
  "use step";
  return (await import("./steps")).beginRoomRun(runId);
}
export async function loadRunStateDurable(runId: string) {
  "use step";
  return (await import("./steps")).loadRunState(runId);
}
export async function beginRunRoundDurable(runId: string, position: number) {
  "use step";
  return (await import("./steps")).beginRunRound(runId, position);
}
export async function memberTurnDurable(
  runId: string,
  roundId: string,
  slot: number,
  approvals?: { approvalId: string; approved: boolean; grant?: boolean }[],
) {
  "use step";
  return (await import("./steps")).memberTurn(runId, roundId, slot, approvals);
}
// A turn runs once: a retry after a crash must not start the turn again (it finds the
// stored reply, or counts a claimed slot as failed). One retry is needed for that: a step
// interrupted by a restart counts its lost attempt, so with no retries left the recovered
// step would fail the whole run instead of reaching memberTurn (#202).
memberTurnDurable.maxRetries = 1;

export async function finishRunRoundDurable(
  runId: string,
  roundId: string,
  position: number,
) {
  "use step";
  return (await import("./steps")).finishRunRound(runId, roundId, position);
}
export async function endRunDurable(runId: string, reason: RunEndReason) {
  "use step";
  return (await import("./steps")).endRun(runId, reason);
}
export async function draftRunOutcomeDurable(runId: string) {
  "use step";
  return (await import("./steps")).draftRunOutcome(runId);
}

// 003 US2: the approval pause (research R4).
export async function markAwaitingDurable(
  runId: string,
  roundId: string,
  slot: number,
  attempt: number,
) {
  "use step";
  return (await import("./approvals")).markAwaiting(
    runId,
    roundId,
    slot,
    attempt,
  );
}
export async function clearAwaitingDurable(runId: string) {
  "use step";
  return (await import("./approvals")).clearAwaiting(runId);
}
export async function expireRunApprovalDurable(
  runId: string,
  roundId: string,
  slot: number,
) {
  "use step";
  return (await import("./approvals")).expireRunApproval(runId, roundId, slot);
}

// 003 US3: the typing pause (research R5).
export async function waitWhileTypingDurable(runId: string) {
  "use step";
  return (await import("./steps")).waitWhileTyping(runId);
}
