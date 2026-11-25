import { randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { personaSchedules, scheduleProposals } from "@/lib/server/db/schema";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { createConversation } from "@/lib/server/repos/conversations";
import { createPersona } from "@/lib/server/repos/personas";
import { claimOccurrence } from "@/lib/server/repos/schedules";
import { executeScheduledRun } from "@/lib/server/schedules/run";
import {
  createScheduleProposalTool,
  proposeScheduleInput,
  decideScheduleProposal,
} from "@/lib/server/schedules/proposals";
import { createSchedule } from "@/lib/server/schedules/service";
import { chatRequest, seedUser } from "./helpers";
import { scriptedModel } from "./scripted-model";

/**
 * 012 PR8 (T076; FR-039, FR-040, SC-011; threat-model SR13): a persona can only propose a
 * schedule. Nothing changes until the owner accepts the card (with edits, through the
 * normal validation). Proposals can't add pre-approvals or webhooks, can't touch another
 * persona's schedules, and are limited to 5 per persona a day.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.EMBEDDING_MODEL = "none";

type Db = Awaited<ReturnType<typeof getDb>>;

const proposal = (extra: Record<string, unknown> = {}) => ({
  action: "create",
  name: "Friday ferry check",
  instructions: "Check the ferry timetable again.",
  cadence: { kind: "once", at: "2027-01-15T09:00" },
  timeZone: "Europe/London",
  ...extra,
});

describe("schedule proposals (US9, SR13)", () => {
  let db: Db;
  let ownerId: string;
  let personaId: string;
  let conversationId: string;

  beforeEach(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
    conversationId = (await createConversation(db, ownerId, personaId)).id;
  });

  const tool = () =>
    createScheduleProposalTool(db, ownerId, {
      personaId,
      conversationId,
      messageId: `m-${randomUUID()}`,
    });

  async function propose(
    input: Record<string, unknown>,
  ): Promise<{ proposalId: string }> {
    const t = tool();
    const out = await t.tools.propose_schedule.execute!(
      input as never,
      {
        toolCallId: `call-${randomUUID()}`,
        messages: [],
      } as never,
    );
    return out as { proposalId: string };
  }

  const schedules = () =>
    db
      .select()
      .from(personaSchedules)
      .where(eq(personaSchedules.personaId, personaId));

  async function proposalRow(id: string) {
    const [r] = await db
      .select()
      .from(scheduleProposals)
      .where(eq(scheduleProposals.id, id));
    return r;
  }

  it("a reply that proposes a schedule writes a proposal card and no schedule", async () => {
    const model = scriptedModel("I can check again on Friday.", {
      toolName: "propose_schedule",
      input: proposal(),
    });
    const res = await handleChat(
      chatRequest({
        conversationId,
        personaId,
        message: {
          id: `u-${randomUUID()}`,
          role: "user",
          parts: [{ type: "text", text: "Check this again on Friday." }],
        },
      }),
      { db, ownerId, model },
    );
    const body = await res.text();
    expect(model.seen[0].tools).toContain("propose_schedule");
    expect(body).toContain("data-schedule-proposal");
    const rows = await db
      .select()
      .from(scheduleProposals)
      .where(eq(scheduleProposals.personaId, personaId));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "proposed", action: "create" });
    expect(await schedules()).toHaveLength(0);
  });

  it("is offered in scheduled runs too", async () => {
    const s = await createSchedule(db, ownerId, {
      personaId,
      name: "Daily",
      instructions: "Check in.",
      cadence: { kind: "daily", at: "08:00" },
      timeZone: "Europe/London",
    });
    if (!s.ok) throw new Error(s.error.message);
    const claimed = await claimOccurrence(db, ownerId, {
      scheduleId: s.data.id,
      scheduleName: s.data.name,
      personaId,
      occurrence: `manual:${randomUUID()}`,
      scheduledFor: new Date(),
    });
    const model = scriptedModel("Checked.");
    await executeScheduledRun(db, claimed!.id, { model });
    expect(model.seen[0].tools).toContain("propose_schedule");
  });

  it("accepting with edits creates the schedule through the normal rules", async () => {
    const { proposalId } = await propose(proposal());
    const r = await decideScheduleProposal(db, ownerId, {
      proposalId,
      decision: "accept",
      edits: { name: "Ferry check (edited)" },
    });
    expect(r.ok).toBe(true);
    const [created] = await schedules();
    expect(created).toMatchObject({
      name: "Ferry check (edited)",
      instructions: "Check the ferry timetable again.",
      enabled: true,
    });
    expect((await proposalRow(proposalId)).status).toBe("accepted");
    // Decided once only.
    const again = await decideScheduleProposal(db, ownerId, {
      proposalId,
      decision: "accept",
    });
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.error.code).toBe("conflict");
    expect(await schedules()).toHaveLength(1);
  });

  it("concurrent accepts create one schedule", async () => {
    const { proposalId } = await propose(proposal());
    const results = await Promise.all([
      decideScheduleProposal(db, ownerId, { proposalId, decision: "accept" }),
      decideScheduleProposal(db, ownerId, { proposalId, decision: "accept" }),
    ]);
    expect(results.filter((r) => r.ok === true)).toHaveLength(1);
    expect(await schedules()).toHaveLength(1);
  });

  it("rejecting creates nothing", async () => {
    const { proposalId } = await propose(proposal());
    const r = await decideScheduleProposal(db, ownerId, {
      proposalId,
      decision: "reject",
    });
    expect(r.ok && r.data).toBeNull();
    expect(await schedules()).toHaveLength(0);
    expect((await proposalRow(proposalId)).status).toBe("rejected");
  });

  it("an accept that fails the rules leaves the proposal open", async () => {
    const { proposalId } = await propose(proposal());
    const r = await decideScheduleProposal(db, ownerId, {
      proposalId,
      decision: "accept",
      edits: { cadence: { kind: "every_hours", hours: 0 } },
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("invalid_input");
    expect((await proposalRow(proposalId)).status).toBe("proposed");
    expect(await schedules()).toHaveLength(0);
  });

  it("an update proposal changes this persona's schedule only after accepting", async () => {
    const s = await createSchedule(db, ownerId, {
      personaId,
      name: "Daily",
      instructions: "Check in.",
      cadence: { kind: "daily", at: "08:00" },
      timeZone: "Europe/London",
    });
    if (!s.ok) throw new Error(s.error.message);
    const { proposalId } = await propose(
      proposal({
        action: "update",
        scheduleId: s.data.id,
        name: "Daily",
        instructions: "Check in and list open questions.",
        cadence: { kind: "daily", at: "08:00" },
      }),
    );
    expect((await schedules())[0].instructions).toBe("Check in.");
    const r = await decideScheduleProposal(db, ownerId, {
      proposalId,
      decision: "accept",
    });
    expect(r.ok).toBe(true);
    expect((await schedules())[0].instructions).toBe(
      "Check in and list open questions.",
    );
  });

  it("an update changes only what it sends: a goal stays a goal (Grok review, defect 2)", async () => {
    const endsAt = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const s = await createSchedule(db, ownerId, {
      personaId,
      name: "Index",
      instructions: "Index the archive.",
      cadence: { kind: "daily", at: "08:00" },
      timeZone: "Europe/London",
      mode: "goal",
      goalText: "Finish the index.",
      maxRuns: 5,
      endsAt,
    });
    if (!s.ok) throw new Error(s.error.message);
    // "Move it to 9am": only the cadence is sent.
    const t = tool();
    await t.tools.propose_schedule.execute!(
      {
        action: "update",
        scheduleId: s.data.id,
        cadence: { kind: "daily", at: "09:00" },
      } as never,
      { toolCallId: "call-move", messages: [] } as never,
    );
    const part = t.proposals.get("call-move")!;
    expect(part.proposed).toEqual({ cadence: { kind: "daily", at: "09:00" } });
    // The card's "before" shows what could change, the end date included.
    expect(part.current).toMatchObject({
      mode: "goal",
      goalText: "Finish the index.",
      maxRuns: 5,
      endsAt,
    });
    const r = await decideScheduleProposal(db, ownerId, {
      proposalId: part.proposalId,
      decision: "accept",
    });
    expect(r.ok).toBe(true);
    const [after] = await schedules();
    expect(after).toMatchObject({
      cadence: { kind: "daily", at: "09:00" },
      mode: "goal",
      goalText: "Finish the index.",
      maxRuns: 5,
      name: "Index",
      instructions: "Index the archive.",
    });
    expect(after.endsAt?.toISOString()).toBe(endsAt);
  });

  it("treats null for an unused setting as not set (#223)", async () => {
    // The provider checks the model-facing schema before execute runs: null must pass it.
    const nulls = { maxRuns: null, endsAt: null, goalText: null, mode: null };
    expect(proposeScheduleInput.safeParse(proposal(nulls)).success).toBe(true);
    // A create with nulls is a normal proposal, with the defaults for what it left unset.
    const { proposalId } = await propose(proposal(nulls));
    const row = await proposalRow(proposalId);
    expect(row?.status).toBe("proposed");
    expect(row?.proposed).toMatchObject({ mode: "recurring" });
    // An update with nulls changes only what it names; null never clears a setting.
    const s = await createSchedule(db, ownerId, {
      personaId,
      name: "Index",
      instructions: "Index the archive.",
      cadence: { kind: "daily", at: "08:00" },
      timeZone: "Europe/London",
      mode: "goal",
      goalText: "Finish the index.",
      maxRuns: 5,
    });
    if (!s.ok) throw new Error(s.error.message);
    const t = tool();
    await t.tools.propose_schedule.execute!(
      {
        action: "update",
        scheduleId: s.data.id,
        cadence: { kind: "daily", at: "09:00" },
        maxRuns: null,
        endsAt: null,
        goalText: null,
      } as never,
      { toolCallId: "call-nulls", messages: [] } as never,
    );
    expect(t.proposals.get("call-nulls")!.proposed).toEqual({
      cadence: { kind: "daily", at: "09:00" },
    });
  });

  it("refuses extra fields through the real chat path too", async () => {
    const model = scriptedModel("I'll set that up.", {
      toolName: "propose_schedule",
      input: proposal({ toolIds: ["t1"] }),
    });
    const res = await handleChat(
      chatRequest({
        conversationId,
        personaId,
        message: {
          id: `u-${randomUUID()}`,
          role: "user",
          parts: [{ type: "text", text: "Schedule it." }],
        },
      }),
      { db, ownerId, model },
    );
    await res.text();
    expect(
      await db
        .select()
        .from(scheduleProposals)
        .where(eq(scheduleProposals.personaId, personaId)),
    ).toHaveLength(0);
  });

  it("refuses an update to another persona's schedule", async () => {
    const other = (await createPersona(db, ownerId, { name: "Ash" })).id;
    const s = await createSchedule(db, ownerId, {
      personaId: other,
      name: "Ash daily",
      instructions: "x",
      cadence: { kind: "daily", at: "08:00" },
      timeZone: "Europe/London",
    });
    if (!s.ok) throw new Error(s.error.message);
    await expect(
      propose(proposal({ action: "update", scheduleId: s.data.id })),
    ).rejects.toThrow(/schedule/i);
    expect(
      await db
        .select()
        .from(scheduleProposals)
        .where(eq(scheduleProposals.personaId, personaId)),
    ).toHaveLength(0);
  });

  it("can't carry pre-approvals or a webhook, in the proposal or the edits", async () => {
    for (const extra of [
      { toolIds: ["t1"] },
      { preapprovals: ["t1"] },
      { webhook: { url: "https://hooks.example.com/x" } },
      { url: "https://hooks.example.com/x", events: ["completed"] },
      // The owner's limits are the owner's alone.
      { maxRunsPerDay: 24 },
      { approvalDeadlineHours: 168 },
    ])
      await expect(propose(proposal(extra))).rejects.toThrow();
    const { proposalId } = await propose(proposal());
    const r = await decideScheduleProposal(db, ownerId, {
      proposalId,
      decision: "accept",
      edits: { toolIds: ["t1"] },
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("invalid_input");
  });

  it("refuses invalid settings when proposing", async () => {
    await expect(
      propose(proposal({ cadence: { kind: "every_hours", hours: 0 } })),
    ).rejects.toThrow();
    await expect(
      propose(proposal({ mode: "goal", goalText: "Finish", maxRuns: 21 })),
    ).rejects.toThrow();
  });

  it("drops a 6th proposal in a day for the same persona", async () => {
    for (let i = 0; i < 5; i++)
      await propose(proposal({ name: `Proposal ${i}` }));
    await expect(propose(proposal({ name: "One too many" }))).rejects.toThrow(
      /proposals/i,
    );
    const rows = await db
      .select()
      .from(scheduleProposals)
      .where(eq(scheduleProposals.personaId, personaId));
    expect(rows).toHaveLength(5);
  });

  it("another owner can't decide a proposal", async () => {
    const { proposalId } = await propose(proposal());
    const r = await decideScheduleProposal(db, await seedUser(), {
      proposalId,
      decision: "accept",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("not_found");
  });
});
