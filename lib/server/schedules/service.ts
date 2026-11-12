import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client";
import type { ScheduleCadence } from "../db/schema";
import { fail, ok, type ActionResult } from "../actions/result";
import { consumeRateLimit, rateLimitMessage } from "../rate-limit";
import { getPersona } from "../repos/personas";
import {
  activeRunFor,
  claimOccurrence,
  countRunsAwaitingOwner,
  countRunsSince,
  deleteSchedule as deleteScheduleRow,
  getSchedule,
  insertSchedule,
  listRuns as listRunRows,
  listSchedules as listScheduleRows,
  updateScheduleRow,
  type RunRow,
  type ScheduleRow,
} from "../repos/schedules";
import {
  isValidCadence,
  isValidTimeZone,
  nextOccurrence,
  startOfLocalDay,
} from "./cadence";
import { now as clockNow } from "./clock";

/**
 * Schedule actions (012 contracts/schedules.md; FR-001 to FR-007). Server Actions in
 * `actions/schedules.ts` resolve the owner and call these. Every field is validated
 * here; a schedule can only target the owner's own persona (rooms come with R7).
 */
export type ScheduleDTO = {
  id: string;
  personaId: string;
  name: string;
  instructions: string;
  cadence: ScheduleCadence;
  timeZone: string;
  approvalDeadlineHours: number;
  maxRunsPerDay: number | null;
  enabled: boolean;
  pausedReason: "failures" | null;
  nextRunAt: string | null;
  mode: "recurring" | "goal";
  goalText: string | null;
  maxRuns: number | null;
  endsAt: string | null;
  runsCount: number;
  goalOutcome: "met" | "max_runs" | "ended" | null;
  /** Whether scheduled times can run on this deployment (CRON_SECRET set). Never the value. */
  schedulerConfigured: boolean;
};

export type RunDTO = {
  id: string;
  scheduleId: string | null;
  scheduleName: string;
  personaId: string;
  runNumber: number;
  status: RunRow["status"];
  reason: RunRow["reason"];
  reasonDetail: string | null;
  scheduledFor: string;
  startedAt: string | null;
  finishedAt: string | null;
  approvalDeadline: string | null;
  conversationId: string | null;
  summary: string | null;
  nextNote: string | null;
};

const iso = (d: Date | null) => d?.toISOString() ?? null;

export function schedulerConfigured(env = process.env): boolean {
  return (env.CRON_SECRET ?? "").trim().length >= 16;
}

export function toScheduleDTO(s: ScheduleRow): ScheduleDTO {
  return {
    id: s.id,
    personaId: s.personaId!,
    name: s.name,
    instructions: s.instructions,
    cadence: s.cadence,
    timeZone: s.timeZone,
    approvalDeadlineHours: s.approvalDeadlineHours,
    maxRunsPerDay: s.maxRunsPerDay,
    enabled: s.enabled,
    pausedReason: s.pausedReason,
    nextRunAt: iso(s.nextRunAt),
    mode: s.mode,
    goalText: s.goalText,
    maxRuns: s.maxRuns,
    endsAt: iso(s.endsAt),
    runsCount: s.runsCount,
    goalOutcome: s.goalOutcome,
    schedulerConfigured: schedulerConfigured(),
  };
}

export function toRunDTO(r: RunRow): RunDTO {
  return {
    id: r.id,
    scheduleId: r.scheduleId,
    scheduleName: r.scheduleName,
    personaId: r.personaId,
    runNumber: r.runNumber,
    status: r.status,
    reason: r.reason,
    reasonDetail: r.reasonDetail,
    scheduledFor: r.scheduledFor.toISOString(),
    startedAt: iso(r.startedAt),
    finishedAt: iso(r.finishedAt),
    approvalDeadline: iso(r.approvalDeadline),
    conversationId: r.conversationId,
    summary: r.summary,
    nextNote: r.nextNote,
  };
}

const fieldsSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    instructions: z.string().trim().min(1).max(4000),
    cadence: z.custom<ScheduleCadence>(isValidCadence, "Invalid cadence"),
    timeZone: z.string().refine(isValidTimeZone, "Unknown time zone"),
    approvalDeadlineHours: z.number().int().min(1).max(168).default(24),
    maxRunsPerDay: z.number().int().min(1).max(24).nullable().default(null),
    mode: z.enum(["recurring", "goal"]).default("recurring"),
    goalText: z.string().trim().min(1).max(2000).nullable().default(null),
    maxRuns: z.number().int().min(1).max(20).nullable().default(null),
    endsAt: z.coerce.date().nullable().default(null),
  })
  .refine((v) => v.mode === "recurring" || (v.goalText && v.maxRuns), {
    message: "Goal mode needs a goal and a maximum number of runs (1–20)",
  });

const createSchema = z
  .object({ personaId: z.string().min(1) })
  .and(fieldsSchema);
const updateSchema = z.object({ id: z.string().min(1) }).and(fieldsSchema);

type Opts = { now?: () => Date };

function invalid(error: z.ZodError) {
  return fail(
    "invalid_input",
    error.issues[0]?.message ?? "Invalid schedule",
    error.issues,
  );
}

async function nameTaken(
  db: Db,
  ownerId: string,
  personaId: string,
  name: string,
  exceptId?: string,
) {
  const rows = await listScheduleRows(db, ownerId, personaId);
  return rows.some(
    (r) => r.id !== exceptId && r.name.toLowerCase() === name.toLowerCase(),
  );
}

export async function createSchedule(
  db: Db,
  ownerId: string,
  input: unknown,
  opts: Opts = {},
): Promise<ActionResult<ScheduleDTO>> {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  if (!(await getPersona(db, ownerId, v.personaId)))
    return fail("not_found", "Persona not found");
  if (await nameTaken(db, ownerId, v.personaId, v.name))
    return fail(
      "invalid_input",
      "This persona already has a schedule with that name",
    );
  const now = (opts.now ?? clockNow)();
  const next = nextOccurrence(v.cadence, v.timeZone, now, now);
  if (!next) return fail("invalid_input", "That time has already passed");
  const row = await insertSchedule(db, ownerId, {
    ...v,
    nextRunAt: next,
    createdAt: now,
  });
  return ok(toScheduleDTO(row));
}

export async function updateSchedule(
  db: Db,
  ownerId: string,
  input: unknown,
  opts: Opts = {},
): Promise<ActionResult<ScheduleDTO>> {
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  const existing = await getSchedule(db, ownerId, v.id);
  if (!existing?.personaId) return fail("not_found", "Schedule not found");
  if (await nameTaken(db, ownerId, existing.personaId, v.name, v.id))
    return fail(
      "invalid_input",
      "This persona already has a schedule with that name",
    );
  const now = (opts.now ?? clockNow)();
  const next = nextOccurrence(v.cadence, v.timeZone, now, existing.createdAt);
  if (!next && v.cadence.kind === "once")
    return fail("invalid_input", "That time has already passed");
  const { id: _id, ...fields } = v;
  const row = await updateScheduleRow(db, ownerId, v.id, {
    ...fields,
    nextRunAt: next,
  });
  return row ? ok(toScheduleDTO(row)) : fail("not_found", "Schedule not found");
}

export async function setScheduleEnabled(
  db: Db,
  ownerId: string,
  input: unknown,
  opts: Opts = {},
): Promise<ActionResult<ScheduleDTO>> {
  const parsed = z
    .object({ id: z.string().min(1), enabled: z.boolean() })
    .safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const existing = await getSchedule(db, ownerId, parsed.data.id);
  if (!existing) return fail("not_found", "Schedule not found");
  const now = (opts.now ?? clockNow)();
  const row = await updateScheduleRow(
    db,
    ownerId,
    existing.id,
    parsed.data.enabled
      ? {
          enabled: true,
          pausedReason: null,
          consecutiveFailures: 0,
          nextRunAt: nextOccurrence(
            existing.cadence,
            existing.timeZone,
            now,
            existing.createdAt,
          ),
        }
      : { enabled: false },
  );
  return row ? ok(toScheduleDTO(row)) : fail("not_found", "Schedule not found");
}

export async function deleteSchedule(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = z.object({ id: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return (await deleteScheduleRow(db, ownerId, parsed.data.id))
    ? ok({ id: parsed.data.id })
    : fail("not_found", "Schedule not found");
}

export async function listSchedules(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<ScheduleDTO[]>> {
  const parsed = z.object({ personaId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!(await getPersona(db, ownerId, parsed.data.personaId)))
    return fail("not_found", "Persona not found");
  const rows = await listScheduleRows(db, ownerId, parsed.data.personaId);
  return ok(rows.map(toScheduleDTO));
}

/**
 * Run now (FR-006): a run at once, with the same limits as a scheduled time; the
 * schedule's next run time doesn't move. `dispatch` starts it (inline or queued).
 */
export async function runScheduleNow(
  db: Db,
  ownerId: string,
  input: unknown,
  opts: Opts & { dispatch?: (runId: string) => Promise<void> } = {},
): Promise<ActionResult<{ runId: string }>> {
  const parsed = z.object({ id: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const schedule = await getSchedule(db, ownerId, parsed.data.id);
  if (!schedule?.personaId) return fail("not_found", "Schedule not found");
  if (await activeRunFor(db, ownerId, schedule.id))
    return fail("conflict", "This schedule already has a run going");
  const now = (opts.now ?? clockNow)();
  if (
    schedule.maxRunsPerDay !== null &&
    (await countRunsSince(
      db,
      ownerId,
      schedule.id,
      startOfLocalDay(now, schedule.timeZone),
    )) >= schedule.maxRunsPerDay
  )
    return fail("limit_exceeded", "This schedule's daily limit was reached");
  const limited = await consumeRateLimit(db, ownerId, "scheduled_run");
  if (!limited.ok)
    return fail(
      "rate_limited",
      rateLimitMessage("scheduled_run", limited.retryAfterSeconds),
    );
  const run = await claimOccurrence(db, ownerId, {
    scheduleId: schedule.id,
    scheduleName: schedule.name,
    personaId: schedule.personaId,
    occurrence: `manual:${randomUUID()}`,
    scheduledFor: now,
  });
  if (!run) return fail("conflict", "This schedule already has a run going");
  const dispatch =
    opts.dispatch ?? (await import("../queue")).enqueueScheduledRun;
  await dispatch(run.id);
  return ok({ runId: run.id });
}

const runFilters = {
  needs_you: ["awaiting_approval"],
  problems: ["failed"],
  all: undefined,
} as const;

export async function listRuns(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<RunDTO[]>> {
  const parsed = z
    .object({
      filter: z.enum(["needs_you", "problems", "all"]).default("all"),
      personaId: z.string().min(1).optional(),
    })
    .safeParse(input ?? {});
  if (!parsed.success) return invalid(parsed.error);
  const statuses = runFilters[parsed.data.filter];
  const rows = await listRunRows(db, ownerId, {
    personaId: parsed.data.personaId,
    statuses: statuses ? [...statuses] : undefined,
  });
  return ok(rows.map(toRunDTO));
}

export async function countRunsNeedingOwner(
  db: Db,
  ownerId: string,
): Promise<ActionResult<{ count: number }>> {
  return ok({ count: await countRunsAwaitingOwner(db, ownerId) });
}
