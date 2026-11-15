import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { getDb } from "@/lib/server/db/client";
import { scheduledRuns } from "@/lib/server/db/schema";
import { createMockChatModel } from "@/lib/server/ai/mock-model";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { createPersona } from "@/lib/server/repos/personas";
import { listMessages } from "@/lib/server/repos/conversations";
import { listCalls } from "@/lib/server/repos/tool-calls";
import {
  claimOccurrence,
  finishRun,
  getSchedule,
  insertSchedule,
  startRun,
  type NewSchedule,
  type RunRow,
  type ScheduleRow,
} from "@/lib/server/repos/schedules";
import {
  addToolSource,
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import { executeScheduledRun } from "@/lib/server/schedules/run";
import { recordRunOutcome } from "@/lib/server/schedules/outcome";
import { runTick } from "@/lib/server/schedules/tick";
import {
  GET as tickGet,
  POST as tickPost,
} from "@/app/api/schedules/tick/route";
import { startFakeMcpServer } from "../fake-mcp/server";
import { chatRequest, seedUser } from "./helpers";

/**
 * 012 PR4 (T021–T025, T033; FR-012 to FR-017, FR-023, FR-028; threat-model SR1–SR4, SR9):
 * the tick claims each scheduled time once, never overlaps or bursts, cleans up crashed
 * runs, keeps to the limits, pauses failing schedules, expires unanswered approvals and
 * refuses anyone without the scheduler's secret.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.EMBEDDING_MODEL = "none";

type Db = Awaited<ReturnType<typeof getDb>>;
const HOUR = 3_600_000;
// Thursday 12 November 2026 08:00 UTC (London is on GMT).
const T = new Date("2026-11-12T08:00:00.000Z");
const at = (ms: number) => new Date(T.getTime() + ms);

let db: Db;
let ownerId: string;
let personaId: string;
let dispatched: string[];
const tick = (now: Date) =>
  runTick(db, {
    now: () => now,
    dispatch: async (runId) => {
      dispatched.push(runId);
    },
  });

beforeAll(async () => {
  db = await getDb();
});
beforeEach(async () => {
  ownerId = await seedUser();
  personaId = (await createPersona(db, ownerId, { name: "Pip" })).id;
  dispatched = [];
});

async function schedule(extra: Partial<NewSchedule> = {}) {
  return insertSchedule(db, ownerId, {
    personaId,
    name: `S ${Math.random().toString(36).slice(2, 8)}`,
    instructions: "Summarise what changed.",
    cadence: { kind: "daily", at: "08:00" },
    timeZone: "UTC",
    nextRunAt: T,
    createdAt: at(-30 * 24 * HOUR),
    ...extra,
  });
}

async function runsOf(s: ScheduleRow): Promise<RunRow[]> {
  return db
    .select()
    .from(scheduledRuns)
    .where(eq(scheduledRuns.scheduleId, s.id))
    .orderBy(scheduledRuns.scheduledFor);
}

// POST is the documented call; GET is what Vercel's legacy `crons` fallback sends (T060).
describe.each([
  ["POST", tickPost],
  ["GET", tickGet],
] as const)("the tick route by %s (SR1, FR-028)", (method, tickRoute) => {
  const saved = process.env.CRON_SECRET;
  afterEach(() => {
    if (saved === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = saved;
  });
  const call = (auth?: string) =>
    tickRoute(
      new Request("http://localhost/api/schedules/tick", {
        method,
        headers: auth ? { authorization: auth } : {},
      }),
    );

  it("refuses everything when no secret is configured, and starts nothing", async () => {
    const s = await schedule({ nextRunAt: at(-60_000) });
    delete process.env.CRON_SECRET;
    const res = await call("Bearer anything-at-all-123");
    expect(res.status).toBe(503);
    expect(await runsOf(s)).toHaveLength(0);
  });

  it("refuses a missing or wrong secret, and starts nothing", async () => {
    const s = await schedule({ nextRunAt: at(-60_000) });
    process.env.CRON_SECRET = "the-right-secret-0123456789";
    for (const auth of [
      undefined,
      "Bearer the-wrong-secret-0123456789",
      "the-right-secret-0123456789",
      "Bearer the-right-secret-012345678",
    ]) {
      const res = await call(auth);
      expect(res.status, String(auth)).toBe(401);
    }
    expect(await runsOf(s)).toHaveLength(0);
  });

  it("with the secret, runs a tick and answers with counts only", async () => {
    process.env.CRON_SECRET = "the-right-secret-0123456789";
    const res = await call("Bearer the-right-secret-0123456789");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(
      [
        "claimed",
        "deliveriesRetried",
        "dispatched",
        // 006: Drive checks run this tick (a count, like the rest).
        "driveChecks",
        "expired",
        "failed",
        "ok",
        "paused",
        "skipped",
      ].sort(),
    );
    expect(JSON.stringify(body)).not.toContain("the-right-secret");
  });
});

describe("claiming (SR2, FR-012, FR-013)", () => {
  it("claims a due time once across repeated and concurrent ticks, and moves to the next", async () => {
    const s = await schedule();
    await tick(at(60_000));
    await tick(at(60_000));
    await Promise.all([tick(at(60_000)), tick(at(60_000))]);
    const runs = await runsOf(s);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      status: "queued",
      occurrence: T.toISOString(),
    });
    expect((await getSchedule(db, ownerId, s.id))?.nextRunAt).toEqual(
      at(24 * HOUR),
    );
  });

  it("dispatches queued runs", async () => {
    // Earlier tests leave queued runs (their dispatcher never starts them); clear them so
    // this run is among the oldest three.
    await db
      .update(scheduledRuns)
      .set({ status: "cancelled", reason: "schedule_deleted" })
      .where(eq(scheduledRuns.status, "queued"));
    const s = await schedule();
    await tick(at(60_000));
    const [run] = await runsOf(s);
    expect(dispatched).toContain(run.id);
  });

  it("skips a time while the previous run is still going", async () => {
    const s = await schedule();
    const manual = (await claimOccurrence(db, ownerId, {
      scheduleId: s.id,
      scheduleName: s.name,
      personaId,
      occurrence: "manual:x",
      scheduledFor: at(-HOUR),
    }))!;
    await startRun(db, ownerId, manual.id, at(-HOUR), at(HOUR));
    await tick(at(60_000));
    const runs = await runsOf(s);
    expect(runs.find((r) => r.occurrence === T.toISOString())).toMatchObject({
      status: "skipped",
      reason: "previous_active",
    });
  });

  it("does nothing before a schedule is due", async () => {
    const s = await schedule();
    await tick(at(-60_000));
    expect(await runsOf(s)).toHaveLength(0);
  });

  it("ignores disabled schedules", async () => {
    const s = await schedule();
    const { updateScheduleRow } = await import("@/lib/server/repos/schedules");
    await updateScheduleRow(db, ownerId, s.id, { enabled: false });
    await tick(at(60_000));
    expect(await runsOf(s)).toHaveLength(0);
  });
});

describe("missed times (FR-014, SR4)", () => {
  it("after an outage runs only the newest time and records the older ones as missed", async () => {
    const s = await schedule({
      cadence: { kind: "every_hours", hours: 1 },
      createdAt: at(-24 * HOUR),
    });
    await tick(at(5 * HOUR + 5 * 60_000));
    const runs = await runsOf(s);
    expect(
      runs.filter((r) => r.status === "queued").map((r) => r.occurrence),
    ).toEqual([at(5 * HOUR).toISOString()]);
    expect(
      runs.filter((r) => r.status === "skipped" && r.reason === "missed"),
    ).toHaveLength(5);
    expect((await getSchedule(db, ownerId, s.id))?.nextRunAt).toEqual(
      at(6 * HOUR),
    );
  });

  it("still runs a time 34 minutes late (the free plan's scheduling delay)", async () => {
    const s = await schedule({
      cadence: { kind: "every_hours", hours: 1 },
      createdAt: at(-24 * HOUR),
    });
    await tick(at(34 * 60_000));
    const [run] = await runsOf(s);
    expect(run).toMatchObject({
      status: "queued",
      occurrence: T.toISOString(),
    });
  });
});

describe("crashed runs (SR3, FR-015)", () => {
  it("fails a run whose lease ran out, and the schedule's next time still runs", async () => {
    const s = await schedule({
      cadence: { kind: "every_hours", hours: 1 },
      createdAt: at(-24 * HOUR),
    });
    const stuck = (await claimOccurrence(db, ownerId, {
      scheduleId: s.id,
      scheduleName: s.name,
      personaId,
      occurrence: at(-HOUR).toISOString(),
      scheduledFor: at(-HOUR),
    }))!;
    await startRun(db, ownerId, stuck.id, at(-HOUR), at(-HOUR + 5 * 60_000));
    await tick(at(60_000));
    const runs = await runsOf(s);
    expect(runs.find((r) => r.id === stuck.id)).toMatchObject({
      status: "failed",
      reason: "did_not_finish",
    });
    expect(runs.find((r) => r.occurrence === T.toISOString())?.status).toBe(
      "queued",
    );
    expect((await getSchedule(db, ownerId, s.id))?.consecutiveFailures).toBe(1);
  });
});

describe("limits (SR4, FR-016, FR-017)", () => {
  it("records the daily cap as skipped", async () => {
    const s = await schedule({
      cadence: { kind: "every_hours", hours: 1 },
      createdAt: at(-24 * HOUR),
      maxRunsPerDay: 1,
    });
    const earlier = (await claimOccurrence(db, ownerId, {
      scheduleId: s.id,
      scheduleName: s.name,
      personaId,
      occurrence: at(-HOUR).toISOString(),
      scheduledFor: at(-HOUR),
    }))!;
    await startRun(db, ownerId, earlier.id, at(-HOUR), at(0));
    await finishRun(db, ownerId, earlier.id, at(-HOUR + 60_000), {
      status: "completed",
    });
    await tick(at(60_000));
    expect(
      (await runsOf(s)).find((r) => r.occurrence === T.toISOString()),
    ).toMatchObject({
      status: "skipped",
      reason: "daily_limit",
    });
  });

  it("records the scheduled-run allowance as skipped", async () => {
    const saved = process.env.RATE_LIMIT_SCHEDULED_RUNS_PER_HOUR;
    process.env.RATE_LIMIT_SCHEDULED_RUNS_PER_HOUR = "0";
    try {
      const s = await schedule();
      await tick(at(60_000));
      expect((await runsOf(s))[0]).toMatchObject({
        status: "skipped",
        reason: "rate_limited",
      });
    } finally {
      if (saved === undefined)
        delete process.env.RATE_LIMIT_SCHEDULED_RUNS_PER_HOUR;
      else process.env.RATE_LIMIT_SCHEDULED_RUNS_PER_HOUR = saved;
    }
  });

  it("pauses a schedule after 3 failures in a row, and a completed run resets the count", async () => {
    const s = await schedule();
    await recordRunOutcome(db, ownerId, s.id, "failed");
    await recordRunOutcome(db, ownerId, s.id, "completed");
    expect((await getSchedule(db, ownerId, s.id))?.consecutiveFailures).toBe(0);
    for (const o of ["failed", "expired", "failed"] as const)
      await recordRunOutcome(db, ownerId, s.id, o);
    const paused = await getSchedule(db, ownerId, s.id);
    expect(paused).toMatchObject({ enabled: false, pausedReason: "failures" });
    await tick(at(60_000));
    expect(await runsOf(s)).toHaveLength(0);
  });
});

describe("approval deadline (FR-023, SR9)", () => {
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  const model = createMockChatModel();
  afterAll(() => fake?.close());

  it("expires an unanswered approval: nothing runs, the card says so, and approving later is refused", async () => {
    fake = await startFakeMcpServer({ requireAuth: "Bearer tick-test" });
    const added = await addToolSource(db, ownerId, {
      personaId,
      name: "Fake notes",
      url: fake.url,
      transport: "http",
      authHeaderName: "Authorization",
      authHeaderValue: "Bearer tick-test",
    });
    if (!added.ok) throw new Error(added.error.message);
    await testToolSource(db, ownerId, { id: added.data.id });
    const [src] = await listToolSourcesWithTools(db, ownerId, personaId);
    await setToolPermission(db, ownerId, {
      toolId: src.tools.find((t) => t.name === "lookup_note")!.id,
      permission: "approval",
    });
    const s = await schedule({
      instructions: 'What does the note titled "Harbor schedule" say?',
      approvalDeadlineHours: 1,
      nextRunAt: at(24 * HOUR),
    });
    const run = (await claimOccurrence(db, ownerId, {
      scheduleId: s.id,
      scheduleName: s.name,
      personaId,
      occurrence: "manual:deadline",
      scheduledFor: T,
    }))!;
    expect(await executeScheduledRun(db, run.id, { model, now: () => T })).toBe(
      "awaiting_approval",
    );
    const [waiting] = await runsOf(s);
    const [call] = await listCalls(db, ownerId, waiting.conversationId!);

    await tick(at(HOUR - 60_000));
    expect((await runsOf(s))[0].status).toBe("awaiting_approval");

    await tick(at(HOUR + 60_000));
    const [expired] = await runsOf(s);
    expect(expired).toMatchObject({
      status: "expired",
      reason: "deadline_passed",
    });
    const [declined] = await listCalls(db, ownerId, waiting.conversationId!);
    expect(declined.status).toBe("declined");
    const messages = await listMessages(db, ownerId, waiting.conversationId!);
    const parts = messages.at(-1)!.parts as Array<Record<string, unknown>>;
    const card = parts.find((p) => p.type === "dynamic-tool") as {
      state: string;
      approval: {
        approved: boolean;
        reason: string;
        descriptor: { decidedBy: string };
      };
    };
    expect(card.state).toBe("approval-responded");
    expect(card.approval).toMatchObject({
      approved: false,
      reason: "Expired, not run",
      descriptor: { decidedBy: "deadline" },
    });

    const late = await handleChat(
      chatRequest({
        conversationId: waiting.conversationId,
        personaId,
        approvals: [{ approvalId: call.approvalId, approved: true }],
      }),
      { db, ownerId, model },
    );
    expect(late.status).toBe(409);
    expect(fake.calls.filter((c) => c.name === "lookup_note")).toHaveLength(0);
    const failures = (await getSchedule(db, ownerId, s.id))
      ?.consecutiveFailures;
    expect(failures).toBe(1);
    void and;
  });
});
