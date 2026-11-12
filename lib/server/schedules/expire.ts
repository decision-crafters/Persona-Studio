import "server-only";
import type { Db } from "../db/client";
import type { MessageMetadataJson } from "../db/schema";
import { listMessages, upsertMessage } from "../repos/conversations";
import { decideCall, listCalls } from "../repos/tool-calls";
import { finishRun, type RunRow } from "../repos/schedules";
import { recordRunOutcome } from "./outcome";

/**
 * Expires a run whose approval deadline passed (012 R8, FR-023, threat-model SR9).
 * Every pending call is declined and its card rewritten, the same way a decline is, so
 * the conversation shows "Expired, not run" and a late Approve is refused as no longer
 * pending. No model turn runs for an expired call.
 */
export const EXPIRED_REASON = "Expired, not run";

type Part = Record<string, unknown> & {
  type: string;
  state?: string;
  approval?: { id: string; descriptor?: Record<string, unknown> };
};

export async function expireRun(
  db: Db,
  run: RunRow,
  now: Date,
): Promise<boolean> {
  const ownerId = run.ownerId;
  if (run.conversationId) {
    const conversationId = run.conversationId;
    for (const c of await listCalls(db, ownerId, conversationId))
      if (c.status === "pending" && c.approvalId)
        await decideCall(db, ownerId, {
          conversationId,
          approvalId: c.approvalId,
          approved: false,
        });
    const messages = await listMessages(db, ownerId, conversationId);
    const last = messages.findLast((m) => m.role === "assistant");
    if (last) {
      let changed = false;
      const parts = (last.parts as Part[]).map((p) => {
        if (p.type !== "dynamic-tool" || p.state !== "approval-requested")
          return p;
        changed = true;
        return {
          ...p,
          state: "approval-responded",
          approval: {
            id: p.approval!.id,
            approved: false,
            reason: EXPIRED_REASON,
            descriptor: {
              ...(p.approval!.descriptor ?? {}),
              decidedAt: now.toISOString(),
              decidedBy: "deadline",
            },
          },
        };
      });
      if (changed)
        await upsertMessage(db, ownerId, conversationId, {
          id: last.id,
          role: "assistant",
          parts,
          metadata: (last.metadata ?? undefined) as
            MessageMetadataJson | undefined,
          authorPersonaId: last.authorPersonaId ?? undefined,
        });
    }
  }
  const finished = await finishRun(db, ownerId, run.id, now, {
    status: "expired",
    reason: "deadline_passed",
  });
  if (finished)
    await recordRunOutcome(db, ownerId, run.scheduleId, "expired", now);
  return finished;
}
