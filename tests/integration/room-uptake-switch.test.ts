import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { roomRounds, rooms } from "@/lib/server/db/schema";
import { createRoom, getRoom, setRoomUptake } from "@/lib/server/rooms/service";
import { stopRound } from "@/lib/server/rooms/rounds";
import { beginRunRound } from "@/lib/server/rooms/runs/steps";
import { startRun } from "@/lib/server/rooms/runs/service";
import { upsertMessage } from "@/lib/server/repos/conversations";
import { getRoomConversation } from "@/lib/server/repos/rooms";
import { setRoomsEnabled } from "@/lib/server/settings-service";
import * as uptake from "@/lib/server/rooms/uptake";
import { roomCtx, roomModel, setupRoom } from "./rooms-helpers";
import { seedUser } from "./helpers";

/** 021 T005 (FR-001, FR-002; plan D6, D8; UP6). */
const gate = vi.hoisted(() => ({ ready: false }));
vi.mock("@/lib/server/rooms/uptake", async (orig) => {
  const real = await orig<typeof import("@/lib/server/rooms/uptake")>();
  return Object.defineProperty({ ...real }, "ROOM_UPTAKE_READY", {
    get: () => gate.ready,
  });
});
vi.mock("@/lib/server/mcp/policy", async (orig) => ({
  ...(await orig<typeof import("@/lib/server/mcp/policy")>()),
  ROOM_RUN_CONTROLS_REVIEWED: false,
}));

describe("the uptake setting", () => {
  let ctx: Awaited<ReturnType<typeof setupRoom>>;
  beforeAll(async () => {
    ctx = await setupRoom(["Keeper", "Gardener"]);
  });
  const roomRow = async () =>
    (await ctx.db.select().from(rooms).where(eq(rooms.id, ctx.roomId)))[0];
  const roundUptake = async (id: string) =>
    (await ctx.db.select().from(roomRounds).where(eq(roomRounds.id, id)))[0]
      .uptake;
  const set = (on: boolean, ownerId = ctx.ownerId) =>
    setRoomUptake(ctx.db, ownerId, { roomId: ctx.roomId, on });
  const start = async () => {
    const room = roomCtx(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
      roomModel(["Keeper", "Gardener"]).model,
    );
    const r = await room.start({});
    if (!r.ok) throw new Error(r.error.message);
    return r.data.roundId;
  };
  const stop = (roundId: string) =>
    stopRound(ctx.db, ctx.ownerId, { roomId: ctx.roomId, roundId });

  const newRoom = async () => {
    const made = await createRoom(ctx.db, ctx.ownerId, {
      name: "Another",
      personaIds: Object.values(ctx.personas),
    });
    if (!made.ok) throw new Error(made.error.message);
    const [row] = await ctx.db
      .select()
      .from(rooms)
      .where(eq(rooms.id, made.data.roomId));
    return row;
  };
  it("is on for a new room (T030), and creating one changes no other room", async () => {
    gate.ready = true;
    await set(false);
    expect((await newRoom()).uptake).toBe(true);
    expect((await roomRow()).uptake).toBe(false);
  });
  it("is off for a room created while the gate is false, also once it returns", async () => {
    gate.ready = false;
    const made = await newRoom();
    expect(made.uptake).toBe(false);
    gate.ready = true;
    const [later] = await ctx.db
      .select()
      .from(rooms)
      .where(eq(rooms.id, made.id));
    expect(later.uptake).toBe(false);
  });
  it("creating a room can't choose it: the input has no such field", async () => {
    for (const ready of [true, false]) {
      gate.ready = ready;
      const made = await createRoom(ctx.db, ctx.ownerId, {
        name: "Forged",
        personaIds: Object.values(ctx.personas),
        uptake: !ready,
      });
      if (!made.ok) throw new Error(made.error.message);
      const [row] = await ctx.db
        .select()
        .from(rooms)
        .where(eq(rooms.id, made.data.roomId));
      expect(row.uptake).toBe(ready);
    }
  });
  it("the owner can turn a new room off, and its next round is off", async () => {
    gate.ready = true;
    await set(true);
    await set(false);
    const id = await start();
    expect(await roundUptake(id)).toBe(false);
    await stop(id);
  });

  it("the migration leaves existing rooms and rounds off and changes nothing else", () => {
    const sql = readFileSync("drizzle/0025_room_uptake.sql", "utf8");
    const statements = sql
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean);
    expect(statements.sort()).toEqual([
      'ALTER TABLE "room_rounds" ADD COLUMN "uptake" boolean DEFAULT false NOT NULL;',
      'ALTER TABLE "rooms" ADD COLUMN "uptake" boolean DEFAULT false NOT NULL;',
    ]);
  });

  it("can't be turned on while it isn't ready; it ships ready", async () => {
    gate.ready = false;
    expect((await set(true)).ok).toBe(false);
    expect((await roomRow()).uptake).toBe(false);
    const real = await vi.importActual<typeof uptake>(
      "@/lib/server/rooms/uptake",
    );
    expect(real.ROOM_UPTAKE_READY).toBe(true);
  });

  it("is the owner's, validated, and needs Rooms on", async () => {
    gate.ready = true;
    const other = await seedUser();
    await setRoomsEnabled(ctx.db, other, { enabled: true });
    expect((await set(true, other)).ok).toBe(false);
    expect((await roomRow()).uptake).toBe(false);
    for (const bad of [
      {},
      { roomId: ctx.roomId },
      { roomId: ctx.roomId, on: "yes" },
      { roomId: randomUUID(), on: true },
    ])
      expect((await setRoomUptake(ctx.db, ctx.ownerId, bad)).ok).toBe(false);
    await setRoomsEnabled(ctx.db, ctx.ownerId, { enabled: false });
    expect((await set(true)).ok).toBe(false);
    await setRoomsEnabled(ctx.db, ctx.ownerId, { enabled: true });
    expect(await set(true)).toMatchObject({ ok: true, data: { on: true } });
    expect((await roomRow()).uptake).toBe(true);
  });

  it("while the gate is false a room can be turned off, never on, and stays off after it", async () => {
    gate.ready = true;
    await set(true);
    gate.ready = false;
    expect((await set(true)).ok).toBe(false);
    const other = await seedUser();
    await setRoomsEnabled(ctx.db, other, { enabled: true });
    expect((await set(false, other)).ok).toBe(false);
    expect((await roomRow()).uptake).toBe(true);
    expect(await set(false)).toMatchObject({ ok: true, data: { on: false } });
    expect((await roomRow()).uptake).toBe(false);
    // The gate returns: nothing resumes by itself.
    gate.ready = true;
    const id = await start();
    expect(await roundUptake(id)).toBe(false);
    await stop(id);
  });

  it("the page shows the switch when it's ready, or to turn a room off", async () => {
    const shown = async () => {
      const r = await getRoom(ctx.db, ctx.ownerId, { roomId: ctx.roomId });
      return r.ok ? r.data.uptakeSwitch : "error";
    };
    gate.ready = true;
    await set(true);
    expect(await shown()).toBe("on-off");
    gate.ready = false;
    expect(await shown()).toBe("off-only");
    await set(false);
    expect(await shown()).toBeNull();
    gate.ready = true;
    expect(await shown()).toBe("on-off");
  });

  it("the gate is an off switch: rooms already on start their next rounds off", async () => {
    gate.ready = true;
    await set(true);
    const running = await start();
    gate.ready = false;
    // A running round keeps its setting (FR-002); the room's own setting is kept too.
    expect(await roundUptake(running)).toBe(true);
    await stop(running);
    const next = await start();
    expect(await roundUptake(next)).toBe(false);
    await ctx.db
      .update(roomRounds)
      .set({ status: "complete" })
      .where(eq(roomRounds.id, next));
    expect((await roomRow()).uptake).toBe(true);
    const r = await getRoom(ctx.db, ctx.ownerId, { roomId: ctx.roomId });
    expect(r.ok && r.data.discussSuggested).toBe(false);
    await ctx.db
      .update(rooms)
      .set({ activeRoundId: null })
      .where(eq(rooms.id, ctx.roomId));
    gate.ready = true;
    const back = await start();
    expect(await roundUptake(back)).toBe(true);
    await stop(back);
    await set(false);
  });

  it("each owner's round keeps the setting it started with", async () => {
    gate.ready = true;
    await set(true);
    const on = await start();
    await set(false);
    expect(await roundUptake(on)).toBe(true);
    await stop(on);
    const off = await start();
    await set(true);
    expect(await roundUptake(off)).toBe(false);
    await stop(off);
  });

  it("each of a run's rounds does too", async () => {
    gate.ready = true;
    await set(true);
    const run = await startRun(
      ctx.db,
      ctx.ownerId,
      {
        roomId: ctx.roomId,
        goal: "Agree on a lamp schedule",
        limits: { rounds: 2 },
      },
      { start: async (id) => ({ runId: `w-${id}` }), cancel: async () => {} },
    );
    if (!run.ok) throw new Error(run.error.message);
    const { roundId } = await beginRunRound(run.data.runId, 1);
    await set(false);
    expect(await roundUptake(roundId)).toBe(true);
    const conversation = await getRoomConversation(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
    );
    await upsertMessage(ctx.db, ctx.ownerId, conversation!.id, {
      id: randomUUID(),
      role: "assistant",
      parts: [{ type: "text", text: "A view." }],
      metadata: {
        grounded: false,
        invalidMarkers: [],
        model: "mock",
        status: "complete",
        createdAt: new Date().toISOString(),
        roomRoundId: roundId,
        roomTurn: "reply",
      },
      authorPersonaId: ctx.personas.Keeper,
    });
    await ctx.db
      .update(rooms)
      .set({ activeRoundId: null })
      .where(eq(rooms.id, ctx.roomId));
    const second = await beginRunRound(run.data.runId, 2);
    expect(await roundUptake(second.roundId)).toBe(false);
  });

  it("the off switch covers a run's rounds: the next one is off, and none starts on", async () => {
    const begin = async () => {
      // A room of its own: a run's lock doesn't hold the other tests' room.
      const own = await setupRoom(["Keeper", "Gardener"]);
      await own.db
        .update(rooms)
        .set({ uptake: true })
        .where(eq(rooms.id, own.roomId));
      const run = await startRun(
        own.db,
        own.ownerId,
        {
          roomId: own.roomId,
          goal: "Agree on a lamp schedule",
          limits: { rounds: 2 },
        },
        { start: async (id) => ({ runId: `w-${id}` }), cancel: async () => {} },
      );
      if (!run.ok) throw new Error(run.error.message);
      const round = async (position: number) => {
        const { roundId } = await beginRunRound(run.data.runId, position);
        const on = await roundUptake(roundId);
        const c = await getRoomConversation(own.db, own.ownerId, own.roomId);
        await upsertMessage(own.db, own.ownerId, c!.id, {
          id: randomUUID(),
          role: "assistant",
          parts: [{ type: "text", text: "A view." }],
          metadata: {
            grounded: false,
            invalidMarkers: [],
            model: "mock",
            status: "complete",
            createdAt: new Date().toISOString(),
            roomRoundId: roundId,
            roomTurn: "reply",
          },
          authorPersonaId: own.personas.Keeper,
        });
        await own.db
          .update(rooms)
          .set({ activeRoundId: null })
          .where(eq(rooms.id, own.roomId));
        // What the run's first round recorded doesn't change when the gate does.
        return { on, still: () => roundUptake(roundId) };
      };
      return round;
    };
    gate.ready = true;
    const during = await begin();
    const first = await during(1);
    expect(first.on).toBe(true);
    gate.ready = false;
    expect((await during(2)).on).toBe(false);
    expect(await first.still()).toBe(true);
    const after = await begin();
    expect((await after(1)).on).toBe(false);
    expect((await after(2)).on).toBe(false);
    // Control: with the gate on, both of a run's rounds are on.
    gate.ready = true;
    const control = await begin();
    expect((await control(1)).on).toBe(true);
    expect((await control(2)).on).toBe(true);
  });
});
