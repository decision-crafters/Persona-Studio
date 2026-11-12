import { randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { LanguageModel } from "ai";
import { getDb } from "@/lib/server/db/client";
import { personaSchedules, scheduledRuns } from "@/lib/server/db/schema";
import { createPersona } from "@/lib/server/repos/personas";
import { claimOccurrence } from "@/lib/server/repos/schedules";
import { executeScheduledRun } from "@/lib/server/schedules/run";
import {
  createSchedule,
  runScheduleNow,
  setScheduleEnabled,
  type ScheduleDTO,
} from "@/lib/server/schedules/service";
import { runTick } from "@/lib/server/schedules/tick";
import { seedUser } from "./helpers";
import { scriptedModel } from "./scripted-model";

/**
 * 012 PR8 (T078; FR-041, FR-042, SC-012; threat-model SR14): goal mode repeats until the
 * persona reports the goal met, the maximum number of runs is reached, or the end date
 * passes, and then disables the schedule with the reason. The owner can re-enable it.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.EMBEDDING_MODEL = "none";

type Db = Awaited<ReturnType<typeof getDb>>;
// Thursday 12 November 2026, 07:00 in London (GMT).
const NOW = new Date("2026-11-12T07:00:00.000Z");
const DAY = 86_400_000;

const notes = (goalMet?: boolean) =>
  scriptedModel("Worked on the index.", {
    toolName: "record_run_notes",
    input: {
      summary: "Indexed part of the archive.",
      ...(goalMet === undefined ? {} : { goalMet }),
    },
  });

describe("goal mode (US10, SR14)", () => {
  let db: Db;
  let ownerId: string;
  let personaId: string;

  beforeEach(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
  });

  async function goalSchedule(extra: Record<string, unknown> = {}) {
    const r = await createSchedule(
      db,
      ownerId,
      {
        personaId,
        name: `Index ${randomUUID().slice(0, 4)}`,
        instructions: "Keep indexing the archive.",
        cadence: { kind: "daily", at: "08:00" },
        timeZone: "Europe/London",
        mode: "goal",
        goalText: "Finish the archive index.",
        maxRuns: 3,
        ...extra,
      },
      { now: () => NOW },
    );
    if (!r.ok) throw new Error(r.error.message);
    return r.data;
  }

  async function run(s: ScheduleDTO, model: LanguageModel, day = 0) {
    const at = new Date(NOW.getTime() + day * DAY + 3_600_000);
    const claimed = await claimOccurrence(db, ownerId, {
      scheduleId: s.id,
      scheduleName: s.name,
      personaId,
      occurrence: at.toISOString(),
      scheduledFor: at,
    });
    return executeScheduledRun(db, claimed!.id, { model, now: () => at });
  }

  async function row(id: string) {
    const [r] = await db
      .select()
      .from(personaSchedules)
      .where(eq(personaSchedules.id, id));
    return r;
  }

  it("needs a goal and a maximum of 1–20 runs; an end date is optional but must be ahead", async () => {
    for (const bad of [
      { goalText: null },
      { goalText: "g".repeat(2001) },
      { maxRuns: null },
      { maxRuns: 0 },
      { maxRuns: 21 },
      { endsAt: new Date(NOW.getTime() - DAY).toISOString() },
    ]) {
      const r = await createSchedule(
        db,
        ownerId,
        {
          personaId,
          name: `Bad ${randomUUID().slice(0, 4)}`,
          instructions: "x",
          cadence: { kind: "daily", at: "08:00" },
          timeZone: "Europe/London",
          mode: "goal",
          goalText: "Finish.",
          maxRuns: 3,
          ...bad,
        },
        { now: () => NOW },
      );
      expect(r.ok, JSON.stringify(bad)).toBe(false);
    }
    const ok = await goalSchedule({
      endsAt: new Date(NOW.getTime() + 7 * DAY).toISOString(),
    });
    expect(ok).toMatchObject({ mode: "goal", maxRuns: 3, runsCount: 0 });
  });

  it("tells each run its goal and its count against the maximum", async () => {
    const s = await goalSchedule();
    const model = notes();
    await run(s, model);
    expect(model.seen[0].prompt).toContain("Goal: Finish the archive index.");
    expect(model.seen[0].prompt).toContain("· run 1 of 3");
    expect(model.seen[0].tools).toContain("record_run_notes");
  });

  it('stops with "met" when the persona reports the goal met', async () => {
    const s = await goalSchedule();
    expect(await run(s, notes(false))).toBe("completed");
    expect(await row(s.id)).toMatchObject({ enabled: true, goalOutcome: null });
    expect(await run(s, notes(true), 1)).toBe("completed");
    expect(await row(s.id)).toMatchObject({
      enabled: false,
      goalOutcome: "met",
      nextRunAt: null,
      runsCount: 2,
    });
  });

  it('stops with "max_runs" after the last allowed run', async () => {
    const s = await goalSchedule({ maxRuns: 2 });
    await run(s, notes());
    expect((await row(s.id)).enabled).toBe(true);
    await run(s, notes(), 1);
    expect(await row(s.id)).toMatchObject({
      enabled: false,
      goalOutcome: "max_runs",
      runsCount: 2,
    });
  });

  it('stops with "ended" once the end date has passed, without starting a run', async () => {
    const s = await goalSchedule({
      endsAt: new Date(NOW.getTime() + 0.5 * DAY).toISOString(),
    });
    // The tick covers every owner, so other tests' schedules may be claimed; this
    // schedule's own runs are checked below.
    await runTick(db, {
      now: () => new Date(NOW.getTime() + DAY + 3_600_000),
      dispatch: async () => {},
    });
    expect(await row(s.id)).toMatchObject({
      enabled: false,
      goalOutcome: "ended",
    });
    const runs = await db
      .select()
      .from(scheduledRuns)
      .where(eq(scheduledRuns.scheduleId, s.id));
    expect(runs.filter((r) => r.status !== "skipped")).toHaveLength(0);
  });

  it("Run now counts toward the maximum", async () => {
    const s = await goalSchedule({ maxRuns: 1 });
    const started = await runScheduleNow(
      db,
      ownerId,
      { id: s.id },
      {
        now: () => NOW,
        dispatch: async (runId) => {
          await executeScheduledRun(db, runId, {
            model: notes(),
            now: () => NOW,
          });
        },
      },
    );
    expect(started.ok).toBe(true);
    expect(await row(s.id)).toMatchObject({
      runsCount: 1,
      enabled: false,
      goalOutcome: "max_runs",
    });
  });

  it("a goal that used its maximum never starts another run (Grok review, defect 3)", async () => {
    const s = await goalSchedule({ maxRuns: 1 });
    await run(s, notes());
    expect(await row(s.id)).toMatchObject({
      runsCount: 1,
      goalOutcome: "max_runs",
    });
    // Run now refuses.
    const now = await runScheduleNow(
      db,
      ownerId,
      { id: s.id },
      { now: () => NOW, dispatch: async () => {} },
    );
    expect(now.ok).toBe(false);
    if (!now.ok) expect(now.error.code).toBe("limit_exceeded");
    // The count alone is enough, even with no outcome recorded.
    await db
      .update(personaSchedules)
      .set({ goalOutcome: null })
      .where(eq(personaSchedules.id, s.id));
    const byCount = await runScheduleNow(
      db,
      ownerId,
      { id: s.id },
      { now: () => NOW, dispatch: async () => {} },
    );
    expect(byCount.ok).toBe(false);
    if (!byCount.ok) expect(byCount.error.message).toMatch(/used all 1/);
    // Re-enabling refuses until the maximum is raised.
    const enable = await setScheduleEnabled(
      db,
      ownerId,
      { id: s.id, enabled: true },
      { now: () => NOW },
    );
    expect(enable.ok).toBe(false);
    if (!enable.ok) expect(enable.error.code).toBe("limit_exceeded");
    // Even if the row were enabled, the tick won't claim another run.
    await db
      .update(personaSchedules)
      .set({ enabled: true, goalOutcome: null, nextRunAt: NOW })
      .where(eq(personaSchedules.id, s.id));
    await runTick(db, {
      now: () => new Date(NOW.getTime() + DAY),
      dispatch: async () => {},
    });
    const runs = await db
      .select()
      .from(scheduledRuns)
      .where(eq(scheduledRuns.scheduleId, s.id));
    expect(runs.filter((r) => r.status !== "skipped")).toHaveLength(1);
    expect(await row(s.id)).toMatchObject({
      enabled: false,
      goalOutcome: "max_runs",
    });
  });

  it("re-enabling clears the outcome and keeps the count", async () => {
    const s = await goalSchedule();
    await run(s, notes(true));
    const enabled = await setScheduleEnabled(
      db,
      ownerId,
      { id: s.id, enabled: true },
      { now: () => NOW },
    );
    expect(enabled.ok && enabled.data).toMatchObject({
      enabled: true,
      goalOutcome: null,
      runsCount: 1,
    });
  });

  it("ignores goalMet in a recurring schedule", async () => {
    const r = await createSchedule(
      db,
      ownerId,
      {
        personaId,
        name: "Daily",
        instructions: "Check in.",
        cadence: { kind: "daily", at: "08:00" },
        timeZone: "Europe/London",
      },
      { now: () => NOW },
    );
    if (!r.ok) throw new Error(r.error.message);
    const model = notes(true);
    await run(r.data, model);
    expect(model.seen[0].prompt).not.toContain("Goal:");
    expect(await row(r.data.id)).toMatchObject({
      enabled: true,
      goalOutcome: null,
    });
  });
});
