import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import {
  conversations,
  personaSchedules,
  rateLimitCounters,
  scheduledRuns,
  scheduleToolPreapprovals,
} from "@/lib/server/db/schema";
import { createPersona } from "@/lib/server/repos/personas";
import { createConversation } from "@/lib/server/repos/conversations";
import {
  deleteToolSource,
  insertToolSource,
  syncTools,
} from "@/lib/server/repos/tools";
import { deletePersona } from "@/lib/server/persona-delete";
import {
  activeRunFor,
  attachConversation,
  advanceNextRun,
  claimOccurrence,
  countRunsAwaitingOwner,
  countRunsSince,
  deleteSchedule,
  expiredLeases,
  finishRun,
  getSchedule,
  insertSchedule,
  listPreapprovals,
  pastApprovalDeadline,
  runForConversation,
  setAwaitingApproval,
  setPreapprovals,
  startRun,
} from "@/lib/server/repos/schedules";
import { seedUser } from "./helpers";

/**
 * 012 PR1 (T004, T005, T008–T011; threat-model SR2, SR3, SR9): the schedule tables, their
 * rules, and the owner-scoped repo the tick and runs build on.
 */
type Db = Awaited<ReturnType<typeof getDb>>;

const T0 = new Date("2026-11-12T08:00:00.000Z");
const minutes = (n: number) => new Date(T0.getTime() + n * 60_000);

async function setup() {
  const db = await getDb();
  const ownerId = await seedUser();
  const persona = await createPersona(db, ownerId, { name: "Pip" });
  const schedule = await insertSchedule(db, ownerId, {
    personaId: persona.id,
    name: "Morning briefing",
    instructions: "Summarise what changed.",
    cadence: { kind: "daily", at: "08:00" },
    timeZone: "Europe/London",
    nextRunAt: T0,
  });
  return { db, ownerId, persona, schedule };
}

async function claim(
  db: Db,
  ownerId: string,
  s: { id: string; name: string; personaId: string | null },
  occurrence = T0.toISOString(),
) {
  return claimOccurrence(db, ownerId, {
    scheduleId: s.id,
    scheduleName: s.name,
    personaId: s.personaId!,
    occurrence,
    scheduledFor: new Date(occurrence.startsWith("manual:") ? T0 : occurrence),
  });
}

describe("schedule tables (T004)", () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    ctx = await setup();
  });

  it("a persona schedule needs its persona and no room", async () => {
    const { db, ownerId } = ctx;
    await expect(
      db.insert(personaSchedules).values({
        id: randomUUID(),
        ownerId,
        targetKind: "persona",
        personaId: null,
        name: "No persona",
        instructions: "x",
        cadence: { kind: "daily", at: "08:00" },
        timeZone: "UTC",
      }),
    ).rejects.toThrow();
    await expect(
      db.insert(personaSchedules).values({
        id: randomUUID(),
        ownerId,
        targetKind: "persona",
        personaId: ctx.persona.id,
        roomId: "room-1",
        name: "With room",
        instructions: "x",
        cadence: { kind: "daily", at: "08:00" },
        timeZone: "UTC",
      }),
    ).rejects.toThrow();
  });

  it("names are unique per persona, ignoring case, and lengths are checked", async () => {
    const { db, ownerId, persona } = ctx;
    await expect(
      insertSchedule(db, ownerId, {
        personaId: persona.id,
        name: "MORNING BRIEFING",
        instructions: "x",
        cadence: { kind: "daily", at: "09:00" },
        timeZone: "UTC",
      }),
    ).rejects.toThrow();
    for (const bad of [
      { name: "", instructions: "x" },
      { name: "n".repeat(81), instructions: "x" },
      { name: "ok", instructions: "" },
      { name: "ok2", instructions: "i".repeat(4001) },
    ])
      await expect(
        insertSchedule(db, ownerId, {
          personaId: persona.id,
          ...bad,
          cadence: { kind: "daily", at: "09:00" },
          timeZone: "UTC",
        }),
      ).rejects.toThrow();
  });

  it("checks the deadline, daily cap and goal-mode fields", async () => {
    const { db, ownerId, persona } = ctx;
    const base = {
      personaId: persona.id,
      instructions: "x",
      cadence: { kind: "daily", at: "09:00" } as const,
      timeZone: "UTC",
    };
    await expect(
      insertSchedule(db, ownerId, {
        ...base,
        name: "d0",
        approvalDeadlineHours: 0,
      }),
    ).rejects.toThrow();
    await expect(
      insertSchedule(db, ownerId, {
        ...base,
        name: "d169",
        approvalDeadlineHours: 169,
      }),
    ).rejects.toThrow();
    await expect(
      insertSchedule(db, ownerId, { ...base, name: "cap", maxRunsPerDay: 25 }),
    ).rejects.toThrow();
    // Goal mode needs a goal and a maximum of 1–20 runs.
    await expect(
      insertSchedule(db, ownerId, { ...base, name: "g1", mode: "goal" }),
    ).rejects.toThrow();
    await expect(
      insertSchedule(db, ownerId, {
        ...base,
        name: "g2",
        mode: "goal",
        goalText: "Finish",
        maxRuns: 21,
      }),
    ).rejects.toThrow();
    const ok = await insertSchedule(db, ownerId, {
      ...base,
      name: "g3",
      mode: "goal",
      goalText: "Finish",
      maxRuns: 3,
    });
    expect(ok.mode).toBe("goal");
  });

  it("the rate-limit counters accept the scheduled_run and schedule_proposal actions", async () => {
    const { db, ownerId } = ctx;
    for (const action of ["scheduled_run", "schedule_proposal"])
      await db
        .insert(rateLimitCounters)
        .values({ ownerId, action, windowStart: T0, count: 1 });
  });
});

describe("claiming and running (SR2, SR3)", () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    ctx = await setup();
  });

  it("claims a scheduled time once, however often it is asked", async () => {
    const { db, ownerId, schedule } = ctx;
    const results = await Promise.all(
      Array.from({ length: 5 }, () => claim(db, ownerId, schedule)),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    const rows = await db
      .select()
      .from(scheduledRuns)
      .where(eq(scheduledRuns.scheduleId, schedule.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      status: "queued",
      scheduleName: "Morning briefing",
      runNumber: 1,
    });
  });

  it("numbers runs per schedule", async () => {
    const { db, ownerId, schedule } = ctx;
    await claim(db, ownerId, schedule);
    const second = await claim(
      db,
      ownerId,
      schedule,
      minutes(60).toISOString(),
    );
    expect(second?.runNumber).toBe(2);
  });

  it("advances the next run only from the value it expected", async () => {
    const { db, ownerId, schedule } = ctx;
    const next = minutes(24 * 60);
    expect(await advanceNextRun(db, ownerId, schedule.id, T0, next)).toBe(true);
    // A second tick still holding the old value doesn't move it again.
    expect(
      await advanceNextRun(db, ownerId, schedule.id, T0, minutes(48 * 60)),
    ).toBe(false);
    expect((await getSchedule(db, ownerId, schedule.id))?.nextRunAt).toEqual(
      next,
    );
  });

  it("starts a run once, with a lease, and reports the active run", async () => {
    const { db, ownerId, schedule } = ctx;
    const run = (await claim(db, ownerId, schedule))!;
    expect(await startRun(db, ownerId, run.id, T0, minutes(6))).toBe(true);
    expect(await startRun(db, ownerId, run.id, T0, minutes(6))).toBe(false);
    expect((await activeRunFor(db, ownerId, schedule.id))?.id).toBe(run.id);
  });

  it("finds runs whose lease ran out, and terminal states never change", async () => {
    const { db, ownerId, schedule } = ctx;
    const run = (await claim(db, ownerId, schedule))!;
    await startRun(db, ownerId, run.id, T0, minutes(6));
    expect(await expiredLeases(db, ownerId, minutes(5))).toHaveLength(0);
    const stale = await expiredLeases(db, ownerId, minutes(7));
    expect(stale.map((r) => r.id)).toEqual([run.id]);
    expect(
      await finishRun(db, ownerId, run.id, minutes(7), {
        status: "failed",
        reason: "did_not_finish",
      }),
    ).toBe(true);
    expect(
      await finishRun(db, ownerId, run.id, minutes(8), { status: "completed" }),
    ).toBe(false);
    expect(await activeRunFor(db, ownerId, schedule.id)).toBeNull();
  });

  it("tracks runs waiting for approval and their deadline", async () => {
    const { db, ownerId, schedule, persona } = ctx;
    const run = (await claim(db, ownerId, schedule))!;
    await startRun(db, ownerId, run.id, T0, minutes(6));
    const conv = await createConversation(db, ownerId, persona.id);
    expect(
      await setAwaitingApproval(db, ownerId, run.id, conv.id, minutes(60)),
    ).toBe(true);
    expect(await countRunsAwaitingOwner(db, ownerId)).toBe(1);
    expect((await runForConversation(db, ownerId, conv.id))?.id).toBe(run.id);
    expect(await pastApprovalDeadline(db, ownerId, minutes(59))).toHaveLength(
      0,
    );
    expect(
      (await pastApprovalDeadline(db, ownerId, minutes(61))).map((r) => r.id),
    ).toEqual([run.id]);
  });

  it("links a run to one conversation and never replaces it", async () => {
    const { db, ownerId, schedule, persona } = ctx;
    const run = (await claim(db, ownerId, schedule))!;
    await startRun(db, ownerId, run.id, T0, minutes(6));
    const first = await createConversation(db, ownerId, persona.id);
    const other = await createConversation(db, ownerId, persona.id);
    expect(await attachConversation(db, ownerId, run.id, first.id)).toBe(true);
    expect(await attachConversation(db, ownerId, run.id, other.id)).toBe(false);
    expect(
      await setAwaitingApproval(db, ownerId, run.id, other.id, minutes(60)),
    ).toBe(false);
    expect((await runForConversation(db, ownerId, first.id))?.id).toBe(run.id);
    expect(await runForConversation(db, ownerId, other.id)).toBeNull();
    expect(
      await setAwaitingApproval(db, ownerId, run.id, first.id, minutes(60)),
    ).toBe(true);
  });

  it("counts runs since a time, ignoring skipped ones", async () => {
    const { db, ownerId, schedule } = ctx;
    await claim(db, ownerId, schedule);
    await claimOccurrence(db, ownerId, {
      scheduleId: schedule.id,
      scheduleName: schedule.name,
      personaId: schedule.personaId!,
      occurrence: minutes(60).toISOString(),
      scheduledFor: minutes(60),
      status: "skipped",
      reason: "missed",
    });
    expect(await countRunsSince(db, ownerId, schedule.id, minutes(-60))).toBe(
      1,
    );
  });

  it("keeps every query to its owner", async () => {
    const { db, schedule } = ctx;
    const stranger = await seedUser();
    expect(await getSchedule(db, stranger, schedule.id)).toBeNull();
    expect(await claim(db, stranger, schedule)).toBeNull();
    expect(await deleteSchedule(db, stranger, schedule.id)).toBe(false);
  });
});

describe("deletion (T005, SR9)", () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    ctx = await setup();
  });

  async function readTool(db: Db, ownerId: string, personaId: string) {
    const source = await insertToolSource(db, ownerId, {
      personaId,
      name: "Notes",
      url: "https://notes.example.test/mcp",
      transport: "http",
    });
    await syncTools(db, ownerId, source.id, [
      { name: "lookup_note", annotations: { readOnlyHint: true } },
    ]);
    const result = (await db.execute(
      sql`select id, fingerprint from tools where tool_source_id = ${source.id}`,
    )) as unknown as { rows: { id: string; fingerprint: string }[] };
    const [tool] = result.rows;
    return { source, tool };
  }

  it("deleting a schedule cancels queued runs and keeps past runs and their conversations", async () => {
    const { db, ownerId, schedule, persona } = ctx;
    const past = (await claim(db, ownerId, schedule))!;
    const conv = await createConversation(db, ownerId, persona.id);
    await startRun(db, ownerId, past.id, T0, minutes(6));
    await setAwaitingApproval(db, ownerId, past.id, conv.id, minutes(60));
    await finishRun(db, ownerId, past.id, minutes(10), { status: "completed" });
    const queued = (await claim(
      db,
      ownerId,
      schedule,
      minutes(60).toISOString(),
    ))!;
    expect(await deleteSchedule(db, ownerId, schedule.id)).toBe(true);
    const [p] = await db
      .select()
      .from(scheduledRuns)
      .where(eq(scheduledRuns.id, past.id));
    expect(p).toMatchObject({ status: "completed", scheduleId: null });
    const [q] = await db
      .select()
      .from(scheduledRuns)
      .where(eq(scheduledRuns.id, queued.id));
    expect(q).toMatchObject({
      status: "cancelled",
      reason: "schedule_deleted",
      scheduleId: null,
    });
    const kept = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conv.id));
    expect(kept).toHaveLength(1);
  });

  it("deleting a run's conversation keeps the run's history", async () => {
    const { db, ownerId, schedule, persona } = ctx;
    const run = (await claim(db, ownerId, schedule))!;
    const conv = await createConversation(db, ownerId, persona.id);
    await startRun(db, ownerId, run.id, T0, minutes(6));
    await setAwaitingApproval(db, ownerId, run.id, conv.id, minutes(60));
    await db.delete(conversations).where(eq(conversations.id, conv.id));
    const [row] = await db
      .select()
      .from(scheduledRuns)
      .where(eq(scheduledRuns.id, run.id));
    expect(row.conversationId).toBeNull();
  });

  it("removing a tool or its source removes its pre-approvals", async () => {
    const { db, ownerId, schedule, persona } = ctx;
    const { source, tool } = await readTool(db, ownerId, persona.id);
    await setPreapprovals(db, ownerId, schedule.id, [
      { toolId: tool.id, fingerprint: tool.fingerprint },
    ]);
    expect(await listPreapprovals(db, ownerId, schedule.id)).toHaveLength(1);
    await deleteToolSource(db, ownerId, source.id);
    expect(await listPreapprovals(db, ownerId, schedule.id)).toHaveLength(0);
  });

  it("deleting the persona removes its schedules, pre-approvals, runs and run conversations", async () => {
    const { db, ownerId, schedule, persona } = ctx;
    const { tool } = await readTool(db, ownerId, persona.id);
    await setPreapprovals(db, ownerId, schedule.id, [
      { toolId: tool.id, fingerprint: tool.fingerprint },
    ]);
    const run = (await claim(db, ownerId, schedule))!;
    const conv = await createConversation(db, ownerId, persona.id);
    await startRun(db, ownerId, run.id, T0, minutes(6));
    await setAwaitingApproval(db, ownerId, run.id, conv.id, minutes(60));
    expect(await deletePersona(db, ownerId, persona.id)).toBe(true);
    for (const table of [
      personaSchedules,
      scheduleToolPreapprovals,
      scheduledRuns,
    ]) {
      const rows = await db
        .select()
        .from(table)
        .where(eq(table.ownerId, ownerId));
      expect(rows).toHaveLength(0);
    }
    const convs = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conv.id));
    expect(convs).toHaveLength(0);
  });
});
