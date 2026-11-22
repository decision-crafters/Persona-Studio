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
  extendLease,
  startRun,
} from "../repos/schedules";
import { localDateLabel } from "./cadence";
import { now as clockNow } from "./clock";
import { deliverRunEvent } from "./delivery";
import { recordRunOutcome } from "./outcome";
import { settleRun, type SettleOutcome } from "./settle";
import { startRun as startRoomRun } from "../rooms/runs/service";
import { DEFAULT_RUN_LIMITS } from "../rooms/runs/limits";
import { roomRunLeaseUntil } from "../rooms/runs/schedule-sync";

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
    /** 003: starts a room run's workflow; tests replace it. */
    startRoomWorkflow?: (runId: string) => Promise<{ runId: string }>;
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
    // 003 US4: a room target starts a room run; its row follows that run from here.
    if (run.roomId)
      return await startScheduledRoomRun(
        db,
        run,
        schedule,
        now,
        opts.startRoomWorkflow,
      );
    const personaId = run.personaId;
    if (!personaId) return await fail("schedule_deleted");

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

/**
 * 003 US4 (FR-016, FR-017): starts the room run for a scheduled room time, with the
 * schedule's instructions as the goal and its run limits. A busy room skips this time
 * (`room_busy`); otherwise the scheduled run stays running, with a lease covering the
 * run's time limit, until the room run ends (rooms/runs/schedule-sync.ts).
 */
async function startScheduledRoomRun(
  db: Db,
  run: NonNullable<Awaited<ReturnType<typeof getRunById>>>,
  schedule: NonNullable<Awaited<ReturnType<typeof getSchedule>>>,
  now: () => Date,
  startWorkflow?: (runId: string) => Promise<{ runId: string }>,
): Promise<RunOutcome> {
  const ownerId = run.ownerId;
  const limits = schedule.roomRunLimits ?? DEFAULT_RUN_LIMITS;
  await extendLease(
    db,
    ownerId,
    run.id,
    roomRunLeaseUntil(limits.minutes, now()),
  );
  const started = await startRoomRun(
    db,
    ownerId,
    { roomId: run.roomId, goal: schedule.instructions, limits },
    {
      scheduledRunId: run.id,
      ...(startWorkflow ? { start: startWorkflow } : {}),
    },
  );
  if (started.ok) return "completed";
  const reason = (started.error.issues as { reason?: string } | undefined)
    ?.reason;
  const busy = reason === "room_busy";
  if (
    await finishRun(db, ownerId, run.id, now(), {
      status: busy ? "skipped" : "failed",
      reason: busy ? "room_busy" : "model_error",
    })
  ) {
    await recordRunOutcome(
      db,
      ownerId,
      run.scheduleId,
      busy ? "skipped" : "failed",
      now(),
    );
    await deliverRunEvent(db, run.id);
  }
  return "failed";
}
