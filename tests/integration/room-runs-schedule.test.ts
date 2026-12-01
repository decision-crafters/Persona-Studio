import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { roomRounds, scheduledRuns } from "@/lib/server/db/schema";
import { getRoomRun } from "@/lib/server/repos/room-runs";
import { getRunById, getSchedule } from "@/lib/server/repos/schedules";
import { setRoomsEnabled } from "@/lib/server/settings-service";
import { startRound } from "@/lib/server/rooms/rounds";
import { deleteRoom } from "@/lib/server/rooms/service";
import { startRun, stopRun } from "@/lib/server/rooms/runs/service";
import { beginRoomRun, endRun } from "@/lib/server/rooms/runs/steps";
import { clearAwaiting, markAwaiting } from "@/lib/server/rooms/runs/approvals";
import {
  createSchedule,
  listRuns,
  listSchedules,
  runScheduleNow,
  updateSchedule,
} from "@/lib/server/schedules/service";
import { executeScheduledRun } from "@/lib/server/schedules/run";
import { runTick } from "@/lib/server/schedules/tick";
import { setupRoom } from "./rooms-helpers";

/**
 * 003 T028 (US4; FR-016, FR-017; SC-006; threat row RN7): a schedule that targets a room.
 * Each due time starts at most one room run; a busy room is skipped; a deleted room or
 * Rooms off pauses the schedule; the scheduled run follows its room run; the daily cap
 * counts room runs. The room run's workflow is replaced by a recorder.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.AI_PROVIDER = "mock";

const HOUR = 3_600_000;
// Thursday 12 November 2026 08:00 UTC (London is on GMT).
const T = new Date("2026-11-12T08:00:00.000Z");
const at = (ms: number) => new Date(T.getTime() + ms);
const fakeStart = async (runId: string) => ({ runId: `wrun-${runId}` });

describe("room schedules", () => {
  let ctx: Awaited<ReturnType<typeof setupRoom>>;
  let dispatched: string[];
  const tick = (now: Date) =>
    runTick(ctx.db, {
      now: () => now,
      dispatch: async (id) => {
        dispatched.push(id);
      },
    });
  const roomSchedule = async (extra: Record<string, unknown> = {}) => {
    const r = await createSchedule(
      ctx.db,
      ctx.ownerId,
      {
        roomId: ctx.roomId,
        name: "Weekly priorities",
        instructions: "Review last week's notes and agree priorities",
        cadence: { kind: "daily", at: "09:00" },
        timeZone: "Europe/London",
        roomRunLimits: { rounds: 2 },
        ...extra,
      },
      { now: () => T },
    );
    if (!r.ok) throw new Error(r.error.message);
    return r.data;
  };
  const runsOf = (scheduleId: string) =>
    ctx.db
      .select()
      .from(scheduledRuns)
      .where(
        and(
          eq(scheduledRuns.ownerId, ctx.ownerId),
          eq(scheduledRuns.scheduleId, scheduleId),
        ),
      );

  beforeEach(async () => {
    ctx = await setupRoom(["Keeper", "Gardener"]);
    dispatched = [];
  });

  it("saves a room schedule with its goal and run limits; refuses what a room can't run", async () => {
    const s = await roomSchedule();
    expect(s).toMatchObject({
      targetKind: "room",
      roomId: ctx.roomId,
      personaId: null,
      instructions: "Review last week's notes and agree priorities",
      roomRunLimits: { rounds: 2, minutes: 30, tokens: 200_000 },
    });
    const listed = await listSchedules(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
    });
    expect(listed.ok && listed.data.map((x) => x.id)).toEqual([s.id]);
    const base = {
      roomId: ctx.roomId,
      name: "Another",
      instructions: "Agree priorities",
      cadence: { kind: "daily", at: "09:00" },
      timeZone: "Europe/London",
    };
    const refused = await Promise.all([
      createSchedule(ctx.db, ctx.ownerId, {
        ...base,
        name: "Weekly priorities",
      }),
      createSchedule(ctx.db, ctx.ownerId, {
        ...base,
        instructions: "x".repeat(1001),
      }),
      createSchedule(ctx.db, ctx.ownerId, {
        ...base,
        mode: "goal",
        goalText: "Done",
        maxRuns: 2,
      }),
      createSchedule(ctx.db, ctx.ownerId, {
        ...base,
        roomRunLimits: { rounds: 99 },
      }),
    ]);
    expect(refused.map((r) => r.ok)).toEqual([false, false, false, false]);
    await setRoomsEnabled(ctx.db, ctx.ownerId, { enabled: false });
    expect((await createSchedule(ctx.db, ctx.ownerId, base)).ok).toBe(false);
  });

  it("editing a room schedule can change its goal and limits, and lists its runs (PR5b)", async () => {
    const s = await roomSchedule();
    const fields = {
      id: s.id,
      name: s.name,
      instructions: "Agree the winter priorities",
      cadence: s.cadence,
      timeZone: s.timeZone,
    };
    const now = { now: () => T };
    const edited = await updateSchedule(
      ctx.db,
      ctx.ownerId,
      { ...fields, roomRunLimits: { rounds: 4, minutes: 20 } },
      now,
    );
    expect(edited.ok && edited.data).toMatchObject({
      instructions: "Agree the winter priorities",
      roomRunLimits: { rounds: 4, minutes: 20, tokens: 200_000 },
    });
    // Leaving the limits out keeps them; goal mode and bad limits are refused.
    const kept = await updateSchedule(ctx.db, ctx.ownerId, fields, now);
    expect(kept.ok && kept.data.roomRunLimits).toEqual({
      rounds: 4,
      minutes: 20,
      tokens: 200_000,
    });
    expect(
      (
        await updateSchedule(ctx.db, ctx.ownerId, {
          ...fields,
          mode: "goal",
          goalText: "Done",
          maxRuns: 2,
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await updateSchedule(ctx.db, ctx.ownerId, {
          ...fields,
          roomRunLimits: { minutes: 1 },
        })
      ).ok,
    ).toBe(false);
    await tick(at(HOUR + 60_000));
    const runs = await listRuns(ctx.db, ctx.ownerId, { roomId: ctx.roomId });
    expect(runs.ok && runs.data.map((r) => r.roomId)).toEqual([ctx.roomId]);
  });

  it("each due time starts one room run, even when two ticks overlap (RN7, SC-006)", async () => {
    const s = await roomSchedule();
    await Promise.all([tick(at(HOUR + 60_000)), tick(at(HOUR + 60_000))]);
    const rows = await runsOf(s.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      status: "queued",
      roomId: ctx.roomId,
      personaId: null,
    });
    await executeScheduledRun(ctx.db, rows[0].id, {
      now: () => at(HOUR + 90_000),
      startRoomWorkflow: fakeStart,
    });
    // A second delivery of the same run starts nothing.
    await executeScheduledRun(ctx.db, rows[0].id, {
      startRoomWorkflow: fakeStart,
    });
    const run = await getRunById(ctx.db, rows[0].id);
    expect(run?.status).toBe("running");
    expect(run!.leaseUntil!.getTime()).toBe(
      at(HOUR + 90_000).getTime() + (30 + 15) * 60_000,
    );
    const { roomRuns: started } = await import("@/lib/server/db/schema");
    const linked = await ctx.db
      .select()
      .from(started)
      .where(eq(started.scheduledRunId, rows[0].id));
    expect(linked).toHaveLength(1);
    expect(linked[0]).toMatchObject({
      startKind: "schedule",
      goal: "Review last week's notes and agree priorities",
      limits: { rounds: 2, minutes: 30, tokens: 200_000 },
    });
    await endRun(linked[0].runId, "stopped");
  });

  it("skips a time while the room is busy with a run or round", async () => {
    const s = await roomSchedule();
    const manual = await startRun(
      ctx.db,
      ctx.ownerId,
      { roomId: ctx.roomId, goal: "Something else" },
      { start: fakeStart, cancel: async () => {} },
    );
    if (!manual.ok) throw new Error(manual.error.message);
    await tick(at(HOUR + 60_000));
    const rows = await runsOf(s.id);
    expect(rows.map((r) => [r.status, r.reason])).toEqual([
      ["skipped", "room_busy"],
    ]);
    // Nothing of this schedule's was started (the tick dispatches every owner's queue).
    expect(dispatched.filter((id) => rows.some((r) => r.id === id))).toEqual(
      [],
    );
    await endRun(manual.data.runId, "stopped");
  });

  it("a round nobody can finish any more doesn't skip it (#77)", async () => {
    const s = await roomSchedule();
    const round = await startRound(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      kind: "message",
      message: { id: `u-${randomBytes(6).toString("hex")}`, text: "Hello" },
    });
    if (!round.ok) throw new Error(round.error.message);
    await ctx.db
      .update(roomRounds)
      .set({ turnAt: new Date(Date.now() - HOUR) })
      .where(eq(roomRounds.id, round.data.roundId));
    await tick(at(HOUR + 60_000));
    expect((await runsOf(s.id)).map((r) => r.status)).toEqual(["queued"]);
  });

  it("pauses without starting when its room is deleted or Rooms is off", async () => {
    const gone = await roomSchedule();
    expect(
      (
        await deleteRoom(ctx.db, ctx.ownerId, {
          roomId: ctx.roomId,
          confirm: true,
        })
      ).ok,
    ).toBe(true);
    await tick(at(HOUR + 60_000));
    expect(await runsOf(gone.id)).toHaveLength(0);
    expect(await getSchedule(ctx.db, ctx.ownerId, gone.id)).toMatchObject({
      enabled: false,
      pausedReason: "target_missing",
    });

    ctx = await setupRoom(["Keeper", "Gardener"]);
    const off = await roomSchedule();
    await setRoomsEnabled(ctx.db, ctx.ownerId, { enabled: false });
    await tick(at(HOUR + 60_000));
    expect(await runsOf(off.id)).toHaveLength(0);
    expect(await getSchedule(ctx.db, ctx.ownerId, off.id)).toMatchObject({
      enabled: false,
      pausedReason: "rooms_off",
    });
  });

  it("the scheduled run follows its room run: waiting, running again, and its end", async () => {
    const s = await roomSchedule({ approvalDeadlineHours: 6 });
    await tick(at(HOUR + 60_000));
    const [row] = await runsOf(s.id);
    await executeScheduledRun(ctx.db, row.id, { startRoomWorkflow: fakeStart });
    const { roomRuns: rr } = await import("@/lib/server/db/schema");
    const [room] = await ctx.db
      .select()
      .from(rr)
      .where(eq(rr.scheduledRunId, row.id));
    await beginRoomRun(room.runId);

    const pause = await markAwaiting(room.runId, "round", 0, 1);
    expect("deadline" in pause).toBe(true);
    const waiting = await getRunById(ctx.db, row.id);
    expect(waiting?.status).toBe("awaiting_approval");
    const hours = (waiting!.approvalDeadline!.getTime() - Date.now()) / HOUR;
    expect(hours).toBeGreaterThan(5.9);
    expect(hours).toBeLessThanOrEqual(6);

    await clearAwaiting(room.runId);
    // (The owner's decision moves the room run itself back to running.)
    const resumed = await getRunById(ctx.db, row.id);
    expect(resumed).toMatchObject({
      status: "running",
      approvalDeadline: null,
    });
    expect(resumed?.leaseUntil).not.toBeNull();

    await endRun(room.runId, "round_limit");
    expect(await getRunById(ctx.db, row.id)).toMatchObject({
      status: "completed",
    });
    // A stopped room run cancels its scheduled run.
    const again = await runScheduleNow(
      ctx.db,
      ctx.ownerId,
      { id: s.id },
      { dispatch: async () => {} },
    );
    if (!again.ok) throw new Error(again.error.message);
    await executeScheduledRun(ctx.db, again.data.runId, {
      startRoomWorkflow: fakeStart,
    });
    const [second] = await ctx.db
      .select()
      .from(rr)
      .where(eq(rr.scheduledRunId, again.data.runId));
    await stopRun(
      ctx.db,
      ctx.ownerId,
      { runId: second.runId },
      { cancel: async () => {} },
    );
    expect(await getRunById(ctx.db, again.data.runId)).toMatchObject({
      status: "cancelled",
    });
    expect(
      (await getRoomRun(ctx.db, ctx.ownerId, second.runId))?.roomRun.endReason,
    ).toBe("stopped");
  });

  it("the daily cap counts room runs", async () => {
    const s = await roomSchedule({ maxRunsPerDay: 1 });
    const first = await runScheduleNow(
      ctx.db,
      ctx.ownerId,
      { id: s.id },
      { dispatch: async () => {}, now: () => new Date() },
    );
    expect(first.ok).toBe(true);
    if (first.ok)
      await executeScheduledRun(ctx.db, first.data.runId, {
        startRoomWorkflow: fakeStart,
      });
    const [room] = await (async () => {
      const { roomRuns: rr } = await import("@/lib/server/db/schema");
      return ctx.db
        .select()
        .from(rr)
        .where(eq(rr.scheduledRunId, first.ok ? first.data.runId : ""));
    })();
    await endRun(room.runId, "round_limit");
    const second = await runScheduleNow(
      ctx.db,
      ctx.ownerId,
      { id: s.id },
      { dispatch: async () => {}, now: () => new Date() },
    );
    expect(!second.ok && second.error.code).toBe("limit_exceeded");
  });
});
