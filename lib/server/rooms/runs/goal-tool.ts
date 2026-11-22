import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { REPORT_GOAL_MET_TOOL } from "../../mcp/policy";

/**
 * `report_goal_met` (003 FR-019, research R6; threat row RN2). Offered only to the
 * facilitator in a run round's closing turn. Calling it records the call on that reply;
 * the run reads the stored call (never reply text) and ends after the round with an
 * outcome draft for the owner. It changes nothing else, so it needs no card.
 */
export function createGoalMetTool() {
  return {
    [REPORT_GOAL_MET_TOOL]: tool({
      description:
        "As the facilitator, report that the room has met the run's goal. The run ends after this round and drafts an outcome for the owner to accept, edit or discard. Only use it when the goal is fully met.",
      inputSchema: z.object({
        reason: z
          .string()
          .min(1)
          .max(500)
          .describe("Why the goal is met, in a sentence."),
      }),
      execute: async ({ reason }) => ({
        status: "recorded" as const,
        reason: reason.trim().slice(0, 500),
      }),
    }),
  };
}

/** True when a stored reply holds a completed `report_goal_met` call. */
export function reportedGoalMet(parts: unknown): boolean {
  return (Array.isArray(parts) ? parts : []).some(
    (p: { type?: string; state?: string }) =>
      p?.type === `tool-${REPORT_GOAL_MET_TOOL}` &&
      p.state === "output-available",
  );
}
