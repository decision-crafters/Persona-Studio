import { createHook, sleep } from "workflow";
import { nextStep } from "./plan";
import {
  beginRoomRunDurable,
  beginRunRoundDurable,
  clearAwaitingDurable,
  draftRunOutcomeDurable,
  endRunDurable,
  expireRunApprovalDurable,
  finishRunRoundDurable,
  loadRunStateDurable,
  markAwaitingDurable,
  memberTurnDurable,
  waitWhileTypingDurable,
} from "./workflow-steps";

/** What the owner's decision sends to a paused run (only after the server checked it). */
export type ApprovalPayload = {
  approvals: { approvalId: string; approved: boolean; grant?: boolean }[];
};

/**
 * One member's turn, with its approval pauses (003 US2, research R4). While a card waits,
 * nothing else in the run runs: turns are taken one at a time, and this awaits the owner's
 * decision or the deadline. Returns false when the run ended while it waited.
 */
async function takeTurn(runId: string, roundId: string, slot: number) {
  // US3: no new turn starts while the owner is typing in the room (R5).
  for (;;) {
    const typing = await waitWhileTypingDurable(runId);
    if (!typing.until) break;
    await sleep(new Date(typing.until));
  }
  let result = await memberTurnDurable(runId, roundId, slot);
  for (let attempt = 1; result.status === "awaiting_approval"; attempt++) {
    const pause = await markAwaitingDurable(runId, roundId, slot, attempt);
    if ("ended" in pause) return false;
    using hook = createHook<ApprovalPayload>({ token: pause.token });
    const decided = hook.then((p) => p);
    const first = await Promise.race([
      decided,
      sleep(new Date(pause.deadline)).then(() => "deadline" as const),
    ]);
    let payload: ApprovalPayload;
    if (first === "deadline") {
      const expired = await expireRunApprovalDurable(runId, roundId, slot);
      if (expired.expired) return false;
      // The owner's decision won the race on the server; it's on its way.
      payload = await decided;
    } else payload = first;
    await clearAwaitingDurable(runId);
    result = await memberTurnDurable(runId, roundId, slot, payload.approvals);
  }
  return true;
}

/**
 * A room run (003 US1, contracts/run-workflow.md): round after round toward the owner's
 * goal, without the owner, until a limit, too few members, a failed round or the owner's
 * stop ends it; then the outcome draft. Orchestration only: every database and model call
 * is in a step, and the arguments are ids (RN6). A tool card pauses the whole run (US2). Only `nextStep` and the owner's stop end
 * a run here; no reply text is read for control (RN2).
 */
export async function roomRunWorkflow(runId: string) {
  "use workflow";
  const begun = await beginRoomRunDurable(runId);
  if ("skip" in begun) return { skipped: true };
  for (let position = 1; ; position++) {
    const loaded = await loadRunStateDurable(runId);
    if (loaded.ended) return { status: "ended" as const };
    const step = nextStep(loaded.state);
    if (!step.continue) {
      await endRunDurable(runId, step.reason);
      await draftRunOutcomeDurable(runId);
      return { status: step.reason };
    }
    const round = await beginRunRoundDurable(runId, position);
    // One turn at a time, in the round's order (the facilitator opens and closes), so an
    // approval pause holds the whole run (Q2, RN1). An independent round's members still
    // don't see each other's replies: that's the room view, not the timing.
    let alive = true;
    for (let k = 0; alive && k < round.slots.length; k++)
      alive = await takeTurn(runId, round.roundId, k);
    if (!alive) return { status: "ended" as const };
    await finishRunRoundDurable(runId, round.roundId, position);
  }
}
