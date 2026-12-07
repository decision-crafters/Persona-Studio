import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { grantSessions, roomRounds, roomRuns, rooms, runs } from "../db/schema";
import { SESSION_READ_GRANT_REVIEWED } from "../mcp/policy";
import type { RunEndReason } from "../rooms/runs/plan";
import type { RunLimits } from "../rooms/runs/limits";

/**
 * Room runs (003 data-model.md): a row in 007's shared `runs` table (kind 'room', no
 * persona) plus its `room_runs` child row. Owner-scoped, `ownerId` first. Every transition
 * is a conditional update on the current state, so a replayed step can't apply it twice
 * (RN4); a room has one active run (`room_runs.ended_at IS NULL`, FR-003).
 */
type RunStatus = (typeof runs.$inferSelect)["status"];
type ActiveStatus = "queued" | "running" | "awaiting_approval";

/** The shared status a run ends with: a finished run completes; a stop or failure says so. */
const END_STATUS: Record<RunEndReason, RunStatus> = {
  goal_met: "complete",
  round_limit: "complete",
  time_limit: "complete",
  token_limit: "complete",
  stopped: "stopped",
  too_few_members: "stopped",
  rooms_off: "stopped",
  expired: "failed",
  failed: "failed",
};

export async function createRoomRun(
  db: Db,
  ownerId: string,
  input: {
    roomId: string;
    goal: string;
    limits: RunLimits;
    startKind?: "manual" | "schedule";
    scheduledRunId?: string | null;
  },
): Promise<{ runId: string }> {
  const runId = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(runs).values({
      id: runId,
      ownerId,
      personaId: null,
      kind: "room",
      status: "queued",
    });
    await tx.insert(roomRuns).values({
      runId,
      ownerId,
      roomId: input.roomId,
      goal: input.goal,
      limits: input.limits,
      startKind: input.startKind ?? "manual",
      scheduledRunId: input.scheduledRunId ?? null,
    });
  });
  return { runId };
}

export async function getRoomRun(db: Db, ownerId: string, runId: string) {
  const [row] = await db
    .select({ run: runs, roomRun: roomRuns })
    .from(runs)
    .innerJoin(roomRuns, eq(roomRuns.runId, runs.id))
    .where(
      and(eq(runs.ownerId, ownerId), eq(runs.id, runId), eq(runs.kind, "room")),
    );
  return row ?? null;
}

/** A room's runs, newest first; `before` pages by creation time. */
export async function listRoomRuns(
  db: Db,
  ownerId: string,
  roomId: string,
  opts: { limit?: number; before?: Date } = {},
) {
  return db
    .select({ run: runs, roomRun: roomRuns })
    .from(roomRuns)
    .innerJoin(runs, eq(runs.id, roomRuns.runId))
    .where(
      and(
        eq(roomRuns.ownerId, ownerId),
        eq(roomRuns.roomId, roomId),
        ...(opts.before ? [lt(roomRuns.createdAt, opts.before)] : []),
      ),
    )
    .orderBy(desc(roomRuns.createdAt))
    .limit(Math.min(Math.max(opts.limit ?? 20, 1), 100));
}

/**
 * Takes the room for a run: only while it has no active run and no owner round going
 * (FR-003). Returns whether this call took it.
 */
export async function claimRoomForRun(
  db: Db,
  ownerId: string,
  roomId: string,
  runId: string,
): Promise<boolean> {
  const rows = await db
    .update(rooms)
    .set({ activeRunId: runId })
    .where(
      and(
        eq(rooms.ownerId, ownerId),
        eq(rooms.id, roomId),
        isNull(rooms.activeRunId),
        isNull(rooms.activeRoundId),
      ),
    )
    .returning({ id: rooms.id });
  return rows.length > 0;
}

/** Releases the room, only by the run that holds it. */
export async function releaseRoomFromRun(
  db: Db,
  ownerId: string,
  roomId: string,
  runId: string,
): Promise<boolean> {
  const rows = await db
    .update(rooms)
    .set({ activeRunId: null })
    .where(
      and(
        eq(rooms.ownerId, ownerId),
        eq(rooms.id, roomId),
        eq(rooms.activeRunId, runId),
      ),
    )
    .returning({ id: rooms.id });
  return rows.length > 0;
}

/**
 * Moves an active run's shared status from one of `from` to `to` (not an ending: use
 * endRoomRun). The first move to running records the start; resuming keeps it.
 */
export async function setRoomRunStatus(
  db: Db,
  ownerId: string,
  runId: string,
  from: ActiveStatus[],
  to: ActiveStatus,
  fields: { workflowRunId?: string } = {},
): Promise<boolean> {
  const rows = await db
    .update(runs)
    .set({
      status: to,
      ...(to === "running"
        ? { startedAt: sql`coalesce(${runs.startedAt}, now())` }
        : {}),
      ...(fields.workflowRunId ? { workflowRunId: fields.workflowRunId } : {}),
    })
    .where(
      and(
        eq(runs.ownerId, ownerId),
        eq(runs.id, runId),
        eq(runs.kind, "room"),
        inArray(runs.status, from),
      ),
    )
    .returning({ id: runs.id });
  return rows.length > 0;
}

/**
 * Ends a run once, with its reason: the child row records why and when, the shared row
 * gets the matching terminal status, and the room is released. Returns whether this call
 * ended it.
 */
export async function endRoomRun(
  db: Db,
  ownerId: string,
  runId: string,
  reason: RunEndReason,
  fields: { error?: string | null } = {},
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const ended = await tx
      .update(roomRuns)
      .set({
        endReason: reason,
        endedAt: new Date(),
        typingUntil: null,
        approvalDeadline: null,
        pendingToolCallId: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(roomRuns.ownerId, ownerId),
          eq(roomRuns.runId, runId),
          isNull(roomRuns.endedAt),
        ),
      )
      .returning({ roomId: roomRuns.roomId });
    if (!ended.length) return false;
    // 027 T026: the run's session (its grants) ends with the run. Gate off: untouched.
    if (SESSION_READ_GRANT_REVIEWED)
      await tx
        .update(grantSessions)
        .set({ endedAt: new Date(), endReason: "run_ended" })
        .where(
          and(
            eq(grantSessions.ownerId, ownerId),
            eq(grantSessions.roomRunId, runId),
            isNull(grantSessions.endedAt),
          ),
        );
    await tx
      .update(runs)
      .set({
        status: END_STATUS[reason],
        finishedAt: new Date(),
        ...(fields.error !== undefined ? { error: fields.error } : {}),
      })
      .where(and(eq(runs.ownerId, ownerId), eq(runs.id, runId)));
    await tx
      .update(rooms)
      .set({ activeRunId: null })
      .where(
        and(
          eq(rooms.ownerId, ownerId),
          eq(rooms.id, ended[0].roomId),
          eq(rooms.activeRunId, runId),
        ),
      );
    return true;
  });
}

/** Adds a turn's or round's usage with one atomic update (no read-modify-write). */
export async function addRoomRunUsage(
  db: Db,
  ownerId: string,
  runId: string,
  usage: { tokens?: number; activeMs?: number; rounds?: number },
) {
  await db
    .update(roomRuns)
    .set({
      tokensUsed: sql`${roomRuns.tokensUsed} + ${Math.max(0, Math.round(usage.tokens ?? 0))}`,
      activeMs: sql`${roomRuns.activeMs} + ${Math.max(0, Math.round(usage.activeMs ?? 0))}`,
      roundsDone: sql`${roomRuns.roundsDone} + ${Math.max(0, Math.round(usage.rounds ?? 0))}`,
      updatedAt: new Date(),
    })
    .where(and(eq(roomRuns.ownerId, ownerId), eq(roomRuns.runId, runId)));
}

/** The owner is typing in the room: turns wait until `until` (research R5). */
export async function setRoomRunTyping(
  db: Db,
  ownerId: string,
  runId: string,
  until: Date | null,
) {
  await db
    .update(roomRuns)
    .set({ typingUntil: until, updatedAt: new Date() })
    .where(
      and(
        eq(roomRuns.ownerId, ownerId),
        eq(roomRuns.runId, runId),
        isNull(roomRuns.endedAt),
      ),
    );
}

/** Marks a 002 round as round `position` of a run. */
export async function linkRoundToRun(
  db: Db,
  ownerId: string,
  roundId: string,
  runId: string,
  position: number,
): Promise<boolean> {
  const rows = await db
    .update(roomRounds)
    .set({ runId, runPosition: position })
    .where(and(eq(roomRounds.ownerId, ownerId), eq(roomRounds.id, roundId)))
    .returning({ id: roomRounds.id });
  return rows.length > 0;
}

/** Deletes a room's runs (their shared rows; the child rows cascade), before the room. */
export async function deleteRoomRunsForRoom(
  db: Db,
  ownerId: string,
  roomId: string,
) {
  const ids = (
    await db
      .select({ id: roomRuns.runId })
      .from(roomRuns)
      .where(and(eq(roomRuns.ownerId, ownerId), eq(roomRuns.roomId, roomId)))
  ).map((r) => r.id);
  if (ids.length)
    await db
      .delete(runs)
      .where(and(eq(runs.ownerId, ownerId), inArray(runs.id, ids)));
}

/**
 * Engine-only (contracts/run-workflow.md): a room run by its id, with its owner. Workflow
 * steps receive only the run id, so they look the owner up here and pass it to every
 * owner-scoped function. Never reachable from a request.
 */
export async function getRoomRunForEngine(db: Db, runId: string) {
  const [row] = await db
    .select({ run: runs, roomRun: roomRuns })
    .from(runs)
    .innerJoin(roomRuns, eq(roomRuns.runId, runs.id))
    .where(and(eq(runs.id, runId), eq(runs.kind, "room")));
  return row ?? null;
}

/** The owner's stop: a flag every step reads (FR-012). True when this call set it. */
export async function requestRoomRunStop(
  db: Db,
  ownerId: string,
  runId: string,
): Promise<boolean> {
  const rows = await db
    .update(runs)
    .set({
      stopRequested: true,
      stopRequestedAt: sql`coalesce(${runs.stopRequestedAt}, now())`,
    })
    .where(
      and(
        eq(runs.ownerId, ownerId),
        eq(runs.id, runId),
        eq(runs.kind, "room"),
        eq(runs.stopRequested, false),
      ),
    )
    .returning({ id: runs.id });
  return rows.length > 0;
}

/**
 * Records a finished round's usage once: only when `rounds_done` is still the round
 * before it, so a replayed step adds nothing (RN4).
 */
export async function accountRunRound(
  db: Db,
  ownerId: string,
  runId: string,
  position: number,
  usage: { tokens: number; activeMs: number },
): Promise<boolean> {
  const rows = await db
    .update(roomRuns)
    .set({
      roundsDone: position,
      tokensUsed: sql`${roomRuns.tokensUsed} + ${Math.max(0, Math.round(usage.tokens))}`,
      activeMs: sql`${roomRuns.activeMs} + ${Math.max(0, Math.round(usage.activeMs))}`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(roomRuns.ownerId, ownerId),
        eq(roomRuns.runId, runId),
        eq(roomRuns.roundsDone, position - 1),
      ),
    )
    .returning({ id: roomRuns.runId });
  return rows.length > 0;
}

/** Records the run's outcome draft once. */
/** #204: records that the run's outcome draft failed, so the room can say so. */
export async function setRoomRunDraftFailed(
  db: Db,
  ownerId: string,
  runId: string,
): Promise<void> {
  await db
    .update(roomRuns)
    .set({ outcomeDraftFailed: true, updatedAt: new Date() })
    .where(
      and(
        eq(roomRuns.ownerId, ownerId),
        eq(roomRuns.runId, runId),
        isNull(roomRuns.outcomeId),
      ),
    );
}

export async function setRoomRunOutcome(
  db: Db,
  ownerId: string,
  runId: string,
  outcomeId: string,
): Promise<boolean> {
  const rows = await db
    .update(roomRuns)
    .set({ outcomeId, updatedAt: new Date() })
    .where(
      and(
        eq(roomRuns.ownerId, ownerId),
        eq(roomRuns.runId, runId),
        isNull(roomRuns.outcomeId),
      ),
    )
    .returning({ id: roomRuns.runId });
  return rows.length > 0;
}

/** The run's round at a position, if it has started. */
export async function getRunRound(
  db: Db,
  ownerId: string,
  runId: string,
  position: number,
) {
  const [row] = await db
    .select()
    .from(roomRounds)
    .where(
      and(
        eq(roomRounds.ownerId, ownerId),
        eq(roomRounds.runId, runId),
        eq(roomRounds.runPosition, position),
      ),
    );
  return row ?? null;
}

/** Stops the run's rounds still going and frees the room's round slot. */
export async function stopRunRounds(db: Db, ownerId: string, runId: string) {
  const going = await db
    .update(roomRounds)
    .set({ status: "stopped", finishedAt: new Date() })
    .where(
      and(
        eq(roomRounds.ownerId, ownerId),
        eq(roomRounds.runId, runId),
        eq(roomRounds.status, "running"),
      ),
    )
    .returning({ id: roomRounds.id, roomId: roomRounds.roomId });
  for (const r of going)
    await db
      .update(rooms)
      .set({ activeRoundId: null })
      .where(
        and(
          eq(rooms.ownerId, ownerId),
          eq(rooms.id, r.roomId),
          eq(rooms.activeRoundId, r.id),
        ),
      );
}
