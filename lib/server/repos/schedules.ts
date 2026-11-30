import "server-only";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { Db } from "../db/client";
import { READ_COMMITTED } from "../account/isolation";
import {
  personaSchedules,
  scheduledRuns,
  scheduleProposals,
  scheduleToolPreapprovals,
  tools,
  toolSources,
  type ScheduleCadence,
} from "../db/schema";

/**
 * Owner-scoped schedules and runs (012 data-model.md). Every write that the tick or a
 * duplicate delivery could race is conditional, so repeating it is harmless (SR2):
 * claims rely on the unique (schedule, occurrence) key, and status changes only move
 * forward from the states the data model allows.
 */
export type ScheduleRow = typeof personaSchedules.$inferSelect;
export type RunRow = typeof scheduledRuns.$inferSelect;
export type RunStatus = RunRow["status"];
export type RunReason = NonNullable<RunRow["reason"]>;

/** Runs that still hold their schedule (FR-013). */
export const ACTIVE_STATUSES = [
  "queued",
  "running",
  "awaiting_approval",
] as const;

export type NewSchedule = {
  /** The persona target, or null with `roomId` for a room target (003). */
  personaId: string | null;
  roomId?: string | null;
  roomRunLimits?: { rounds: number; minutes: number; tokens: number } | null;
  name: string;
  instructions: string;
  cadence: ScheduleCadence;
  timeZone: string;
  approvalDeadlineHours?: number;
  maxRunsPerDay?: number | null;
  nextRunAt?: Date | null;
  mode?: "recurring" | "goal";
  goalText?: string | null;
  maxRuns?: number | null;
  endsAt?: Date | null;
  createdAt?: Date;
};

export async function insertSchedule(
  db: Db,
  ownerId: string,
  input: NewSchedule,
): Promise<ScheduleRow> {
  const [row] = await db
    .insert(personaSchedules)
    .values({
      id: randomUUID(),
      ownerId,
      targetKind: input.roomId ? "room" : "persona",
      personaId: input.roomId ? null : input.personaId,
      roomId: input.roomId ?? null,
      roomRunLimits: input.roomId ? (input.roomRunLimits ?? null) : null,
      name: input.name,
      instructions: input.instructions,
      cadence: input.cadence,
      timeZone: input.timeZone,
      approvalDeadlineHours: input.approvalDeadlineHours ?? 24,
      maxRunsPerDay: input.maxRunsPerDay ?? null,
      nextRunAt: input.nextRunAt ?? null,
      mode: input.mode ?? "recurring",
      goalText: input.goalText ?? null,
      maxRuns: input.maxRuns ?? null,
      endsAt: input.endsAt ?? null,
      ...(input.createdAt ? { createdAt: input.createdAt } : {}),
    })
    .returning();
  return row;
}

export async function getSchedule(db: Db, ownerId: string, id: string) {
  const [row] = await db
    .select()
    .from(personaSchedules)
    .where(
      and(eq(personaSchedules.ownerId, ownerId), eq(personaSchedules.id, id)),
    );
  return row ?? null;
}

export async function listSchedules(
  db: Db,
  ownerId: string,
  personaId: string,
) {
  return db
    .select()
    .from(personaSchedules)
    .where(
      and(
        eq(personaSchedules.ownerId, ownerId),
        eq(personaSchedules.personaId, personaId),
      ),
    )
    .orderBy(personaSchedules.createdAt);
}

/** 003: a room's schedules, oldest first. */
export async function listRoomSchedules(
  db: Db,
  ownerId: string,
  roomId: string,
) {
  return db
    .select()
    .from(personaSchedules)
    .where(
      and(
        eq(personaSchedules.ownerId, ownerId),
        eq(personaSchedules.targetKind, "room"),
        eq(personaSchedules.roomId, roomId),
      ),
    )
    .orderBy(personaSchedules.createdAt);
}

/** 003: pauses a room schedule that can't run (its room is gone, or Rooms is off). */
export async function pauseSchedule(
  db: Db,
  ownerId: string,
  id: string,
  reason: "target_missing" | "rooms_off",
) {
  await db
    .update(personaSchedules)
    .set({ enabled: false, pausedReason: reason, updatedAt: new Date() })
    .where(
      and(eq(personaSchedules.ownerId, ownerId), eq(personaSchedules.id, id)),
    );
}

export async function updateScheduleRow(
  db: Db,
  ownerId: string,
  id: string,
  patch: Partial<Omit<typeof personaSchedules.$inferInsert, "id" | "ownerId">>,
) {
  const [row] = await db
    .update(personaSchedules)
    .set({ ...patch, updatedAt: new Date() })
    .where(
      and(eq(personaSchedules.ownerId, ownerId), eq(personaSchedules.id, id)),
    )
    .returning();
  return row ?? null;
}

/**
 * Deletes a schedule (FR-030): its queued runs are cancelled first, its pre-approvals
 * cascade, and past runs and their conversations stay, with `schedule_id` set null.
 */
export async function deleteSchedule(
  db: Db,
  ownerId: string,
  id: string,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx
      .update(scheduledRuns)
      .set({
        status: "cancelled",
        reason: "schedule_deleted",
        finishedAt: new Date(),
      })
      .where(
        and(
          eq(scheduledRuns.ownerId, ownerId),
          eq(scheduledRuns.scheduleId, id),
          eq(scheduledRuns.status, "queued"),
        ),
      );
    const deleted = await tx
      .delete(personaSchedules)
      .where(
        and(eq(personaSchedules.ownerId, ownerId), eq(personaSchedules.id, id)),
      )
      .returning({ id: personaSchedules.id });
    return deleted.length > 0;
  });
}

/**
 * Claims one scheduled time (R4, SR2). Returns the new run, or null when the time was
 * already claimed or the schedule isn't the owner's. The run number counts every row of
 * the schedule, so it's shown to the persona as "run N" (FR-036).
 */
export async function claimOccurrence(
  db: Db,
  ownerId: string,
  input: {
    scheduleId: string;
    scheduleName: string;
    personaId: string | null;
    /** 003: a room target. */
    roomId?: string | null;
    occurrence: string;
    scheduledFor: Date;
    status?: "queued" | "skipped";
    reason?: RunReason;
  },
): Promise<RunRow | null> {
  if (!(await getSchedule(db, ownerId, input.scheduleId))) return null;
  const [row] = await db
    .insert(scheduledRuns)
    .values({
      id: randomUUID(),
      ownerId,
      scheduleId: input.scheduleId,
      scheduleName: input.scheduleName,
      personaId: input.roomId ? null : input.personaId,
      roomId: input.roomId ?? null,
      occurrence: input.occurrence,
      runNumber: sql`(select coalesce(max(r.run_number), 0) + 1 from scheduled_runs r where r.schedule_id = ${input.scheduleId})`,
      status: input.status ?? "queued",
      reason: input.reason ?? null,
      scheduledFor: input.scheduledFor,
      finishedAt: input.status === "skipped" ? new Date() : null,
    })
    .onConflictDoNothing({
      target: [scheduledRuns.scheduleId, scheduledRuns.occurrence],
    })
    .returning();
  return row ?? null;
}

/** Moves `next_run_at` only if it still holds the value this tick read (R4). */
export async function advanceNextRun(
  db: Db,
  ownerId: string,
  scheduleId: string,
  expected: Date | null,
  next: Date | null,
): Promise<boolean> {
  const rows = await db
    .update(personaSchedules)
    .set({ nextRunAt: next, updatedAt: new Date() })
    .where(
      and(
        eq(personaSchedules.ownerId, ownerId),
        eq(personaSchedules.id, scheduleId),
        expected === null
          ? sql`${personaSchedules.nextRunAt} is null`
          : eq(personaSchedules.nextRunAt, expected),
      ),
    )
    .returning({ id: personaSchedules.id });
  return rows.length > 0;
}

/** queued → running, once, with a lease (R6, SR3). */
export async function startRun(
  db: Db,
  ownerId: string,
  runId: string,
  now: Date,
  leaseUntil: Date,
): Promise<boolean> {
  const rows = await db
    .update(scheduledRuns)
    .set({ status: "running", startedAt: now, leaseUntil })
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.id, runId),
        eq(scheduledRuns.status, "queued"),
      ),
    )
    .returning({ id: scheduledRuns.id });
  return rows.length > 0;
}

/** 003: a running scheduled room run's lease, set to cover its room run's time limit. */
export async function extendLease(
  db: Db,
  ownerId: string,
  runId: string,
  leaseUntil: Date,
): Promise<boolean> {
  const rows = await db
    .update(scheduledRuns)
    .set({ leaseUntil })
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.id, runId),
        eq(scheduledRuns.status, "running"),
      ),
    )
    .returning({ id: scheduledRuns.id });
  return rows.length > 0;
}

/** Links a run to the conversation it created, once: an existing link is never replaced. */
export async function attachConversation(
  db: Db,
  ownerId: string,
  runId: string,
  conversationId: string,
): Promise<boolean> {
  const rows = await db
    .update(scheduledRuns)
    .set({ conversationId })
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.id, runId),
        isNull(scheduledRuns.conversationId),
      ),
    )
    .returning({ id: scheduledRuns.id });
  return rows.length > 0;
}

/** running → awaiting_approval, with the approval deadline (R8). */
export async function setAwaitingApproval(
  db: Db,
  ownerId: string,
  runId: string,
  conversationId: string,
  deadline: Date,
): Promise<boolean> {
  const rows = await db
    .update(scheduledRuns)
    .set({
      status: "awaiting_approval",
      conversationId,
      approvalDeadline: deadline,
      leaseUntil: null,
    })
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.id, runId),
        eq(scheduledRuns.status, "running"),
        // The run keeps the conversation it was linked to (one run, one conversation).
        or(
          isNull(scheduledRuns.conversationId),
          eq(scheduledRuns.conversationId, conversationId),
        ),
      ),
    )
    .returning({ id: scheduledRuns.id });
  return rows.length > 0;
}

/**
 * 003: a scheduled room run follows its room run's approval pause. With a deadline:
 * running → awaiting_approval (no lease while it waits). Without: back to running, with
 * a fresh lease.
 */
export async function setRoomRunAwaiting(
  db: Db,
  ownerId: string,
  runId: string,
  wait: { deadline: Date } | { leaseUntil: Date },
): Promise<boolean> {
  const waiting = "deadline" in wait;
  const rows = await db
    .update(scheduledRuns)
    .set(
      waiting
        ? {
            status: "awaiting_approval",
            approvalDeadline: wait.deadline,
            leaseUntil: null,
          }
        : {
            status: "running",
            approvalDeadline: null,
            leaseUntil: wait.leaseUntil,
          },
    )
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.id, runId),
        isNotNull(scheduledRuns.roomId),
        eq(scheduledRuns.status, waiting ? "running" : "awaiting_approval"),
      ),
    )
    .returning({ id: scheduledRuns.id });
  return rows.length > 0;
}

/** Ends a run. Terminal states never change again (data-model state machine). */
export async function finishRun(
  db: Db,
  ownerId: string,
  runId: string,
  now: Date,
  outcome: {
    /** `skipped`: 003, a scheduled room time whose room turned out busy at start. */
    status: "completed" | "failed" | "expired" | "cancelled" | "skipped";
    reason?: RunReason;
    reasonDetail?: string | null;
  },
): Promise<boolean> {
  const rows = await db
    .update(scheduledRuns)
    .set({
      status: outcome.status,
      reason: outcome.reason ?? null,
      reasonDetail: outcome.reasonDetail ?? null,
      finishedAt: now,
      leaseUntil: null,
      approvalDeadline: null,
    })
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.id, runId),
        inArray(scheduledRuns.status, [...ACTIVE_STATUSES]),
      ),
    )
    .returning({ id: scheduledRuns.id });
  return rows.length > 0;
}

/**
 * The run before `runNumber` that actually started, for the next run's notes (012 FR-038).
 * Skipped runs never started, so they have no notes and are passed over.
 */
export async function previousStartedRun(
  db: Db,
  ownerId: string,
  scheduleId: string,
  runNumber: number,
) {
  const [row] = await db
    .select()
    .from(scheduledRuns)
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.scheduleId, scheduleId),
        lt(scheduledRuns.runNumber, runNumber),
        sql`${scheduledRuns.startedAt} is not null`,
      ),
    )
    .orderBy(desc(scheduledRuns.runNumber))
    .limit(1);
  return row ?? null;
}

/** `record_run_notes`: only while the run is going or waiting for the owner. */
export async function setRunNotes(
  db: Db,
  ownerId: string,
  runId: string,
  notes: { summary: string; nextNote: string | null },
): Promise<boolean> {
  const rows = await db
    .update(scheduledRuns)
    .set(notes)
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.id, runId),
        inArray(scheduledRuns.status, ["running", "awaiting_approval"]),
      ),
    )
    .returning({ id: scheduledRuns.id });
  return rows.length > 0;
}

/** A summary from the reply when the run recorded none (FR-037). */
export async function setRunSummaryIfEmpty(
  db: Db,
  ownerId: string,
  runId: string,
  summary: string,
) {
  await db
    .update(scheduledRuns)
    .set({ summary })
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.id, runId),
        isNull(scheduledRuns.summary),
      ),
    );
}

/**
 * The owner edits or clears a run's "next time" note (FR-038), only until a later run of
 * the same schedule has started: after that the note has already been used. One
 * conditional update, so a run starting at the same moment can't be missed.
 */
export async function updateNextNote(
  db: Db,
  ownerId: string,
  runId: string,
  nextNote: string | null,
): Promise<RunRow | "not_found" | "conflict"> {
  const [run] = await db
    .select()
    .from(scheduledRuns)
    .where(
      and(eq(scheduledRuns.ownerId, ownerId), eq(scheduledRuns.id, runId)),
    );
  if (!run) return "not_found";
  const rows = await db
    .update(scheduledRuns)
    .set({ nextNote })
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.id, runId),
        sql`not exists (select 1 from scheduled_runs later where later.schedule_id = ${scheduledRuns.scheduleId} and later.run_number > ${scheduledRuns.runNumber} and later.started_at is not null)`,
      ),
    )
    .returning();
  return rows[0] ?? "conflict";
}

/**
 * Runs `fn` in a transaction holding the schedule's run lock (#43): Run now and the tick
 * check for an active run and the daily limit, then claim, while holding it, so two starts
 * at once can't both pass the checks. READ COMMITTED, so the checks after the wait see the
 * run the other start claimed (account/isolation.ts).
 */
export async function withScheduleRunLock<T>(
  db: Db,
  ownerId: string,
  scheduleId: string,
  fn: (tx: Db) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`schedule_run:${ownerId}:${scheduleId}`}))`,
    );
    return fn(tx as unknown as Db);
  }, READ_COMMITTED);
}

/** The schedule's run that still holds it, if any (FR-013). */
export async function activeRunFor(
  db: Db,
  ownerId: string,
  scheduleId: string,
) {
  const [row] = await db
    .select()
    .from(scheduledRuns)
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.scheduleId, scheduleId),
        inArray(scheduledRuns.status, [...ACTIVE_STATUSES]),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** Runs of a schedule since a time that count toward its daily cap (skipped ones don't). */
export async function countRunsSince(
  db: Db,
  ownerId: string,
  scheduleId: string,
  since: Date,
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(scheduledRuns)
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.scheduleId, scheduleId),
        gte(scheduledRuns.scheduledFor, since),
        notInArray(scheduledRuns.status, ["skipped", "cancelled"]),
      ),
    );
  return row.n;
}

/** Running runs whose lease has passed: crashed or hung (SR3). */
export async function expiredLeases(db: Db, ownerId: string, now: Date) {
  return db
    .select()
    .from(scheduledRuns)
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.status, "running"),
        lt(scheduledRuns.leaseUntil, now),
      ),
    );
}

/** Waiting runs whose approval deadline has passed (R8). */
export async function pastApprovalDeadline(db: Db, ownerId: string, now: Date) {
  return db
    .select()
    .from(scheduledRuns)
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.status, "awaiting_approval"),
        lt(scheduledRuns.approvalDeadline, now),
      ),
    );
}

/** The run behind a conversation, if it is a run's conversation. */
export async function runForConversation(
  db: Db,
  ownerId: string,
  conversationId: string,
) {
  const [row] = await db
    .select()
    .from(scheduledRuns)
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.conversationId, conversationId),
      ),
    );
  return row ?? null;
}

/** How many runs are waiting for the owner (the sidebar count, FR-026). */
export async function countRunsAwaitingOwner(db: Db, ownerId: string) {
  const [row] = await db
    .select({ n: count() })
    .from(scheduledRuns)
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.status, "awaiting_approval"),
      ),
    );
  return row.n;
}

/** Recent runs, newest first (the inbox builds its groups on this). */
export async function listRuns(
  db: Db,
  ownerId: string,
  opts: {
    personaId?: string;
    /** 003: a room's scheduled runs. */
    roomId?: string;
    statuses?: RunStatus[];
    limit?: number;
  } = {},
) {
  return db
    .select()
    .from(scheduledRuns)
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        opts.personaId
          ? eq(scheduledRuns.personaId, opts.personaId)
          : undefined,
        opts.roomId ? eq(scheduledRuns.roomId, opts.roomId) : undefined,
        opts.statuses?.length
          ? inArray(scheduledRuns.status, opts.statuses)
          : undefined,
      ),
    )
    .orderBy(desc(scheduledRuns.scheduledFor))
    .limit(opts.limit ?? 50);
}

/** Replaces a schedule's pre-approvals (the service checks each tool first, FR-022). */
export async function setPreapprovals(
  db: Db,
  ownerId: string,
  scheduleId: string,
  items: { toolId: string; fingerprint: string }[],
): Promise<boolean> {
  if (!(await getSchedule(db, ownerId, scheduleId))) return false;
  await db.transaction(async (tx) => {
    await tx
      .delete(scheduleToolPreapprovals)
      .where(
        and(
          eq(scheduleToolPreapprovals.ownerId, ownerId),
          eq(scheduleToolPreapprovals.scheduleId, scheduleId),
        ),
      );
    if (items.length)
      await tx.insert(scheduleToolPreapprovals).values(
        items.map((i) => ({
          ownerId,
          scheduleId,
          toolId: i.toolId,
          fingerprint: i.fingerprint,
        })),
      );
  });
  return true;
}

export async function listPreapprovals(
  db: Db,
  ownerId: string,
  scheduleId: string,
) {
  return db
    .select()
    .from(scheduleToolPreapprovals)
    .where(
      and(
        eq(scheduleToolPreapprovals.ownerId, ownerId),
        eq(scheduleToolPreapprovals.scheduleId, scheduleId),
      ),
    );
}

/**
 * The pre-approvals that apply to a conversation (012 FR-021; SR5): found only through the
 * scheduled run that owns the conversation, then that run's schedule, and only while that
 * run is going or waiting for the owner. A normal chat has no run row, and a finished
 * run's conversation is a normal chat again (Grok review, defect 1), so both get none,
 * whatever the request says.
 */
export async function preapprovalsForConversation(
  db: Db,
  ownerId: string,
  conversationId: string,
) {
  return db
    .select({
      scheduleId: personaSchedules.id,
      scheduleName: personaSchedules.name,
      toolId: scheduleToolPreapprovals.toolId,
      fingerprint: scheduleToolPreapprovals.fingerprint,
    })
    .from(scheduledRuns)
    .innerJoin(
      personaSchedules,
      and(
        eq(personaSchedules.id, scheduledRuns.scheduleId),
        eq(personaSchedules.ownerId, ownerId),
        eq(personaSchedules.personaId, scheduledRuns.personaId),
      ),
    )
    .innerJoin(
      scheduleToolPreapprovals,
      and(
        eq(scheduleToolPreapprovals.scheduleId, personaSchedules.id),
        eq(scheduleToolPreapprovals.ownerId, ownerId),
      ),
    )
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.conversationId, conversationId),
        inArray(scheduledRuns.status, ["running", "awaiting_approval"]),
      ),
    );
}

/** Each schedule's pre-approved tools with their current state, for the DTO. */
export async function listPreapprovalDetails(
  db: Db,
  ownerId: string,
  scheduleIds: string[],
) {
  if (!scheduleIds.length) return [];
  return db
    .select({
      scheduleId: scheduleToolPreapprovals.scheduleId,
      granted: scheduleToolPreapprovals.fingerprint,
      tool: tools,
      source: toolSources,
    })
    .from(scheduleToolPreapprovals)
    .innerJoin(tools, eq(tools.id, scheduleToolPreapprovals.toolId))
    .innerJoin(toolSources, eq(toolSources.id, tools.toolSourceId))
    .where(
      and(
        eq(scheduleToolPreapprovals.ownerId, ownerId),
        eq(tools.ownerId, ownerId),
        inArray(scheduleToolPreapprovals.scheduleId, scheduleIds),
      ),
    )
    .orderBy(tools.name);
}

/**
 * A run by id, for the system paths only (the tick and the queue consumer act for the
 * deployment, not for a signed-in session). Owner-facing reads use the scoped queries.
 */
export async function getRunById(db: Db, runId: string) {
  const [row] = await db
    .select()
    .from(scheduledRuns)
    .where(eq(scheduledRuns.id, runId));
  return row ?? null;
}

/** A waiting run that gets a new card (after the owner answered one) gets a new deadline. */
export async function setApprovalDeadline(
  db: Db,
  ownerId: string,
  runId: string,
  deadline: Date,
): Promise<boolean> {
  const rows = await db
    .update(scheduledRuns)
    .set({ approvalDeadline: deadline })
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.id, runId),
        eq(scheduledRuns.status, "awaiting_approval"),
      ),
    )
    .returning({ id: scheduledRuns.id });
  return rows.length > 0;
}

// --- System queries for the tick (it acts for the deployment, across owners) ---

/** Enabled schedules whose next run time has come. */
export async function listDueSchedules(db: Db, now: Date, limit = 200) {
  return db
    .select()
    .from(personaSchedules)
    .where(
      and(
        eq(personaSchedules.enabled, true),
        lte(personaSchedules.nextRunAt, now),
      ),
    )
    .orderBy(personaSchedules.nextRunAt)
    .limit(limit);
}

/** Running runs whose lease has passed, across owners (SR3). */
export async function listExpiredLeasesAll(db: Db, now: Date) {
  return db
    .select()
    .from(scheduledRuns)
    .where(
      and(
        eq(scheduledRuns.status, "running"),
        lt(scheduledRuns.leaseUntil, now),
      ),
    );
}

/** Waiting runs past their approval deadline, across owners (R8). */
export async function listPastDeadlineAll(db: Db, now: Date) {
  return db
    .select()
    .from(scheduledRuns)
    .where(
      and(
        eq(scheduledRuns.status, "awaiting_approval"),
        lt(scheduledRuns.approvalDeadline, now),
      ),
    );
}

/** Queued runs, oldest first: claimed but not started (dispatch lost or still pending). */
export async function listQueuedRuns(db: Db, limit: number) {
  return db
    .select()
    .from(scheduledRuns)
    .where(eq(scheduledRuns.status, "queued"))
    .orderBy(scheduledRuns.createdAt)
    .limit(limit);
}

/** queued → skipped, with a reason (a claim that a limit turned down afterwards). */
export async function skipRun(
  db: Db,
  ownerId: string,
  runId: string,
  reason: RunReason,
  now: Date,
): Promise<boolean> {
  const rows = await db
    .update(scheduledRuns)
    .set({ status: "skipped", reason, finishedAt: now })
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.id, runId),
        eq(scheduledRuns.status, "queued"),
      ),
    )
    .returning({ id: scheduledRuns.id });
  return rows.length > 0;
}

/** 012 FR-034: a run's webhook delivery state. Never touches the run's own status. */
export async function setDeliveryState(
  db: Db,
  ownerId: string,
  runId: string,
  state: { status: RunRow["deliveryStatus"]; attempts: number },
) {
  await db
    .update(scheduledRuns)
    .set({ deliveryStatus: state.status, deliveryAttempts: state.attempts })
    .where(
      and(eq(scheduledRuns.ownerId, ownerId), eq(scheduledRuns.id, runId)),
    );
}

/**
 * Deliveries waiting for a retry (system path: the tick), oldest run first. Only rows that
 * can still be claimed (fewer than 3 retries), so a row left behind by a crash between the
 * claim and the result can't take a slot on every tick.
 */
export async function listPendingDeliveries(db: Db, limit: number) {
  return db
    .select()
    .from(scheduledRuns)
    .where(
      and(
        eq(scheduledRuns.deliveryStatus, "pending"),
        lt(scheduledRuns.deliveryAttempts, 3),
      ),
    )
    .orderBy(asc(scheduledRuns.createdAt), asc(scheduledRuns.id))
    .limit(limit);
}

/**
 * Claims one retry by moving the attempt count from the value read, so two overlapping
 * ticks can't both send it. Returns the run with its new count, or null.
 */
export async function claimDeliveryRetry(
  db: Db,
  runId: string,
  attempts: number,
) {
  const [row] = await db
    .update(scheduledRuns)
    .set({ deliveryAttempts: attempts + 1 })
    .where(
      and(
        eq(scheduledRuns.id, runId),
        eq(scheduledRuns.deliveryStatus, "pending"),
        eq(scheduledRuns.deliveryAttempts, attempts),
        lt(scheduledRuns.deliveryAttempts, 3),
      ),
    )
    .returning();
  return row ?? null;
}

/** True when a goal schedule has used all its runs (Grok review, defect 3). */
export function goalExhausted(s: {
  mode: string;
  maxRuns: number | null;
  runsCount: number;
}): boolean {
  return s.mode === "goal" && s.maxRuns !== null && s.runsCount >= s.maxRuns;
}

/** 012 FR-041: a run that starts counts toward a goal schedule's maximum (Run now too). */
export async function incrementRunsCount(
  db: Db,
  ownerId: string,
  scheduleId: string,
) {
  await db
    .update(personaSchedules)
    .set({ runsCount: sql`${personaSchedules.runsCount} + 1` })
    .where(
      and(
        eq(personaSchedules.ownerId, ownerId),
        eq(personaSchedules.id, scheduleId),
      ),
    );
}

/**
 * 012 FR-042, SR14: the persona reports its goal met (via `record_run_notes`). Only a goal
 * schedule without an outcome is disabled, with "met"; a recurring schedule ignores it.
 */
export async function markGoalMet(
  db: Db,
  ownerId: string,
  runId: string,
  now: Date,
): Promise<boolean> {
  const rows = await db
    .update(personaSchedules)
    .set({
      enabled: false,
      nextRunAt: null,
      goalOutcome: "met",
      updatedAt: now,
    })
    .where(
      and(
        eq(personaSchedules.ownerId, ownerId),
        eq(personaSchedules.mode, "goal"),
        isNull(personaSchedules.goalOutcome),
        sql`${personaSchedules.id} = (select r.schedule_id from scheduled_runs r where r.id = ${runId} and r.owner_id = ${ownerId} and r.status in ('running', 'awaiting_approval'))`,
      ),
    )
    .returning({ id: personaSchedules.id });
  return rows.length > 0;
}

/**
 * 012 FR-042: a goal schedule that has reached its end date ("ended") or used its maximum
 * runs ("max_runs") stops without another run.
 */
export async function endGoal(
  db: Db,
  ownerId: string,
  scheduleId: string,
  outcome: "ended" | "max_runs" = "ended",
) {
  await db
    .update(personaSchedules)
    .set({ enabled: false, nextRunAt: null, goalOutcome: outcome })
    .where(
      and(
        eq(personaSchedules.ownerId, ownerId),
        eq(personaSchedules.id, scheduleId),
        eq(personaSchedules.mode, "goal"),
        isNull(personaSchedules.goalOutcome),
      ),
    );
}

/** 012 FR-039: a persona's proposed schedule; nothing changes until the owner decides. */
export type ProposalRow = typeof scheduleProposals.$inferSelect;

/**
 * Inserts a proposal only if the persona made fewer than `limit` since `since` (FR-040).
 * The count and the insert run in one transaction under a per-persona advisory lock, so
 * two proposals made at once can't both slip past the limit (Grok review). Null when over.
 */
export async function insertScheduleProposalWithinLimit(
  db: Db,
  ownerId: string,
  input: {
    personaId: string;
    conversationId: string;
    messageId: string;
    action: "create" | "update";
    scheduleId: string | null;
    proposed: Record<string, unknown>;
  },
  opts: { limit: number; since: Date },
): Promise<ProposalRow | null> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`schedule_proposal:${ownerId}:${input.personaId}`}))`,
    );
    const [c] = await tx
      .select({ n: count() })
      .from(scheduleProposals)
      .where(
        and(
          eq(scheduleProposals.ownerId, ownerId),
          eq(scheduleProposals.personaId, input.personaId),
          gte(scheduleProposals.createdAt, opts.since),
        ),
      );
    if ((c?.n ?? 0) >= opts.limit) return null;
    const [row] = await tx
      .insert(scheduleProposals)
      .values({ id: randomUUID(), ownerId, ...input })
      .returning();
    return row;
  });
}

export async function getScheduleProposal(db: Db, ownerId: string, id: string) {
  const [row] = await db
    .select()
    .from(scheduleProposals)
    .where(
      and(eq(scheduleProposals.ownerId, ownerId), eq(scheduleProposals.id, id)),
    );
  return row ?? null;
}

/** Moves a proposal from one status to another; false if it wasn't in `from`. */
export async function moveScheduleProposal(
  db: Db,
  ownerId: string,
  id: string,
  from: ProposalRow["status"],
  to: ProposalRow["status"],
): Promise<boolean> {
  const rows = await db
    .update(scheduleProposals)
    .set({ status: to, decidedAt: to === "proposed" ? null : new Date() })
    .where(
      and(
        eq(scheduleProposals.ownerId, ownerId),
        eq(scheduleProposals.id, id),
        eq(scheduleProposals.status, from),
      ),
    )
    .returning({ id: scheduleProposals.id });
  return rows.length > 0;
}

/** 012 (T056): the conversations that belong to a scheduled run, for the "Scheduled" label. */
export async function scheduledConversationIds(
  db: Db,
  ownerId: string,
): Promise<Set<string>> {
  const rows = await db
    .select({ id: scheduledRuns.conversationId })
    .from(scheduledRuns)
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        sql`${scheduledRuns.conversationId} is not null`,
      ),
    );
  return new Set(rows.map((r) => r.id!));
}

/** The decided status of schedule proposals, so their cards show it after a reload. */
export async function scheduleProposalStatuses(
  db: Db,
  ownerId: string,
  ids: string[],
): Promise<Map<string, ProposalRow["status"]>> {
  if (!ids.length) return new Map();
  const rows = await db
    .select({ id: scheduleProposals.id, status: scheduleProposals.status })
    .from(scheduleProposals)
    .where(
      and(
        eq(scheduleProposals.ownerId, ownerId),
        inArray(scheduleProposals.id, ids),
      ),
    );
  return new Map(rows.map((r) => [r.id, r.status]));
}

/** Whether a run of this schedule after `runNumber` has started (its note was used). */
export async function laterRunStarted(
  db: Db,
  ownerId: string,
  scheduleId: string,
  runNumber: number,
): Promise<boolean> {
  const [row] = await db
    .select({ id: scheduledRuns.id })
    .from(scheduledRuns)
    .where(
      and(
        eq(scheduledRuns.ownerId, ownerId),
        eq(scheduledRuns.scheduleId, scheduleId),
        gt(scheduledRuns.runNumber, runNumber),
        sql`${scheduledRuns.startedAt} is not null`,
      ),
    )
    .limit(1);
  return !!row;
}
