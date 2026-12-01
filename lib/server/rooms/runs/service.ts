import "server-only";
import { endOverdueRound } from "../overdue";
import { and, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../../db/client";
import { roomRounds, runs, toolSources, tools } from "../../db/schema";
import { fail, ok, type ActionResult } from "../../actions/result";
import { getRoomRow, listMembers } from "../../repos/rooms";
import * as repo from "../../repos/room-runs";
import { setWorkflowRunId } from "../../repos/research";
import { durableRunsAllowed } from "../../runs/guard";
import { logError } from "../../log";
import { ROOM_RUN_APPROVALS_REVIEWED } from "../../mcp/policy";
import { roomsEnabled } from "../service";
import { parseRunLimits, type RunLimits } from "./limits";
import type { RunEndReason } from "./plan";
import { syncScheduledRun } from "./schedule-sync";

/**
 * Room runs (003 US1, FR-001–FR-003, FR-008, FR-012; contracts/server-actions.md): give a
 * room a goal and let it work, stop it, see its runs. Owner-scoped; the engine's run id
 * never leaves the server.
 */
const NOT_FOUND = "Room not found";
const conflict = (reason: string, message: string) =>
  fail("conflict", message, { reason });

export type RoomRunDTO = {
  id: string;
  roomId: string;
  goal: string;
  startKind: "manual" | "schedule";
  limits: RunLimits;
  status: "queued" | "running" | "awaiting_approval" | "ended";
  endReason: RunEndReason | null;
  roundsDone: number;
  tokensUsed: number;
  activeMinutes: number;
  stopRequested: boolean;
  outcomeId: string | null;
  /** #204: the run's outcome draft failed; the owner can draft it from the room. */
  outcomeDraftFailed: boolean;
  /** US2: while the run waits for the owner's decision. */
  approvalDeadline: string | null;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
};

type Row = NonNullable<Awaited<ReturnType<typeof repo.getRoomRun>>>;

export function toRoomRunDTO({ run, roomRun }: Row): RoomRunDTO {
  return {
    id: run.id,
    roomId: roomRun.roomId,
    goal: roomRun.goal,
    startKind: roomRun.startKind,
    limits: roomRun.limits,
    status: roomRun.endedAt
      ? "ended"
      : (run.status as "queued" | "running" | "awaiting_approval"),
    endReason: roomRun.endReason,
    roundsDone: roomRun.roundsDone,
    outcomeDraftFailed: roomRun.outcomeDraftFailed,
    tokensUsed: roomRun.tokensUsed,
    activeMinutes: Math.floor(roomRun.activeMs / 60_000),
    stopRequested: run.stopRequested,
    outcomeId: roomRun.outcomeId,
    approvalDeadline:
      !roomRun.endedAt && run.status === "awaiting_approval"
        ? (roomRun.approvalDeadline?.toISOString() ?? null)
        : null,
    createdAt: roomRun.createdAt.toISOString(),
    startedAt: run.startedAt?.toISOString() ?? null,
    endedAt: roomRun.endedAt?.toISOString() ?? null,
  };
}

export type EngineDeps = {
  /** 003 US4: the scheduled run this room run starts for (the schedule path only). */
  scheduledRunId?: string;
  /** Starts the run's workflow; tests replace it. */
  start?: (runId: string) => Promise<{ runId: string }>;
  /** Cancels the run's workflow; tests replace it. */
  cancel?: (workflowRunId: string) => Promise<void>;
};

const startInput = z.object({
  roomId: z.string().min(1),
  goal: z.string().trim().min(1).max(1000),
  limits: z.unknown().optional(),
});

/**
 * Starts a run: checks the room, its members and the limits, holds the room for the run
 * with a conditional update (one run at a time, never during an owner's round), then
 * starts the workflow with the run's id only (research R2).
 */
export async function startRun(
  db: Db,
  ownerId: string,
  raw: unknown,
  deps: EngineDeps = {},
): Promise<ActionResult<{ runId: string }>> {
  const p = startInput.safeParse(raw);
  if (!p.success)
    return fail(
      "invalid_input",
      "Give the room a goal of 1 to 1,000 characters",
    );
  const limits = parseRunLimits(p.data.limits);
  if (!limits.ok) return fail("invalid_input", limits.message);
  const allowed = durableRunsAllowed();
  if (!allowed.ok) return conflict("runs_not_protected", allowed.reason);
  if (!(await roomsEnabled(db, ownerId))) return fail("not_found", NOT_FOUND);
  await endOverdueRound(db, ownerId, p.data.roomId);
  const room = await getRoomRow(db, ownerId, p.data.roomId);
  if (!room) return fail("not_found", NOT_FOUND);
  const members =
    (await listMembers(db, ownerId, [room.id])).get(room.id) ?? [];
  if (members.length < 2)
    return conflict(
      "too_few_members",
      "Add another persona to the room before starting a run",
    );
  if (room.activeRunId || room.activeRoundId)
    return conflict(
      "room_busy",
      "The room is busy: wait for its round or run to finish",
    );
  // Approval pauses come with PR3 (Q14): until then a run can't wait for a card, so a
  // room whose members have tools turned on can't run.
  const tooled = await db
    .select({ id: tools.id })
    .from(tools)
    .innerJoin(toolSources, eq(toolSources.id, tools.toolSourceId))
    .where(
      and(
        eq(tools.ownerId, ownerId),
        inArray(
          toolSources.personaId,
          members.map((m) => m.personaId),
        ),
        eq(toolSources.enabled, true),
        ne(tools.permission, "off"),
      ),
    )
    .limit(1);
  // 003 US2: with the approval pause reviewed (Q14), a tool card pauses the run instead.
  if (tooled.length && !ROOM_RUN_APPROVALS_REVIEWED)
    return conflict(
      "approvals_pending_support",
      "A member has tools turned on. Runs can't wait for tool approvals yet; turn those tools off to start a run.",
    );

  let runId: string;
  try {
    ({ runId } = await repo.createRoomRun(db, ownerId, {
      roomId: room.id,
      goal: p.data.goal,
      limits: limits.limits,
      ...(deps.scheduledRunId
        ? {
            startKind: "schedule" as const,
            scheduledRunId: deps.scheduledRunId,
          }
        : {}),
    }));
  } catch {
    // The room's one-active-run index: another run got there first.
    return conflict(
      "room_busy",
      "The room is busy: wait for its round or run to finish",
    );
  }
  if (!(await repo.claimRoomForRun(db, ownerId, room.id, runId))) {
    await db
      .delete(runs)
      .where(and(eq(runs.ownerId, ownerId), eq(runs.id, runId)));
    return conflict(
      "room_busy",
      "The room is busy: wait for its round or run to finish",
    );
  }
  try {
    const started = await (deps.start ?? startRoomRunWorkflow)(runId);
    await setWorkflowRunId(db, ownerId, runId, started.runId);
  } catch (e) {
    logError("rooms.run.start", e, { runId });
    await repo.endRoomRun(db, ownerId, runId, "failed", {
      error: "The run couldn't start. Try again.",
    });
    await syncScheduledRun(db, ownerId, runId);
    return fail("internal", "The run couldn't start. Try again.");
  }
  return ok({ runId });
}

async function startRoomRunWorkflow(runId: string) {
  const [{ start }, { roomRunWorkflow }] = await Promise.all([
    import("workflow/api"),
    import("./workflow"),
  ]);
  return start(roomRunWorkflow, [runId]);
}

async function cancelRoomRunWorkflow(workflowRunId: string) {
  const { getRun } = await import("workflow/api");
  await getRun(workflowRunId).cancel({ cancelReason: "Stopped by the owner" });
}

/**
 * Stops a run (FR-012): sets the flag every step reads, cancels the workflow (which ends
 * a turn in progress), stops its round and ends the run. Stopping an ended run changes
 * nothing.
 */
export async function stopRun(
  db: Db,
  ownerId: string,
  raw: unknown,
  deps: EngineDeps = {},
): Promise<ActionResult<{ runId: string; status: "stopped" | "ended" }>> {
  const p = z.object({ runId: z.string().min(1) }).safeParse(raw);
  if (!p.success) return fail("invalid_input", "Choose a run");
  if (!(await roomsEnabled(db, ownerId))) return fail("not_found", NOT_FOUND);
  const found = await repo.getRoomRun(db, ownerId, p.data.runId);
  if (!found) return fail("not_found", "Run not found");
  if (found.roomRun.endedAt)
    return ok({
      runId: p.data.runId,
      status: found.roomRun.endReason === "stopped" ? "stopped" : "ended",
    });
  await repo.requestRoomRunStop(db, ownerId, p.data.runId);
  if (found.run.workflowRunId)
    await (deps.cancel ?? cancelRoomRunWorkflow)(found.run.workflowRunId).catch(
      (e) => logError("rooms.run.cancel", e, { runId: p.data.runId }),
    );
  await repo.stopRunRounds(db, ownerId, p.data.runId);
  await repo.endRoomRun(db, ownerId, p.data.runId, "stopped");
  await syncScheduledRun(db, ownerId, p.data.runId);
  return ok({ runId: p.data.runId, status: "stopped" });
}

/** A room's runs, newest first (US5 shows more; PR2 lists them for the panel). */
export async function listRuns(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<ActionResult<{ runs: RoomRunDTO[] }>> {
  const p = z
    .object({
      roomId: z.string().min(1),
      before: z.string().datetime().optional(),
    })
    .safeParse(raw);
  if (!p.success) return fail("invalid_input", "Choose a room");
  if (!(await roomsEnabled(db, ownerId))) return fail("not_found", NOT_FOUND);
  if (!(await getRoomRow(db, ownerId, p.data.roomId)))
    return fail("not_found", NOT_FOUND);
  const rows = await repo.listRoomRuns(db, ownerId, p.data.roomId, {
    limit: 20,
    ...(p.data.before ? { before: new Date(p.data.before) } : {}),
  });
  return ok({ runs: rows.map(toRoomRunDTO) });
}

export async function getRun(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<ActionResult<RoomRunDTO>> {
  const p = z.object({ runId: z.string().min(1) }).safeParse(raw);
  if (!p.success) return fail("invalid_input", "Choose a run");
  if (!(await roomsEnabled(db, ownerId))) return fail("not_found", NOT_FOUND);
  const found = await repo.getRoomRun(db, ownerId, p.data.runId);
  return found ? ok(toRoomRunDTO(found)) : fail("not_found", "Run not found");
}

/** The room's run that hasn't ended, if any (the panel shows it). */
export async function getActiveRun(
  db: Db,
  ownerId: string,
  roomId: string,
): Promise<RoomRunDTO | null> {
  const [latest] = await repo.listRoomRuns(db, ownerId, roomId, { limit: 1 });
  return latest && !latest.roomRun.endedAt ? toRoomRunDTO(latest) : null;
}

/**
 * 003 US5 (FR-018): which of a room's rounds belong to a run, and their position in it,
 * so the room history can mark them. Owner-scoped.
 */
export async function listRunRounds(
  db: Db,
  ownerId: string,
  roomId: string,
): Promise<Record<string, { runId: string; position: number }>> {
  const rows = await db
    .select({
      id: roomRounds.id,
      runId: roomRounds.runId,
      position: roomRounds.runPosition,
    })
    .from(roomRounds)
    .where(
      and(
        eq(roomRounds.ownerId, ownerId),
        eq(roomRounds.roomId, roomId),
        isNotNull(roomRounds.runId),
      ),
    );
  return Object.fromEntries(
    rows.map((r) => [r.id, { runId: r.runId!, position: r.position ?? 1 }]),
  );
}
