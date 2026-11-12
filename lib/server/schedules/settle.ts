import "server-only";
import type { Db } from "../db/client";
import { listMessages } from "../repos/conversations";
import { listCalls } from "../repos/tool-calls";
import {
  finishRun,
  getSchedule,
  runForConversation,
  setApprovalDeadline,
  setAwaitingApproval,
  setRunSummaryIfEmpty,
  type RunRow,
} from "../repos/schedules";
import { deliverRunEvent } from "./delivery";
import { recordRunOutcome } from "./outcome";

/**
 * Decides a run's state after one of its chat turns (012 R10, R11; data-model state
 * machine). The status comes from what was stored, not from what the model said:
 * - a pending tool call → waiting for the owner, with a deadline (FR-019);
 * - a tool source that needs signing in again → failed, naming it (FR-018);
 * - a complete reply → completed; a stopped one → failed "did not finish"; otherwise
 *   failed "model error".
 * Used by the first execution and by every turn the owner resumes later.
 */
export type SettleOutcome = "awaiting_approval" | "completed" | "failed";

const HOUR = 3_600_000;
const SUMMARY_FROM_REPLY = 500;

type SourceErrorPart = {
  type: "data-tool-source-error";
  data?: { sourceName?: string; signIn?: boolean };
};

export async function settleRun(
  db: Db,
  ownerId: string,
  run: RunRow,
  now: Date,
): Promise<SettleOutcome | null> {
  if (!run.conversationId) return null;
  if (run.status !== "running" && run.status !== "awaiting_approval")
    return null;
  const schedule = run.scheduleId
    ? await getSchedule(db, ownerId, run.scheduleId)
    : null;
  const deadline = new Date(
    now.getTime() + (schedule?.approvalDeadlineHours ?? 24) * HOUR,
  );
  const calls = await listCalls(db, ownerId, run.conversationId);
  if (calls.some((c) => c.status === "pending")) {
    if (run.status === "running") {
      if (
        await setAwaitingApproval(
          db,
          ownerId,
          run.id,
          run.conversationId,
          deadline,
        )
      )
        await deliverRunEvent(db, run.id); // FR-032 "needs you", once per pause
    } else await setApprovalDeadline(db, ownerId, run.id, deadline);
    return "awaiting_approval";
  }
  const messages = await listMessages(db, ownerId, run.conversationId);
  const reply = messages.findLast((m) => m.role === "assistant");
  const signIn = ((reply?.parts ?? []) as SourceErrorPart[]).find(
    (p) => p?.type === "data-tool-source-error" && p.data?.signIn,
  );
  if (signIn) {
    if (
      await finishRun(db, ownerId, run.id, now, {
        status: "failed",
        reason: "needs_sign_in",
        reasonDetail: signIn.data?.sourceName ?? null,
      })
    ) {
      await recordRunOutcome(db, ownerId, run.scheduleId, "failed", now);
      await deliverRunEvent(db, run.id);
    }
    return "failed";
  }
  const status = reply?.metadata?.status;
  if (status === "complete") {
    // FR-037: a run that recorded no notes is summarised by its reply's opening.
    const text = ((reply?.parts ?? []) as { type: string; text?: string }[])
      .filter((p) => p.type === "text")
      .map((p) => p.text ?? "")
      .join(" ")
      .trim()
      .slice(0, SUMMARY_FROM_REPLY);
    if (text) await setRunSummaryIfEmpty(db, ownerId, run.id, text);
    if (await finishRun(db, ownerId, run.id, now, { status: "completed" })) {
      await recordRunOutcome(db, ownerId, run.scheduleId, "completed", now);
      await deliverRunEvent(db, run.id);
    }
    return "completed";
  }
  if (
    await finishRun(db, ownerId, run.id, now, {
      status: "failed",
      reason: status === "stopped" ? "did_not_finish" : "model_error",
    })
  ) {
    await recordRunOutcome(db, ownerId, run.scheduleId, "failed", now);
    await deliverRunEvent(db, run.id);
  }
  return "failed";
}

/** Settles the run behind a conversation, if it is waiting for the owner. */
export async function settleRunForConversation(
  db: Db,
  ownerId: string,
  conversationId: string,
  now: Date,
): Promise<SettleOutcome | null> {
  const run = await runForConversation(db, ownerId, conversationId);
  if (!run || run.status !== "awaiting_approval") return null;
  return settleRun(db, ownerId, run, now);
}
