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
  countScheduleProposalsSince,
  getSchedule,
  getScheduleProposal,
  insertScheduleProposal,
  moveScheduleProposal,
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
 * deployment-wide backstop. Accepting runs the normal schedule validation.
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

const toolInput = z.object({
  action: z.enum(["create", "update"]),
  scheduleId: z
    .string()
    .optional()
    .describe("For an update: the id of one of your own schedules."),
  name: z.string().describe("Short name, up to 80 characters."),
  instructions: z.string().describe("What you should do on each run."),
  cadence: cadenceInput.describe("Times are HH:MM in the time zone."),
  timeZone: z.string().describe("IANA time zone, e.g. Europe/London."),
  mode: z.enum(["recurring", "goal"]).optional(),
  goalText: z.string().optional(),
  maxRuns: z.number().int().optional().describe("Goal mode: 1–20."),
  endsAt: z.string().optional().describe("Goal mode: optional ISO end date."),
});

/**
 * The real check: the schedule rules, and nothing but a schedule's settings. The approval
 * deadline and daily cap are the owner's alone: a proposal can't set them (the owner can,
 * in the edits), so an update keeps the owner's values.
 */
const {
  approvalDeadlineHours: _deadline,
  maxRunsPerDay: _cap,
  ...proposableShape
} = scheduleFieldShape;
const proposalSchema = z
  .object({
    action: z.enum(["create", "update"]),
    scheduleId: z.string().min(1).optional(),
    ...proposableShape,
  })
  .strict()
  .refine(...goalModeRule)
  .refine((v) => v.action === "create" || !!v.scheduleId, {
    message: "An update needs the id of the schedule to change.",
  });

const editsSchema = z.object(scheduleFieldShape).partial().strict();

type Fields = Omit<z.infer<typeof proposalSchema>, "action" | "scheduleId">;

function storable(fields: Fields): Record<string, unknown> {
  return { ...fields, endsAt: fields.endsAt?.toISOString() ?? null };
}

export function createScheduleProposalTool(
  db: Db,
  ownerId: string,
  ctx: { personaId: string; conversationId: string; messageId: string },
) {
  const proposals = new Map<string, ScheduleProposalPartData>();
  const proposeSchedule = tool({
    description:
      "Propose a schedule for yourself (a new one, or a change to one of yours), for example to check something again later. The owner sees the exact settings on a card and decides; nothing runs until they accept.",
    inputSchema: toolInput,
    execute: async (input, { toolCallId }) => {
      const parsed = proposalSchema.safeParse(input);
      if (!parsed.success)
        throw new ToolCallError(
          parsed.error.issues[0]?.message ?? "Invalid schedule proposal.",
        );
      const { action, scheduleId, ...fields } = parsed.data;
      const now = clockNow();
      if (!nextOccurrence(fields.cadence, fields.timeZone, now, now))
        throw new ToolCallError("That time has already passed.");
      let current: Record<string, unknown> | undefined;
      if (action === "update") {
        const s = await getSchedule(db, ownerId, scheduleId!);
        if (!s || s.personaId !== ctx.personaId)
          throw new ToolCallError(
            "That schedule isn't one of this persona's schedules.",
          );
        current = {
          name: s.name,
          instructions: s.instructions,
          cadence: s.cadence,
          timeZone: s.timeZone,
          mode: s.mode,
          goalText: s.goalText,
          maxRuns: s.maxRuns,
        };
      }
      const today = await countScheduleProposalsSince(
        db,
        ownerId,
        ctx.personaId,
        new Date(now.getTime() - DAY_MS),
      );
      if (today >= PROPOSALS_PER_PERSONA_PER_DAY)
        throw new ToolCallError(
          "Too many schedule proposals today; try again tomorrow.",
        );
      const limited = await consumeRateLimit(db, ownerId, "schedule_proposal");
      if (!limited.ok)
        throw new ToolCallError(
          rateLimitMessage("schedule_proposal", limited.retryAfterSeconds),
        );
      const proposed = storable(fields);
      const row = await insertScheduleProposal(db, ownerId, {
        personaId: ctx.personaId,
        conversationId: ctx.conversationId,
        messageId: ctx.messageId,
        action,
        scheduleId: scheduleId ?? null,
        proposed,
      });
      proposals.set(toolCallId, {
        proposalId: row.id,
        action,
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
  const result =
    proposal.action === "create"
      ? await createSchedule(db, ownerId, {
          ...settings,
          personaId: proposal.personaId,
        })
      : await updateOwnSchedule(db, ownerId, proposal, settings);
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
  // Settings the proposal didn't mention keep their current values.
  return updateSchedule(db, ownerId, {
    approvalDeadlineHours: target.approvalDeadlineHours,
    maxRunsPerDay: target.maxRunsPerDay,
    ...settings,
    id: target.id,
  });
}
