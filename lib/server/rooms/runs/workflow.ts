import { nextStep } from "./plan";
import {
  beginRoomRunDurable,
  beginRunRoundDurable,
  draftRunOutcomeDurable,
  endRunDurable,
  finishRunRoundDurable,
  loadRunStateDurable,
  memberTurnDurable,
} from "./workflow-steps";

/**
 * A room run (003 US1, contracts/run-workflow.md): round after round toward the owner's
 * goal, without the owner, until a limit, too few members, a failed round or the owner's
 * stop ends it; then the outcome draft. Orchestration only: every database and model call
 * is in a step, and the arguments are ids (RN6). Only `nextStep` and the owner's stop end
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
    const turn = (k: number) => memberTurnDurable(runId, round.roundId, k);
    if (round.style === "independent") {
      // The facilitator opens; the replies run side by side; the facilitator closes.
      const open = round.slots.findIndex((s) => s.turn === "open");
      const close = round.slots.findIndex((s) => s.turn === "close");
      if (open >= 0) await turn(open);
      await Promise.all(
        round.slots
          .map((_, k) => k)
          .filter((k) => k !== open && k !== close)
          .map(turn),
      );
      if (close >= 0) await turn(close);
    } else {
      for (let k = 0; k < round.slots.length; k++) await turn(k);
    }
    await finishRunRoundDurable(runId, round.roundId, position);
  }
}
