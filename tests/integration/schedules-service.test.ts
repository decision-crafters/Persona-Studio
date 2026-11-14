import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { scheduledRuns } from "@/lib/server/db/schema";
import { createPersona } from "@/lib/server/repos/personas";
import { finishRun, updateScheduleRow } from "@/lib/server/repos/schedules";
import {
  createSchedule,
  deleteSchedule,
  listSchedules,
  runScheduleNow,
  setScheduleEnabled,
  updateSchedule,
} from "@/lib/server/schedules/service";
import { seedUser } from "./helpers";

/**
 * 012 PR3 (T014, T016; FR-001 to FR-007; contracts/schedules.md): the owner's schedule
 * actions validate every field, compute the next run in the schedule's zone, and Run now
 * respects the same limits as scheduled runs.
 */
type Db = Awaited<ReturnType<typeof getDb>>;
// Thursday 12 November 2026, 07:00 in London (GMT).
const NOW = new Date("2026-11-12T07:00:00.000Z");
const opts = { now: () => NOW };

const base = {
  name: "Morning briefing",
  instructions: "Summarise what changed.",
  cadence: { kind: "weekdays", at: "08:00" } as const,
  timeZone: "Europe/London",
};

describe("schedule actions", () => {
  let db: Db;
  let ownerId: string;
  let personaId: string;
  beforeEach(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Pip" })).id;
  });

  it("creates a schedule with its next run computed in its zone", async () => {
    const r = await createSchedule(db, ownerId, { personaId, ...base }, opts);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data).toMatchObject({
      personaId,
      name: "Morning briefing",
      enabled: true,
      approvalDeadlineHours: 24,
      maxRunsPerDay: null,
      mode: "recurring",
      nextRunAt: "2026-11-12T08:00:00.000Z",
    });
    // The DTO says whether scheduled times can run, never the secret itself.
    expect(typeof r.data.schedulerConfigured).toBe("boolean");
    expect(JSON.stringify(r.data)).not.toMatch(/cron_secret|CRON_SECRET/i);
  });

  it("explains a one-time schedule with no or a broken date plainly (not 'Invalid cadence')", async () => {
    for (const [at, message] of [
      ["", "Choose a date and time for a one-time schedule."],
      ["tomorrow at 9", "That date and time isn't valid."],
      ["2026-13-40T09:00", "That date and time isn't valid."],
    ] as const) {
      const r = await createSchedule(
        db,
        ownerId,
        { personaId, ...base, cadence: { kind: "once", at } } as never,
        opts,
      );
      expect(r.ok, at).toBe(false);
      if (!r.ok) {
        expect(r.error.code).toBe("invalid_input");
        expect(r.error.message, at).toBe(message);
      }
    }
  });

  it("refuses invalid fields", async () => {
    const bad: Record<string, unknown>[] = [
      { name: "" },
      { name: "n".repeat(81) },
      { instructions: "" },
      { instructions: "i".repeat(4001) },
      { timeZone: "Mars/Olympus" },
      { cadence: { kind: "daily", at: "24:00" } },
      { cadence: { kind: "weekly", days: [], at: "08:00" } },
      { cadence: { kind: "every_hours", hours: 0 } },
      { cadence: { kind: "once", at: "2026-11-01T09:00" } },
      { approvalDeadlineHours: 0 },
      { approvalDeadlineHours: 169 },
      { maxRunsPerDay: 25 },
      { mode: "goal" },
      { mode: "goal", goalText: "Finish", maxRuns: 21 },
    ];
    for (const patch of bad) {
      const r = await createSchedule(
        db,
        ownerId,
        { personaId, ...base, ...patch } as never,
        opts,
      );
      expect(r.ok, JSON.stringify(patch)).toBe(false);
      if (!r.ok) expect(r.error.code).toBe("invalid_input");
    }
  });

  it("refuses a duplicate name for the same persona, ignoring case", async () => {
    await createSchedule(db, ownerId, { personaId, ...base }, opts);
    const r = await createSchedule(
      db,
      ownerId,
      { personaId, ...base, name: "MORNING briefing" },
      opts,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("invalid_input");
  });

  it("targets only the owner's own persona", async () => {
    const stranger = await seedUser();
    const r = await createSchedule(db, stranger, { personaId, ...base }, opts);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("not_found");
  });

  it("recomputes the next run on update, and enabling clears an automatic pause", async () => {
    const created = await createSchedule(
      db,
      ownerId,
      { personaId, ...base },
      opts,
    );
    if (!created.ok) throw new Error("create");
    const updated = await updateSchedule(
      db,
      ownerId,
      { id: created.data.id, ...base, cadence: { kind: "daily", at: "18:30" } },
      opts,
    );
    expect(updated.ok && updated.data.nextRunAt).toBe(
      "2026-11-12T18:30:00.000Z",
    );
    await updateScheduleRow(db, ownerId, created.data.id, {
      enabled: false,
      pausedReason: "failures",
      consecutiveFailures: 3,
    });
    const enabled = await setScheduleEnabled(
      db,
      ownerId,
      { id: created.data.id, enabled: true },
      opts,
    );
    expect(enabled.ok && enabled.data).toMatchObject({
      enabled: true,
      pausedReason: null,
    });
    const [row] = await listSchedules(db, ownerId, { personaId }).then((r) =>
      r.ok ? r.data : [],
    );
    expect(row.enabled).toBe(true);
  });

  it("deletes a schedule (and another owner can't)", async () => {
    const created = await createSchedule(
      db,
      ownerId,
      { personaId, ...base },
      opts,
    );
    if (!created.ok) throw new Error("create");
    const stranger = await seedUser();
    expect(
      (await deleteSchedule(db, stranger, { id: created.data.id })).ok,
    ).toBe(false);
    expect(
      (await deleteSchedule(db, ownerId, { id: created.data.id })).ok,
    ).toBe(true);
  });
});

describe("Run now (T016, FR-006)", () => {
  let db: Db;
  let ownerId: string;
  let personaId: string;
  let dispatched: string[];
  const runNowOpts = () => ({
    now: () => NOW,
    dispatch: async (runId: string) => {
      dispatched.push(runId);
    },
  });
  beforeEach(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Pip" })).id;
    dispatched = [];
  });

  async function schedule(extra: Record<string, unknown> = {}) {
    const r = await createSchedule(
      db,
      ownerId,
      { personaId, ...base, ...extra } as never,
      opts,
    );
    if (!r.ok) throw new Error(r.error.message);
    return r.data;
  }

  it("starts a run at once without moving the next scheduled time", async () => {
    const s = await schedule();
    const r = await runScheduleNow(db, ownerId, { id: s.id }, runNowOpts());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(dispatched).toEqual([r.data.runId]);
    const [run] = await db
      .select()
      .from(scheduledRuns)
      .where(eq(scheduledRuns.id, r.data.runId));
    expect(run.occurrence).toMatch(/^manual:/);
    expect(run.status).toBe("queued");
    const [after] = await listSchedules(db, ownerId, { personaId }).then((x) =>
      x.ok ? x.data : [],
    );
    expect(after.nextRunAt).toBe(s.nextRunAt);
  });

  it("refuses while the schedule already has a run going", async () => {
    const s = await schedule();
    await runScheduleNow(db, ownerId, { id: s.id }, runNowOpts());
    const r = await runScheduleNow(db, ownerId, { id: s.id }, runNowOpts());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("conflict");
  });

  it("respects the daily cap", async () => {
    const s = await schedule({ maxRunsPerDay: 1 });
    const first = await runScheduleNow(db, ownerId, { id: s.id }, runNowOpts());
    if (!first.ok) throw new Error("first");
    await finishRun(db, ownerId, first.data.runId, NOW, {
      status: "completed",
    });
    const r = await runScheduleNow(db, ownerId, { id: s.id }, runNowOpts());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("limit_exceeded");
  });

  it("uses the scheduled-run allowance, not the chat one", async () => {
    const saved = process.env.RATE_LIMIT_SCHEDULED_RUNS_PER_HOUR;
    process.env.RATE_LIMIT_SCHEDULED_RUNS_PER_HOUR = "1";
    try {
      const s = await schedule();
      const first = await runScheduleNow(
        db,
        ownerId,
        { id: s.id },
        runNowOpts(),
      );
      if (!first.ok) throw new Error("first");
      await finishRun(db, ownerId, first.data.runId, NOW, {
        status: "completed",
      });
      const r = await runScheduleNow(db, ownerId, { id: s.id }, runNowOpts());
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe("rate_limited");
    } finally {
      if (saved === undefined)
        delete process.env.RATE_LIMIT_SCHEDULED_RUNS_PER_HOUR;
      else process.env.RATE_LIMIT_SCHEDULED_RUNS_PER_HOUR = saved;
    }
  });
});
