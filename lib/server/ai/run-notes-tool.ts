import "server-only";
import { tool } from "ai";
import { z } from "zod";
import type { Db } from "../db/client";
import { RECORD_RUN_NOTES_TOOL } from "../mcp/policy";
import { markGoalMet, setRunNotes } from "../repos/schedules";
import { ToolCallError } from "../chat/tools";

/**
 * The internal `record_run_notes` tool (012 FR-037, FR-038; T070). Offered only in a
 * scheduled run's conversation. It writes that run's summary and its note for next time,
 * nothing else, so it needs no approval card (the `propose_memory` pattern, C-12). The
 * next run reads the notes fenced as untrusted notes (threat-model SR12). Longer text is
 * cut to 1,000 characters rather than failing the call.
 */
export const RUN_NOTE_MAX = 1000;

const clip = (s: string) => s.trim().slice(0, RUN_NOTE_MAX);

export function createRunNotesTool(db: Db, ownerId: string, runId: string) {
  const recordRunNotes = tool({
    description:
      "Record a short summary of this scheduled run and, if useful, a note for the next run. Only you will read the note next time.",
    inputSchema: z.object({
      summary: z
        .string()
        .min(1)
        .max(4000)
        .describe("What this run did, briefly."),
      nextTime: z
        .string()
        .max(4000)
        .optional()
        .describe("What to do or check next time, if anything."),
      goalMet: z
        .boolean()
        .optional()
        .describe(
          "Goal mode only: true when the schedule's goal is fully done. This stops the schedule.",
        ),
    }),
    execute: async ({ summary, nextTime, goalMet }) => {
      const clean = clip(summary);
      if (!clean) throw new ToolCallError("The summary is empty.");
      const saved = await setRunNotes(db, ownerId, runId, {
        summary: clean,
        nextNote: nextTime?.trim() ? clip(nextTime) : null,
      });
      if (!saved) throw new ToolCallError("This run has already finished.");
      // FR-042, SR14: only an explicit report stops a goal schedule; a recurring schedule
      // ignores it. The owner can re-enable it.
      const stopped = goalMet
        ? await markGoalMet(db, ownerId, runId, new Date())
        : false;
      return {
        status: "recorded" as const,
        ...(stopped ? { goal: "met: the schedule has stopped" } : {}),
      };
    },
  });
  return { [RECORD_RUN_NOTES_TOOL]: recordRunNotes };
}
