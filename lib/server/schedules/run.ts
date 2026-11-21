import "server-only";
import { randomUUID } from "node:crypto";
import type { LanguageModel } from "ai";
import type { Db } from "../db/client";
import { logError } from "../log";
import { runChatTurn } from "../chat/handle-chat";
import { createConversation, renameConversation } from "../repos/conversations";
import {
  attachConversation,
  finishRun,
  getRunById,
  incrementRunsCount,
  getSchedule,
  startRun,
} from "../repos/schedules";
import { localDateLabel } from "./cadence";
import { now as clockNow } from "./clock";
import { deliverRunEvent } from "./delivery";
import { recordRunOutcome } from "./outcome";
import { settleRun, type SettleOutcome } from "./settle";

/**
 * Executes one claimed run (012 R10; FR-008 to FR-011, FR-018, FR-019).
 *
 * Starting is a conditional queued → running update, so a duplicate delivery does
 * nothing (SR2). The run gets a fresh conversation titled "Scheduled · {name} · {date}"
 * whose first message is the instructions; the chat turn is the same as a chat (grounding,
 * citations, approval cards) and is stopped by the run's time limit. The outcome is read
 * from the database afterwards (`settleRun`). Errors map to fixed reasons only: provider
 * text is never stored.
 */
/** Fits inside the tick's 300 s function with room for the tick itself (Hobby's limit). */
export const RUN_TIMEOUT_MS = 4 * 60_000;
/** The lease outlives the time limit by a margin, so only a crashed run expires (SR3). */
const LEASE_MARGIN_MS = 60_000;

export type RunOutcome = SettleOutcome | "not_started";

export async function executeScheduledRun(
  db: Db,
  runId: string,
  opts: {
    model?: LanguageModel;
    modelId?: string;
    embed?: (q: string) => Promise<number[] | null>;
    now?: () => Date;
    timeoutMs?: number;
  } = {},
): Promise<RunOutcome> {
  const now = opts.now ?? clockNow;
  const timeoutMs = opts.timeoutMs ?? RUN_TIMEOUT_MS;
  const run = await getRunById(db, runId);
  if (!run) return "not_started";
  const ownerId = run.ownerId;
  const started = now();
  if (
    !(await startRun(
      db,
      ownerId,
      run.id,
      started,
      new Date(started.getTime() + timeoutMs + LEASE_MARGIN_MS),
    ))
  )
    return "not_started";
  // FR-041: a started run counts toward a goal schedule's maximum runs.
  if (run.scheduleId) await incrementRunsCount(db, ownerId, run.scheduleId);

  const fail = async (
    reason: "model_error" | "provider_not_configured" | "schedule_deleted",
  ) => {
    const status = reason === "schedule_deleted" ? "cancelled" : "failed";
    if (await finishRun(db, ownerId, run.id, now(), { status, reason })) {
      await recordRunOutcome(db, ownerId, run.scheduleId, status, now());
      await deliverRunEvent(db, run.id);
    }
    return "failed" as const;
  };

  try {
    const schedule = run.scheduleId
      ? await getSchedule(db, ownerId, run.scheduleId)
      : null;
    if (!schedule) return await fail("schedule_deleted");
    // Room targets start a room run instead (003 PR5); none can be scheduled before then.
    const personaId = run.personaId;
    if (!personaId) throw new Error("A room target is started as a room run.");

    const conversation = await createConversation(db, ownerId, personaId);
    await renameConversation(
      db,
      ownerId,
      conversation.id,
      `Scheduled · ${run.scheduleName} · ${localDateLabel(run.scheduledFor, schedule.timeZone)}`,
    );
    await attachConversation(db, ownerId, run.id, conversation.id);

    const turn = await runChatTurn(
      {
        db,
        ownerId,
        model: opts.model,
        modelId: opts.modelId,
        embed: opts.embed,
      },
      {
        conversationId: conversation.id,
        personaId,
        message: {
          id: randomUUID(),
          role: "user",
          parts: [{ type: "text", text: schedule.instructions }],
        },
      },
      {
        signal: AbortSignal.timeout(timeoutMs),
        trigger: "schedule",
        rateAction: null,
      },
    );
    if (!turn.ok)
      return await fail(
        turn.code === "provider_not_configured"
          ? "provider_not_configured"
          : "model_error",
      );
    const reader = turn.stream.getReader();
    while (!(await reader.read()).done) {
      // The reply is saved as the stream is read to its end.
    }
    await turn.done;

    const current = await getRunById(db, run.id);
    if (!current) return "failed";
    return (await settleRun(db, ownerId, current, now())) ?? "failed";
  } catch (e) {
    logError("schedules.run", e, { runId: run.id });
    return await fail("model_error");
  }
}
