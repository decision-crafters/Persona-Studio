import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { roomRounds, rooms, toolSources, tools } from "@/lib/server/db/schema";
import { deletePersona } from "@/lib/server/persona-delete";
import { createPersona } from "@/lib/server/repos/personas";
import { createRoom } from "@/lib/server/rooms/service";
import { startRound } from "@/lib/server/rooms/rounds";
import { setRoomsEnabled } from "@/lib/server/settings-service";
import { getRoomRun } from "@/lib/server/repos/room-runs";
import {
  getRun,
  listRuns,
  startRun,
  stopRun,
} from "@/lib/server/rooms/runs/service";
import { seedUser } from "./helpers";
import { setupRoom } from "./rooms-helpers";

/**
 * 003 T007, T013, T014 (FR-001–FR-003, FR-008, FR-012): starting, stopping and listing a
 * room's runs. The workflow start and cancel are injected; the workflow itself is tested
 * in tests/workflow/room-run.test.ts.
 */
process.env.RATE_LIMIT_CHAT_PER_10_MIN = "500";

// The approval gate (#173) is switched per test: off refuses a tooled room, on lets it run.
const gate = vi.hoisted(() => ({ approvals: true }));
vi.mock("@/lib/server/mcp/policy", async (orig) => {
  const actual = await orig<typeof import("@/lib/server/mcp/policy")>();
  return {
    ...actual,
    get ROOM_RUN_APPROVALS_REVIEWED() {
      return gate.approvals;
    },
  };
});

describe("room runs: start, stop, list", () => {
  let ctx: Awaited<ReturnType<typeof setupRoom>>;
  const started: string[] = [];
  const cancelled: string[] = [];
  const deps = {
    start: async (runId: string) => {
      started.push(runId);
      return { runId: `wrun-${runId}` };
    },
    cancel: async (workflowRunId: string) => {
      cancelled.push(workflowRunId);
    },
  };
  const room = async (names = ["Keeper", "Gardener"]) =>
    (await setupRoom(names, { db: ctx.db, ownerId: ctx.ownerId })).roomId;
  const start = (roomId: string, extra: Record<string, unknown> = {}) =>
    startRun(
      ctx.db,
      ctx.ownerId,
      { roomId, goal: "Agree on a lamp schedule", ...extra },
      deps,
    );

  beforeAll(async () => {
    ctx = await setupRoom(["Keeper", "Gardener"]);
  });

  it("starts a run: queued, the room held, the workflow started with ids only", async () => {
    const roomId = await room();
    const r = await start(roomId, { limits: { rounds: 2 } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(started.at(-1)).toBe(r.data.runId);
    const row = await getRoomRun(ctx.db, ctx.ownerId, r.data.runId);
    expect(row?.run).toMatchObject({
      status: "queued",
      workflowRunId: `wrun-${r.data.runId}`,
    });
    expect(row?.roomRun).toMatchObject({
      goal: "Agree on a lamp schedule",
      limits: { rounds: 2, minutes: 30, tokens: 200_000 },
      startKind: "manual",
    });
    const [rm] = await ctx.db.select().from(rooms).where(eq(rooms.id, roomId));
    expect(rm.activeRunId).toBe(r.data.runId);
  });

  it("refuses a second run, and a run while a round is going (room_busy)", async () => {
    const roomId = await room();
    expect((await start(roomId)).ok).toBe(true);
    expect(await start(roomId)).toMatchObject({
      ok: false,
      error: { code: "conflict", issues: { reason: "room_busy" } },
    });
    const other = await room();
    const round = await startRound(ctx.db, ctx.ownerId, {
      roomId: other,
      kind: "message",
      message: { id: `u-${randomUUID()}`, text: "Hello" },
    });
    expect(round.ok).toBe(true);
    expect(await start(other)).toMatchObject({
      ok: false,
      error: { code: "conflict", issues: { reason: "room_busy" } },
    });
  });

  it("a round nobody can finish any more doesn't refuse a run (#77)", async () => {
    const roomId = await room();
    const round = await startRound(ctx.db, ctx.ownerId, {
      roomId,
      kind: "message",
      message: { id: `u-${randomUUID()}`, text: "Hello" },
    });
    if (!round.ok) throw new Error(round.error.message);
    await ctx.db
      .update(roomRounds)
      .set({ turnAt: new Date(Date.now() - 3_600_000) })
      .where(eq(roomRounds.id, round.data.roundId));
    expect((await start(roomId)).ok).toBe(true);
  });

  it("refuses an owner round while a run is going (T014)", async () => {
    const roomId = await room();
    expect((await start(roomId)).ok).toBe(true);
    expect(
      await startRound(ctx.db, ctx.ownerId, {
        roomId,
        kind: "message",
        message: { id: `u-${randomUUID()}`, text: "Hello" },
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "conflict", issues: { reason: "run_running" } },
    });
  });

  it("refuses fewer than two members, a bad goal or bad limits, and Rooms turned off", async () => {
    const two = await setupRoom(["Solo", "Leaving"], {
      db: ctx.db,
      ownerId: ctx.ownerId,
    });
    await deletePersona(ctx.db, ctx.ownerId, two.personas.Leaving);
    expect(await start(two.roomId)).toMatchObject({
      ok: false,
      error: { code: "conflict", issues: { reason: "too_few_members" } },
    });
    const ok = await room();
    for (const bad of [
      { goal: "" },
      { goal: "x".repeat(1001) },
      { limits: { rounds: 0 } },
      { limits: { minutes: 500 } },
    ])
      expect(await start(ok, bad)).toMatchObject({
        ok: false,
        error: { code: "invalid_input" },
      });
    const owner2 = await seedUser("Rooms Off");
    const p = [];
    for (const name of ["A", "B"])
      p.push((await createPersona(ctx.db, owner2, { name })).id);
    await setRoomsEnabled(ctx.db, owner2, { enabled: true });
    const r = await createRoom(ctx.db, owner2, { name: "Off", personaIds: p });
    if (!r.ok) throw new Error(r.error.message);
    await setRoomsEnabled(ctx.db, owner2, { enabled: false });
    expect(
      await startRun(
        ctx.db,
        owner2,
        { roomId: r.data.roomId, goal: "Anything" },
        deps,
      ),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("a room whose members have tools turned on runs only with the approval gate on (PR3, #173)", async () => {
    gate.approvals = false;
    const setup = await setupRoom(["Tooled", "Plain"], {
      db: ctx.db,
      ownerId: ctx.ownerId,
    });
    const [source] = await ctx.db
      .insert(toolSources)
      .values({
        id: randomUUID(),
        ownerId: ctx.ownerId,
        personaId: setup.personas.Tooled,
        name: "Notes",
        url: "https://mcp.example/mcp",
      })
      .returning();
    const [tool] = await ctx.db
      .insert(tools)
      .values({
        id: randomUUID(),
        ownerId: ctx.ownerId,
        toolSourceId: source.id,
        name: "lookup_note",
        kind: "read",
        permission: "approval",
      })
      .returning();
    expect(await start(setup.roomId)).toMatchObject({
      ok: false,
      error: {
        code: "conflict",
        issues: { reason: "approvals_pending_support" },
      },
    });
    // A tool turned off doesn't count.
    await ctx.db
      .update(tools)
      .set({ permission: "off" })
      .where(eq(tools.id, tool.id));
    const off = await start(setup.roomId);
    expect(off.ok).toBe(true);
    if (off.ok)
      await stopRun(ctx.db, ctx.ownerId, { runId: off.data.runId }, deps);
    // With the gate on, a tool that needs approval no longer blocks the start.
    gate.approvals = true;
    await ctx.db
      .update(tools)
      .set({ permission: "approval" })
      .where(eq(tools.id, tool.id));
    expect((await start(setup.roomId)).ok).toBe(true);
  });

  it("stop ends the run, cancels the workflow and frees the room; a second stop changes nothing", async () => {
    const roomId = await room();
    const r = await start(roomId);
    if (!r.ok) throw new Error(r.error.message);
    const first = await stopRun(
      ctx.db,
      ctx.ownerId,
      { runId: r.data.runId },
      deps,
    );
    expect(first).toMatchObject({ ok: true, data: { status: "stopped" } });
    expect(cancelled.at(-1)).toBe(`wrun-${r.data.runId}`);
    const row = await getRoomRun(ctx.db, ctx.ownerId, r.data.runId);
    expect(row?.roomRun.endReason).toBe("stopped");
    expect(row?.run.stopRequested).toBe(true);
    const [rm] = await ctx.db.select().from(rooms).where(eq(rooms.id, roomId));
    expect(rm.activeRunId).toBeNull();
    const n = cancelled.length;
    expect(
      await stopRun(ctx.db, ctx.ownerId, { runId: r.data.runId }, deps),
    ).toMatchObject({ ok: true, data: { status: "stopped" } });
    expect(cancelled.length).toBe(n);
    // The room is free for the next run.
    expect((await start(roomId)).ok).toBe(true);
  });

  it("lists a room's runs newest first, and opens one", async () => {
    const roomId = await room();
    const a = await start(roomId);
    if (!a.ok) throw new Error(a.error.message);
    await stopRun(ctx.db, ctx.ownerId, { runId: a.data.runId }, deps);
    const b = await start(roomId);
    if (!b.ok) throw new Error(b.error.message);
    const list = await listRuns(ctx.db, ctx.ownerId, { roomId });
    expect(list.ok && list.data.runs.map((x) => x.id)).toEqual([
      b.data.runId,
      a.data.runId,
    ]);
    const one = await getRun(ctx.db, ctx.ownerId, { runId: b.data.runId });
    expect(one).toMatchObject({
      ok: true,
      data: {
        id: b.data.runId,
        roomId,
        goal: "Agree on a lamp schedule",
        status: "queued",
        endReason: null,
        roundsDone: 0,
      },
    });
    // The engine's run id never leaves the server.
    expect(JSON.stringify(one)).not.toContain("wrun-");
  });
});
