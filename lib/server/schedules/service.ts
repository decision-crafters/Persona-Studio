import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client";
import type { ScheduleCadence } from "../db/schema";
import { fail, ok, type ActionResult } from "../actions/result";
import { consumeRateLimit, rateLimitMessage } from "../rate-limit";
import {
  isExposed,
  preapprovalApplies,
  SCHEDULE_PREAPPROVAL_REVIEWED,
  type PolicyTool,
} from "../mcp/policy";
import { encryptSecret } from "../crypto";
import { checkToolSourceUrl } from "../mcp/client";
import type { Resolver } from "../ssrf";
import { getPersona } from "../repos/personas";
import { listPersonaTools } from "../repos/tools";
import {
  activeRunFor,
  claimOccurrence,
  countRunsAwaitingOwner,
  countRunsSince,
  deleteSchedule as deleteScheduleRow,
  getSchedule,
  goalExhausted,
  insertSchedule,
  listPreapprovalDetails,
  listRuns as listRunRows,
  laterRunStarted,
  listRoomSchedules as listRoomScheduleRows,
  listSchedules as listScheduleRows,
  runForConversation,
  setPreapprovals,
  updateNextNote,
  updateScheduleRow,
  withScheduleRunLock,
  type RunRow,
  type ScheduleRow,
} from "../repos/schedules";
import {
  cadenceError,
  isValidCadence,
  isValidTimeZone,
  nextOccurrence,
  startOfLocalDay,
} from "./cadence";
import { now as clockNow } from "./clock";
import { getRoomRow } from "../repos/rooms";
import { roomsEnabled } from "../rooms/service";
import {
  DEFAULT_RUN_LIMITS,
  parseRunLimits,
  type RunLimits,
} from "../rooms/runs/limits";
import { DELIVERY_EVENTS, postWebhook, webhookOf } from "./delivery";

/**
 * Schedule actions (012 contracts/schedules.md; FR-001 to FR-007). Server Actions in
 * `actions/schedules.ts` resolve the owner and call these. Every field is validated
 * here; a schedule can only target the owner's own persona (rooms come with R7).
 */
export type ScheduleDTO = {
  id: string;
  /** The persona target; null for a room target (003). */
  personaId: string | null;
  /** 003: the room target (null once its room is deleted), with its run limits. */
  roomId: string | null;
  targetKind: "persona" | "room";
  roomRunLimits: RunLimits | null;
  name: string;
  instructions: string;
  cadence: ScheduleCadence;
  timeZone: string;
  approvalDeadlineHours: number;
  maxRunsPerDay: number | null;
  enabled: boolean;
  pausedReason: "failures" | "target_missing" | "rooms_off" | null;
  nextRunAt: string | null;
  mode: "recurring" | "goal";
  goalText: string | null;
  maxRuns: number | null;
  endsAt: string | null;
  runsCount: number;
  goalOutcome: "met" | "max_runs" | "ended" | null;
  /**
   * Read tools pre-approved for this schedule's runs (FR-021). `needs_review` when the
   * pre-approval no longer applies: the tool changed, isn't read or enabled any more, or
   * the pre-approval review hasn't passed.
   */
  preapprovals: {
    toolId: string;
    toolName: string;
    sourceName: string;
    state: "active" | "needs_review";
  }[];
  /** 012 FR-033: where results go. Only the host is ever shown, never the path or secret. */
  webhook: {
    host: string;
    events: string[];
    content: "link" | "summary";
  } | null;
  /** Whether scheduled times can run on this deployment (CRON_SECRET set). Never the value. */
  schedulerConfigured: boolean;
};

export type RunDTO = {
  id: string;
  scheduleId: string | null;
  scheduleName: string;
  /** Null for a room target (003). */
  personaId: string | null;
  /** 003: the room target. */
  roomId: string | null;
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

function webhookSummary(s: ScheduleRow): ScheduleDTO["webhook"] {
  try {
    const hook = webhookOf(s);
    return hook
      ? {
          host: new URL(hook.url).host,
          events: hook.events,
          content: hook.content,
        }
      : null;
  } catch {
    // Unreadable with the configured keys: still say a webhook is set, never its value.
    return {
      host: "unavailable",
      events: s.deliveryEvents,
      content: s.deliveryContent,
    };
  }
}

/**
 * What the Schedules tab needs to know about this deployment (never a secret's value):
 * whether scheduled times can run, and whether pre-approving tools has passed its review.
 */
export function scheduleSettings(): ActionResult<{
  schedulerConfigured: boolean;
  preapprovalReviewed: boolean;
}> {
  return ok({
    schedulerConfigured: schedulerConfigured(),
    preapprovalReviewed: SCHEDULE_PREAPPROVAL_REVIEWED,
  });
}

export function toScheduleDTO(
  s: ScheduleRow,
  preapprovals: ScheduleDTO["preapprovals"] = [],
): ScheduleDTO {
  return {
    id: s.id,
    personaId: s.personaId,
    roomId: s.roomId,
    targetKind: s.targetKind,
    roomRunLimits:
      s.targetKind === "room" ? (s.roomRunLimits ?? DEFAULT_RUN_LIMITS) : null,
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
    preapprovals,
    webhook: webhookSummary(s),
    schedulerConfigured: schedulerConfigured(),
  };
}

const policyOf = (r: {
  tool: {
    kind: PolicyTool["kind"];
    permission: PolicyTool["permission"];
    drifted: boolean;
  };
  source: { enabled: boolean };
}): PolicyTool => ({
  kind: r.tool.kind,
  permission: r.tool.permission,
  drifted: r.tool.drifted,
  sourceEnabled: r.source.enabled,
});

/** DTOs with each schedule's pre-approved tools and whether they still apply. */
async function scheduleDTOs(
  db: Db,
  ownerId: string,
  rows: ScheduleRow[],
): Promise<ScheduleDTO[]> {
  const details = await listPreapprovalDetails(
    db,
    ownerId,
    rows.map((r) => r.id),
  );
  return rows.map((row) =>
    toScheduleDTO(
      row,
      details
        .filter((d) => d.scheduleId === row.id)
        .map((d) => ({
          toolId: d.tool.id,
          toolName: d.tool.name,
          sourceName: d.source.name,
          state: preapprovalApplies(
            policyOf(d),
            {
              scheduleName: row.name,
              grantedFingerprint: d.granted,
              // No fingerprint means not reviewable: the comparison below fails.
              currentFingerprint: d.tool.fingerprint ?? "",
            },
            SCHEDULE_PREAPPROVAL_REVIEWED,
          )
            ? ("active" as const)
            : ("needs_review" as const),
        })),
    ),
  );
}

const scheduleDTO = async (db: Db, ownerId: string, row: ScheduleRow) =>
  (await scheduleDTOs(db, ownerId, [row]))[0];

export function toRunDTO(r: RunRow): RunDTO {
  return {
    id: r.id,
    scheduleId: r.scheduleId,
    scheduleName: r.scheduleName,
    personaId: r.personaId,
    roomId: r.roomId,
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

/** A schedule's settings (shared with persona proposals, which use them strictly). */
export const scheduleFieldShape = {
  name: z.string().trim().min(1).max(80),
  instructions: z.string().trim().min(1).max(4000),
  cadence: z.custom<ScheduleCadence>(isValidCadence, {
    error: (issue) => cadenceError(issue.input),
  }),
  timeZone: z.string().refine(isValidTimeZone, "Unknown time zone"),
  approvalDeadlineHours: z.number().int().min(1).max(168).default(24),
  maxRunsPerDay: z.number().int().min(1).max(24).nullable().default(null),
  mode: z.enum(["recurring", "goal"]).default("recurring"),
  goalText: z.string().trim().min(1).max(2000).nullable().default(null),
  maxRuns: z.number().int().min(1).max(20).nullable().default(null),
  endsAt: z.coerce.date().nullable().default(null),
};

export const goalModeRule = [
  (v: { mode: string; goalText: string | null; maxRuns: number | null }) =>
    v.mode === "recurring" || !!(v.goalText && v.maxRuns),
  { message: "Goal mode needs a goal and a maximum number of runs (1–20)" },
] as const;

const fieldsSchema = z.object(scheduleFieldShape).refine(...goalModeRule);

/** FR-041: a goal's end date, when given, must still be ahead. */
function endsAtError(
  v: { mode: string; endsAt: Date | null },
  now: Date,
): string | null {
  return v.mode === "goal" && v.endsAt && v.endsAt <= now
    ? "The end date must be in the future"
    : null;
}

const createSchema = z
  .object({ personaId: z.string().min(1) })
  .and(fieldsSchema);
/** 003 US4: a room target. Its instructions are the run's goal (1–1,000), recurring only. */
const createRoomSchema = z
  .object({
    roomId: z.string().min(1),
    roomRunLimits: z.unknown().optional(),
  })
  .and(fieldsSchema)
  .refine((v) => v.instructions.length <= 1000, {
    message: "A room's goal is at most 1,000 characters",
  })
  .refine((v) => v.mode === "recurring", {
    message: "A room schedule repeats; goal mode is for personas",
  });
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
  target: string | { roomId: string },
  name: string,
  exceptId?: string,
) {
  const rows =
    typeof target === "string"
      ? await listScheduleRows(db, ownerId, target)
      : await listRoomScheduleRows(db, ownerId, target.roomId);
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
  if (input && typeof input === "object" && "roomId" in input)
    return createRoomSchedule(db, ownerId, input, opts);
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
  const late = endsAtError(v, now);
  if (late) return fail("invalid_input", late);
  const next = nextOccurrence(v.cadence, v.timeZone, now, now);
  if (!next) return fail("invalid_input", "That time has already passed");
  const row = await insertSchedule(db, ownerId, {
    ...v,
    nextRunAt: next,
    createdAt: now,
  });
  return ok(toScheduleDTO(row));
}

/** 003 US4: a schedule that starts a run on one of the owner's rooms. */
async function createRoomSchedule(
  db: Db,
  ownerId: string,
  input: unknown,
  opts: Opts,
): Promise<ActionResult<ScheduleDTO>> {
  const parsed = createRoomSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { roomRunLimits: rawLimits, ...v } = parsed.data;
  if (
    !(await roomsEnabled(db, ownerId)) ||
    !(await getRoomRow(db, ownerId, v.roomId))
  )
    return fail("not_found", "Room not found");
  const limits = parseRunLimits(rawLimits);
  if (!limits.ok) return fail("invalid_input", limits.message);
  if (await nameTaken(db, ownerId, { roomId: v.roomId }, v.name))
    return fail(
      "invalid_input",
      "This room already has a schedule with that name",
    );
  const now = (opts.now ?? clockNow)();
  const next = nextOccurrence(v.cadence, v.timeZone, now, now);
  if (!next) return fail("invalid_input", "That time has already passed");
  const row = await insertSchedule(db, ownerId, {
    ...v,
    personaId: null,
    roomId: v.roomId,
    roomRunLimits: limits.limits,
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
  const target = existing?.personaId
    ? existing.personaId
    : existing?.roomId
      ? { roomId: existing.roomId }
      : null;
  if (!existing || !target) return fail("not_found", "Schedule not found");
  let roomRunLimits: RunLimits | undefined;
  if (typeof target !== "string") {
    const limits = parseRunLimits(
      (input as { roomRunLimits?: unknown }).roomRunLimits ??
        existing.roomRunLimits,
    );
    if (!limits.ok) return fail("invalid_input", limits.message);
    roomRunLimits = limits.limits;
    if (v.instructions.length > 1000)
      return fail("invalid_input", "A room's goal is at most 1,000 characters");
    if (v.mode !== "recurring")
      return fail(
        "invalid_input",
        "A room schedule repeats; goal mode is for personas",
      );
  }
  if (await nameTaken(db, ownerId, target, v.name, v.id))
    return fail(
      "invalid_input",
      typeof target === "string"
        ? "This persona already has a schedule with that name"
        : "This room already has a schedule with that name",
    );
  const now = (opts.now ?? clockNow)();
  const late = endsAtError(v, now);
  if (late) return fail("invalid_input", late);
  const next = nextOccurrence(v.cadence, v.timeZone, now, existing.createdAt);
  if (!next && v.cadence.kind === "once")
    return fail("invalid_input", "That time has already passed");
  const { id: _id, ...fields } = v;
  const row = await updateScheduleRow(db, ownerId, v.id, {
    ...fields,
    ...(roomRunLimits ? { roomRunLimits } : {}),
    nextRunAt: next,
  });
  return row
    ? ok(await scheduleDTO(db, ownerId, row))
    : fail("not_found", "Schedule not found");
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
  if (parsed.data.enabled && goalExhausted(existing))
    return fail(
      "limit_exceeded",
      `This goal used all ${existing.maxRuns} of its runs. Raise its maximum runs to run it again.`,
    );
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
          // FR-042: re-enabling a finished goal clears its outcome; the run count stays.
          goalOutcome: null,
          nextRunAt: nextOccurrence(
            existing.cadence,
            existing.timeZone,
            now,
            existing.createdAt,
          ),
        }
      : { enabled: false },
  );
  return row
    ? ok(await scheduleDTO(db, ownerId, row))
    : fail("not_found", "Schedule not found");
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
  const room = z.object({ roomId: z.string().min(1) }).safeParse(input);
  if (room.success) {
    // 003 US4: a room's schedules.
    if (
      !(await roomsEnabled(db, ownerId)) ||
      !(await getRoomRow(db, ownerId, room.data.roomId))
    )
      return fail("not_found", "Room not found");
    const rows = await listRoomScheduleRows(db, ownerId, room.data.roomId);
    return ok(await scheduleDTOs(db, ownerId, rows));
  }
  const parsed = z.object({ personaId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!(await getPersona(db, ownerId, parsed.data.personaId)))
    return fail("not_found", "Persona not found");
  const rows = await listScheduleRows(db, ownerId, parsed.data.personaId);
  return ok(await scheduleDTOs(db, ownerId, rows));
}

/**
 * Pre-approve read tools for one schedule's runs (012 FR-021, FR-022; SR5). Only the
 * schedule's persona's enabled, unchanged read tools; the stored fingerprint is the
 * definition the owner approved. Off (`forbidden`) until the owner's recorded review
 * passes, except clearing them, which only removes permission.
 */
export async function setSchedulePreapprovals(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<ScheduleDTO>> {
  const parsed = z
    .object({
      id: z.string().min(1),
      toolIds: z.array(z.string().min(1)).max(50),
    })
    .safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const toolIds = [...new Set(parsed.data.toolIds)];
  if (toolIds.length && !SCHEDULE_PREAPPROVAL_REVIEWED)
    return fail(
      "forbidden",
      "Pre-approving tools isn't available until its review passes.",
    );
  const schedule = await getSchedule(db, ownerId, parsed.data.id);
  if (!schedule?.personaId) return fail("not_found", "Schedule not found");
  const personaTools = await listPersonaTools(db, ownerId, schedule.personaId);
  const items: { toolId: string; fingerprint: string }[] = [];
  for (const id of toolIds) {
    const r = personaTools.find((t) => t.tool.id === id);
    if (
      !r ||
      r.tool.kind !== "read" ||
      !r.tool.fingerprint ||
      !isExposed(policyOf(r))
    )
      return fail(
        "invalid_input",
        "Only this persona's enabled read tools can be pre-approved.",
      );
    items.push({ toolId: id, fingerprint: r.tool.fingerprint });
  }
  await setPreapprovals(db, ownerId, schedule.id, items);
  return ok(await scheduleDTO(db, ownerId, schedule));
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
  if (!schedule?.personaId && !schedule?.roomId)
    return fail("not_found", "Schedule not found");
  // A finished goal doesn't run again until the owner re-enables it (Grok review).
  if (goalExhausted(schedule))
    return fail(
      "limit_exceeded",
      `This goal has used all ${schedule.maxRuns} of its runs. Raise its maximum runs to run it again.`,
    );
  if (schedule.goalOutcome)
    return fail(
      "limit_exceeded",
      "This goal has finished. Re-enable it to run it again.",
    );
  const now = (opts.now ?? clockNow)();
  // #43: checked and claimed under the schedule's run lock, so presses at once can't
  // all pass the checks.
  const claimed = await withScheduleRunLock(
    db,
    ownerId,
    schedule.id,
    async (tx): Promise<ActionResult<RunRow>> => {
      if (await activeRunFor(tx, ownerId, schedule.id))
        return fail("conflict", "This schedule already has a run going");
      if (
        schedule.maxRunsPerDay !== null &&
        (await countRunsSince(
          tx,
          ownerId,
          schedule.id,
          startOfLocalDay(now, schedule.timeZone),
        )) >= schedule.maxRunsPerDay
      )
        return fail(
          "limit_exceeded",
          "This schedule's daily limit was reached",
        );
      const limited = await consumeRateLimit(tx, ownerId, "scheduled_run");
      if (!limited.ok)
        return fail(
          "rate_limited",
          rateLimitMessage("scheduled_run", limited.retryAfterSeconds),
        );
      const run = await claimOccurrence(tx, ownerId, {
        scheduleId: schedule.id,
        scheduleName: schedule.name,
        personaId: schedule.personaId,
        roomId: schedule.roomId,
        occurrence: `manual:${randomUUID()}`,
        scheduledFor: now,
      });
      if (!run)
        return fail("conflict", "This schedule already has a run going");
      return ok(run);
    },
  );
  if (!claimed.ok) return claimed;
  const run = claimed.data;
  const dispatch =
    opts.dispatch ?? (await import("../queue")).enqueueScheduledRun;
  await dispatch(run.id);
  return ok({ runId: run.id });
}

/**
 * The owner edits or clears a run's note for next time (012 FR-038), until the next run
 * starts. After that the note has been used, so the edit is a `conflict`.
 */
export async function updateRunNote(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<RunDTO>> {
  const parsed = z
    .object({
      runId: z.string().min(1),
      nextNote: z.string().trim().max(1000).nullable(),
    })
    .safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const note = parsed.data.nextNote || null;
  const outcome = await updateNextNote(db, ownerId, parsed.data.runId, note);
  if (outcome === "not_found") return fail("not_found", "Run not found");
  if (outcome === "conflict")
    return fail(
      "conflict",
      "The next run has already started, so this note was already used.",
    );
  return ok(toRunDTO(outcome));
}

type WebhookOpts = {
  env?: Record<string, string | undefined>;
  resolve?: Resolver;
};

/**
 * Sends a schedule's results to a webhook (012 FR-032, FR-033; SR11). Public https only
 * (the same address rules as tool sources), stored encrypted. Returns a new signing secret,
 * shown this once; setting the webhook again replaces it.
 */
export async function setScheduleWebhook(
  db: Db,
  ownerId: string,
  input: unknown,
  opts: WebhookOpts = {},
): Promise<ActionResult<{ schedule: ScheduleDTO; signingSecret: string }>> {
  const parsed = z
    .object({
      id: z.string().min(1),
      url: z.string().trim().min(1).max(2000),
      events: z.array(z.enum(DELIVERY_EVENTS)).min(1).max(3),
      content: z.enum(["link", "summary"]).default("link"),
    })
    .safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const schedule = await getSchedule(db, ownerId, parsed.data.id);
  if (!schedule) return fail("not_found", "Schedule not found");
  try {
    await checkToolSourceUrl(parsed.data.url, opts);
  } catch {
    return fail(
      "invalid_input",
      "Webhooks need an https address on the public internet, with no credentials in it.",
    );
  }
  const signingSecret = `whsec_${randomBytes(32).toString("base64url")}`;
  const row = await updateScheduleRow(db, ownerId, schedule.id, {
    deliveryUrlCiphertext: encryptSecret(parsed.data.url),
    deliverySecretCiphertext: encryptSecret(signingSecret),
    deliveryEvents: [...new Set(parsed.data.events)],
    deliveryContent: parsed.data.content,
  });
  if (!row) return fail("not_found", "Schedule not found");
  return ok({ schedule: await scheduleDTO(db, ownerId, row), signingSecret });
}

export async function removeScheduleWebhook(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<ScheduleDTO>> {
  const parsed = z.object({ id: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const row = await updateScheduleRow(db, ownerId, parsed.data.id, {
    deliveryUrlCiphertext: null,
    deliverySecretCiphertext: null,
    deliveryEvents: [],
    deliveryContent: "link",
  });
  return row
    ? ok(await scheduleDTO(db, ownerId, row))
    : fail("not_found", "Schedule not found");
}

/** Sends a signed `test` event (rate-limited: it reaches an outside address). */
export async function testScheduleWebhook(
  db: Db,
  ownerId: string,
  input: unknown,
  opts: WebhookOpts = {},
): Promise<ActionResult<{ delivered: boolean }>> {
  const parsed = z.object({ id: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const schedule = await getSchedule(db, ownerId, parsed.data.id);
  if (!schedule) return fail("not_found", "Schedule not found");
  const hook = webhookOf(schedule);
  if (!hook) return fail("invalid_input", "This schedule has no webhook.");
  const limited = await consumeRateLimit(db, ownerId, "webhook_test");
  if (!limited.ok)
    return fail(
      "limit_exceeded",
      rateLimitMessage("webhook_test", limited.retryAfterSeconds),
    );
  const persona = schedule.personaId
    ? await getPersona(db, ownerId, schedule.personaId)
    : null;
  const name = persona?.name ?? "Persona";
  const test = JSON.stringify({
    event: "test",
    persona: name,
    schedule: schedule.name,
    status: null,
    reason: null,
    deadline: null,
    runUrl: null,
    at: new Date().toISOString(),
    text: `${name} · ${schedule.name}: test message from Persona Studio`,
  });
  return ok({
    delivered: await postWebhook(hook.url, hook.secret, test, opts),
  });
}

/**
 * 012 (T056, T083): what a run conversation's banner shows. Null for a conversation that
 * isn't a scheduled run's. Never more than the run's own row and its schedule's limits.
 */
export async function runForConversationView(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<
  ActionResult<{
    run: RunDTO;
    maxRuns: number | null;
    noteEditable: boolean;
  } | null>
> {
  const parsed = z
    .object({ conversationId: z.string().min(1) })
    .safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const run = await runForConversation(db, ownerId, parsed.data.conversationId);
  if (!run) return ok(null);
  const schedule = run.scheduleId
    ? await getSchedule(db, ownerId, run.scheduleId)
    : null;
  return ok({
    run: toRunDTO(run),
    maxRuns: schedule?.mode === "goal" ? schedule.maxRuns : null,
    // The note feeds the next run; once that has started it can't change (FR-038).
    noteEditable:
      !!run.scheduleId &&
      !(await laterRunStarted(db, ownerId, run.scheduleId, run.runNumber)),
  });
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
      roomId: z.string().min(1).optional(),
    })
    .safeParse(input ?? {});
  if (!parsed.success) return invalid(parsed.error);
  const statuses = runFilters[parsed.data.filter];
  const rows = await listRunRows(db, ownerId, {
    personaId: parsed.data.personaId,
    roomId: parsed.data.roomId,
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
