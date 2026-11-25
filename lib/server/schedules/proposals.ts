import "server-only";
import { tool } from "ai";
import { z } from "zod";
import type { Db } from "../db/client";
import type { ScheduleProposalPartData } from "@/lib/chat/types";
import { fail, ok, type ActionResult } from "../actions/result";
import { ToolCallError } from "../chat/tools";
import { PROPOSE_SCHEDULE_TOOL } from "../mcp/policy";
import { consumeRateLimit, rateLimitMessage } from "../rate-limit";
import {
  getSchedule,
  getScheduleProposal,
  insertScheduleProposalWithinLimit,
  moveScheduleProposal,
  type ScheduleRow,
} from "../repos/schedules";
import { nextOccurrence } from "./cadence";
import { now as clockNow } from "./clock";
import {
  createSchedule,
  goalModeRule,
  scheduleFieldShape,
  updateSchedule,
  type ScheduleDTO,
} from "./service";

/**
 * Schedules a persona proposes (012 FR-039, FR-040; threat-model SR13).
 *
 * `propose_schedule` only writes a `proposed` row and a proposal card: nothing is created
 * or changed until the owner accepts it, so the tool needs no approval card (the
 * `propose_memory` pattern, C-12). A proposal carries a schedule's settings only, never
 * pre-approved tools or a webhook (strict validation refuses any other field), can only
 * change this persona's own schedules, and is limited to 5 per persona a day plus a
 * per-owner backstop. Accepting runs the normal schedule validation.
 */
export const PROPOSALS_PER_PERSONA_PER_DAY = 5;
const DAY_MS = 86_400_000;

/** What the model sees: plain JSON Schema (no custom refinements). */
const cadenceInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("every_hours"), hours: z.number().int() }),
  z.object({ kind: z.literal("daily"), at: z.string() }),
  z.object({ kind: z.literal("weekdays"), at: z.string() }),
  z.object({
    kind: z.literal("weekly"),
    days: z.array(z.number().int()).describe("0 = Sunday … 6 = Saturday"),
    at: z.string(),
  }),
  z.object({
    kind: z.literal("once"),
    at: z.string().describe("Local date and time, YYYY-MM-DDTHH:MM"),
  }),
]);

/**
 * The model-facing schema. Strict, so extra fields (pre-approved tools, a webhook, the
 * owner's limits) fail the call in the chat path too, not just when `execute` is called
 * directly (Grok review). Every setting is optional here: a create must send the four
 * basics, and an update sends only what it changes. Models often send `null` for settings
 * they don't use, so every optional setting also accepts `null`, which means "not set"
 * (#223): the provider checks this schema before `execute` runs.
 */
export const proposeScheduleInput = z
  .object({
    action: z.enum(["create", "update"]),
    scheduleId: z
      .string()
      .nullable()
      .optional()
      .describe("For an update: the id of one of your own schedules."),
    name: z
      .string()
      .nullable()
      .optional()
      .describe("Short name, up to 80 characters (required to create)."),
    instructions: z
      .string()
      .nullable()
      .optional()
      .describe("What you should do on each run (required to create)."),
    cadence: cadenceInput
      .nullable()
      .optional()
      .describe("Times are HH:MM in the time zone (required to create)."),
    timeZone: z
      .string()
      .nullable()
      .optional()
      .describe("IANA time zone, e.g. Europe/London (required to create)."),
    mode: z.enum(["recurring", "goal"]).nullable().optional(),
    goalText: z.string().nullable().optional(),
    maxRuns: z
      .number()
      .int()
      .nullable()
      .optional()
      .describe("Goal mode: 1–20."),
    endsAt: z
      .string()
      .nullable()
      .optional()
      .describe("Goal mode: optional ISO end date."),
  })
  .strict();

/**
 * The real checks: the schedule rules, and nothing but a schedule's settings. The approval
 * deadline and daily cap are the owner's alone: a proposal can't set them (the owner can,
 * in the edits), so an update keeps the owner's values.
 */
const {
  approvalDeadlineHours: _deadline,
  maxRunsPerDay: _cap,
  ...proposableShape
} = scheduleFieldShape;
const createSchema = z
  .object({ action: z.literal("create"), ...proposableShape })
  .strict()
  .refine(...goalModeRule);
/** An update names only what it changes; nothing it leaves out gets a default. */
const updateSchema = z
  .object({
    action: z.literal("update"),
    scheduleId: z.string().min(1),
    name: scheduleFieldShape.name.optional(),
    instructions: scheduleFieldShape.instructions.optional(),
    cadence: scheduleFieldShape.cadence.optional(),
    timeZone: scheduleFieldShape.timeZone.optional(),
    mode: z.enum(["recurring", "goal"]).optional(),
    goalText: z.string().trim().min(1).max(2000).nullable().optional(),
    maxRuns: z.number().int().min(1).max(20).nullable().optional(),
    endsAt: z.coerce.date().nullable().optional(),
  })
  .strict();

const editsSchema = z.object(scheduleFieldShape).partial().strict();

const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;

/** A schedule's current settings, as the card's "before" and as the base of an update. */
function currentSettings(s: ScheduleRow) {
  return {
    name: s.name,
    instructions: s.instructions,
    cadence: s.cadence,
    timeZone: s.timeZone,
    mode: s.mode,
    goalText: s.goalText,
    maxRuns: s.maxRuns,
    endsAt: iso(s.endsAt),
  };
}

function storable(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(fields)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v]),
  );
}

export function createScheduleProposalTool(
  db: Db,
  ownerId: string,
  ctx: { personaId: string; conversationId: string; messageId: string },
) {
  const proposals = new Map<string, ScheduleProposalPartData>();
  const proposeSchedule = tool({
    description:
      "Propose a schedule for yourself (a new one, or a change to one of yours), for example to check something again later. For a change, send only the settings that change. The owner sees the exact settings on a card and decides; nothing runs until they accept.",
    inputSchema: proposeScheduleInput,
    execute: async (raw, { toolCallId }) => {
      // #223: `null` means "not set", as if the setting were left out.
      const input = Object.fromEntries(
        Object.entries(raw).filter(([, v]) => v !== null),
      );
      const action = (input as { action?: unknown }).action;
      const parsed =
        action === "update"
          ? updateSchema.safeParse(input)
          : createSchema.safeParse(input);
      if (!parsed.success)
        throw new ToolCallError(
          parsed.error.issues[0]?.message ?? "Invalid schedule proposal.",
        );
      const now = clockNow();
      let proposed: Record<string, unknown>;
      let current: Record<string, unknown> | undefined;
      let scheduleId: string | null = null;
      if (parsed.data.action === "update") {
        const { action: _a, scheduleId: id, ...sent } = parsed.data;
        const s = await getSchedule(db, ownerId, id);
        if (!s || s.personaId !== ctx.personaId)
          throw new ToolCallError(
            "That schedule isn't one of this persona's schedules.",
          );
        proposed = storable(sent);
        if (!Object.keys(proposed).length)
          throw new ToolCallError("Say which settings should change.");
        current = currentSettings(s);
        scheduleId = s.id;
        // Check the schedule as it would be after the change.
        const pick = <K extends keyof typeof sent>(k: K, fallback: unknown) =>
          sent[k] !== undefined ? sent[k] : fallback;
        const after = {
          mode: pick("mode", s.mode) as "recurring" | "goal",
          goalText: pick("goalText", s.goalText) as string | null,
          maxRuns: pick("maxRuns", s.maxRuns) as number | null,
          cadence: pick("cadence", s.cadence) as ScheduleRow["cadence"],
          timeZone: pick("timeZone", s.timeZone) as string,
        };
        if (!goalModeRule[0](after))
          throw new ToolCallError(goalModeRule[1].message);
        if (!nextOccurrence(after.cadence, after.timeZone, now, now))
          throw new ToolCallError("That time has already passed.");
      } else {
        const { action: _a, ...fields } = parsed.data;
        if (!nextOccurrence(fields.cadence, fields.timeZone, now, now))
          throw new ToolCallError("That time has already passed.");
        proposed = storable(fields);
      }
      const limited = await consumeRateLimit(db, ownerId, "schedule_proposal");
      if (!limited.ok)
        throw new ToolCallError(
          rateLimitMessage("schedule_proposal", limited.retryAfterSeconds),
        );
      // The per-persona count and the insert happen under one lock (Grok review).
      const row = await insertScheduleProposalWithinLimit(
        db,
        ownerId,
        {
          personaId: ctx.personaId,
          conversationId: ctx.conversationId,
          messageId: ctx.messageId,
          action: parsed.data.action,
          scheduleId,
          proposed,
        },
        {
          limit: PROPOSALS_PER_PERSONA_PER_DAY,
          since: new Date(now.getTime() - DAY_MS),
        },
      );
      if (!row)
        throw new ToolCallError(
          "Too many schedule proposals today; try again tomorrow.",
        );
      proposals.set(toolCallId, {
        proposalId: row.id,
        action: parsed.data.action,
        status: "proposed",
        ...(scheduleId ? { scheduleId } : {}),
        proposed,
        ...(current ? { current } : {}),
      });
      return {
        proposalId: row.id,
        status: "pending_owner_decision" as const,
      };
    },
  });
  return { tools: { [PROPOSE_SCHEDULE_TOOL]: proposeSchedule }, proposals };
}

/**
 * The owner accepts (optionally with edits) or rejects a proposal. Accepting claims the
 * proposal first, so two accepts can't both create a schedule; if the settings fail the
 * schedule rules, the proposal goes back to `proposed` and nothing changes.
 */
export async function decideScheduleProposal(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<ScheduleDTO | null>> {
  const parsed = z
    .object({
      proposalId: z.string().min(1),
      decision: z.enum(["accept", "reject"]),
      edits: z.record(z.string(), z.unknown()).optional(),
    })
    .safeParse(input);
  if (!parsed.success)
    return fail("invalid_input", "Invalid decision", parsed.error.issues);
  const { proposalId, decision } = parsed.data;
  const proposal = await getScheduleProposal(db, ownerId, proposalId);
  if (!proposal) return fail("not_found", "Proposal not found");
  if (proposal.status !== "proposed")
    return fail("conflict", "This proposal was already decided");

  if (decision === "reject")
    return (await moveScheduleProposal(
      db,
      ownerId,
      proposalId,
      "proposed",
      "rejected",
    ))
      ? ok(null)
      : fail("conflict", "This proposal was already decided");

  const edits = editsSchema.safeParse(parsed.data.edits ?? {});
  if (!edits.success)
    return fail(
      "invalid_input",
      edits.error.issues[0]?.message ?? "Invalid edits",
      edits.error.issues,
    );
  if (
    !(await moveScheduleProposal(
      db,
      ownerId,
      proposalId,
      "proposed",
      "accepted",
    ))
  )
    return fail("conflict", "This proposal was already decided");

  const settings = { ...proposal.proposed, ...(parsed.data.edits ?? {}) };
  let result: ActionResult<ScheduleDTO>;
  try {
    result =
      proposal.action === "create"
        ? await createSchedule(db, ownerId, {
            ...settings,
            personaId: proposal.personaId,
          })
        : await updateOwnSchedule(db, ownerId, proposal, settings);
  } catch (e) {
    // Never leave a proposal "accepted" with nothing behind it (Grok review).
    await moveScheduleProposal(db, ownerId, proposalId, "accepted", "proposed");
    throw e;
  }
  if (!result.ok) {
    await moveScheduleProposal(db, ownerId, proposalId, "accepted", "proposed");
    return result;
  }
  return ok(result.data);
}

async function updateOwnSchedule(
  db: Db,
  ownerId: string,
  proposal: { personaId: string; scheduleId: string | null },
  settings: Record<string, unknown>,
): Promise<ActionResult<ScheduleDTO>> {
  const target = proposal.scheduleId
    ? await getSchedule(db, ownerId, proposal.scheduleId)
    : null;
  if (!target || target.personaId !== proposal.personaId)
    return fail("not_found", "Schedule not found");
  // Settings the proposal didn't mention keep their current values (Grok review, defect 2).
  return updateSchedule(db, ownerId, {
    ...currentSettings(target),
    approvalDeadlineHours: target.approvalDeadlineHours,
    maxRunsPerDay: target.maxRunsPerDay,
    ...settings,
    id: target.id,
  });
}
