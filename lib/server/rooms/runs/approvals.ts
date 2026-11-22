import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/server/db/client";
import {
  personaSchedules,
  roomRuns,
  runs,
  scheduledRuns,
  type MessageMetadataJson,
} from "@/lib/server/db/schema";
import { listMessages, upsertMessage } from "@/lib/server/repos/conversations";
import { decideCall } from "@/lib/server/repos/tool-calls";
import { getRoomConversation, getRoundRow } from "@/lib/server/repos/rooms";
import * as repo from "@/lib/server/repos/room-runs";
import { slotMessages } from "../rounds";
import { EXPIRED_REASON } from "../../schedules/expire";
import { syncScheduledAwaiting, syncScheduledRun } from "./schedule-sync";

/**
 * The approval pause (003 US2, research R4): a member's tool card pauses the whole run
 * until the owner decides or the deadline passes. Plain functions; the durable wrappers
 * are in workflow-steps.ts. The wake-up token routes the decision to this run's hook; it
 * never authorizes it (the owner-only decision action checks the run first).
 */
const HOUR = 3_600_000;
const DEFAULT_DEADLINE_HOURS = 24;

/** The token of a run's pause on one turn (attempt n: a turn may pause more than once). */
export const pauseToken = (
  runId: string,
  roundId: string,
  slot: number,
  attempt: number,
) => `room-run:${runId}:${roundId}:${slot}:${attempt}`;

/** Parses a pause token back to its run, round and slot. */
export function parsePauseToken(token: string | null | undefined) {
  const m = /^room-run:([^:]+):([^:]+):(\d+):(\d+)$/.exec(token ?? "");
  return m
    ? { runId: m[1], roundId: m[2], slot: Number(m[3]), attempt: Number(m[4]) }
    : null;
}

async function engineRun(runId: string) {
  const db = await getDb();
  const row = await repo.getRoomRunForEngine(db, runId);
  if (!row) throw new Error("room run not found");
  return { db, ownerId: row.run.ownerId, row };
}

/** The run's approval deadline in hours: its schedule's, or 24 h (R4). */
async function deadlineHours(
  db: Awaited<ReturnType<typeof getDb>>,
  ownerId: string,
  scheduledRunId: string | null,
) {
  if (!scheduledRunId) return DEFAULT_DEADLINE_HOURS;
  const [row] = await db
    .select({ hours: personaSchedules.approvalDeadlineHours })
    .from(scheduledRuns)
    .innerJoin(
      personaSchedules,
      eq(personaSchedules.id, scheduledRuns.scheduleId),
    )
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.id, scheduledRunId),
      ),
    );
  return row?.hours ?? DEFAULT_DEADLINE_HOURS;
}

/**
 * running → awaiting_approval, with the deadline and the pause's token. A replay of the
 * same pause returns the deadline already set. Returns how long the workflow sleeps.
 */
export async function markAwaiting(
  runId: string,
  roundId: string,
  slot: number,
  attempt: number,
): Promise<{ token: string; deadline: string } | { ended: true }> {
  const { db, ownerId, row } = await engineRun(runId);
  if (row.roomRun.endedAt) return { ended: true };
  const token = pauseToken(runId, roundId, slot, attempt);
  if (row.roomRun.pendingToolCallId === token && row.roomRun.approvalDeadline)
    return { token, deadline: row.roomRun.approvalDeadline.toISOString() };
  const hours = await deadlineHours(db, ownerId, row.roomRun.scheduledRunId);
  const deadline = new Date(Date.now() + hours * HOUR);
  await db.transaction(async (tx) => {
    await tx
      .update(runs)
      .set({ status: "awaiting_approval" })
      .where(
        and(
          eq(runs.ownerId, ownerId),
          eq(runs.id, runId),
          eq(runs.status, "running"),
        ),
      );
    await tx
      .update(roomRuns)
      .set({
        approvalDeadline: deadline,
        pendingToolCallId: token,
        updatedAt: new Date(),
      })
      .where(and(eq(roomRuns.ownerId, ownerId), eq(roomRuns.runId, runId)));
  });
  await syncScheduledAwaiting(db, ownerId, runId, deadline);
  return { token, deadline: deadline.toISOString() };
}

/** After the owner's decision: the pause is cleared (the decision already set running). */
export async function clearAwaiting(runId: string) {
  const { db, ownerId } = await engineRun(runId);
  await db
    .update(roomRuns)
    .set({
      approvalDeadline: null,
      pendingToolCallId: null,
      updatedAt: new Date(),
    })
    .where(and(eq(roomRuns.ownerId, ownerId), eq(roomRuns.runId, runId)));
  await syncScheduledAwaiting(db, ownerId, runId, null);
}

/**
 * The deadline passed (R4, as 012's expiry): every pending call of the turn is declined
 * and its card shows "Expired, not run"; nothing runs; the run ends `expired`.
 */
export async function expireRunApproval(
  runId: string,
  roundId: string,
  slot: number,
) {
  const { db, ownerId, row } = await engineRun(runId);
  if (row.roomRun.endedAt) return { expired: false };
  const roomId = row.roomRun.roomId;
  const round = await getRoundRow(db, ownerId, roomId, roundId);
  const conversation = await getRoomConversation(db, ownerId, roomId);
  // Only a run still waiting on this pause expires: a decision that won the race wins.
  const claimed = await repo.setRoomRunStatus(
    db,
    ownerId,
    runId,
    ["awaiting_approval"],
    "running",
  );
  if (!claimed) return { expired: false };
  if (round && conversation) {
    const own = slotMessages(
      round,
      await listMessages(db, ownerId, conversation.id),
    )[slot];
    if (own) {
      const now = new Date().toISOString();
      let changed = false;
      const parts = (own.parts as Record<string, unknown>[]).map((p) => {
        const part = p as {
          type: string;
          state?: string;
          approval?: { id: string; descriptor?: Record<string, unknown> };
        };
        if (part.type !== "dynamic-tool" || part.state !== "approval-requested")
          return p;
        changed = true;
        return {
          ...p,
          state: "approval-responded",
          approval: {
            id: part.approval!.id,
            approved: false,
            reason: EXPIRED_REASON,
            descriptor: {
              ...(part.approval!.descriptor ?? {}),
              decidedAt: now,
              decidedBy: "deadline",
            },
          },
        };
      });
      for (const p of own.parts as {
        type?: string;
        state?: string;
        approval?: { id: string };
      }[])
        if (
          p.type === "dynamic-tool" &&
          p.state === "approval-requested" &&
          p.approval
        )
          await decideCall(db, ownerId, {
            conversationId: conversation.id,
            approvalId: p.approval.id,
            approved: false,
          });
      if (changed)
        await upsertMessage(db, ownerId, conversation.id, {
          id: own.id,
          role: "assistant",
          parts: parts as never,
          metadata: (own.metadata ?? undefined) as
            MessageMetadataJson | undefined,
          authorPersonaId: own.authorPersonaId ?? undefined,
        });
    }
  }
  await repo.stopRunRounds(db, ownerId, runId);
  await repo.endRoomRun(db, ownerId, runId, "expired");
  await syncScheduledRun(db, ownerId, runId);
  return { expired: true };
}
