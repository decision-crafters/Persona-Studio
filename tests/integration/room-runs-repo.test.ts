import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import {
  personaSchedules,
  roomRounds,
  roomRuns,
  rooms,
  runs,
  scheduledRuns,
} from "@/lib/server/db/schema";
import { createPersona } from "@/lib/server/repos/personas";
import {
  addRoomRunUsage,
  claimRoomForRun,
  createRoomRun,
  endRoomRun,
  getRoomRun,
  linkRoundToRun,
  listRoomRuns,
  releaseRoomFromRun,
  setRoomRunStatus,
  setRoomRunTyping,
} from "@/lib/server/repos/room-runs";
import { setRoomsEnabled } from "@/lib/server/settings-service";
import { createRoom, deleteRoom } from "@/lib/server/rooms/service";
import { seedUser } from "./helpers";

/**
 * 003 T001 (data-model.md, FR-003, RN4): room runs share 007's `runs` table (kind 'room')
 * with a `room_runs` child row. One active run per room; every transition is conditional.
 */
describe("room runs: schema and repo", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personas: string[];

  const room = async () => {
    const r = await createRoom(db, ownerId, {
      name: `Room ${randomUUID().slice(0, 6)}`,
      personaIds: personas.slice(0, 2),
    });
    if (!r.ok) throw new Error(r.error.message);
    return r.data.roomId;
  };
  const newRun = (roomId: string, goal = "Agree on a lamp schedule") =>
    createRoomRun(db, ownerId, {
      roomId,
      goal,
      limits: { rounds: 3, minutes: 30, tokens: 200_000 },
    });

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser("Room Runs Repo");
    personas = [];
    for (const name of ["Keeper", "Gardener", "Host"])
      personas.push((await createPersona(db, ownerId, { name })).id);
    expect((await setRoomsEnabled(db, ownerId, { enabled: true })).ok).toBe(
      true,
    );
  });

  it("creates a run row (kind room, queued) and its room_runs row with defaults", async () => {
    const roomId = await room();
    const { runId } = await newRun(roomId);
    const found = await getRoomRun(db, ownerId, runId);
    expect(found?.run).toMatchObject({
      kind: "room",
      status: "queued",
      personaId: null,
      stopRequested: false,
    });
    expect(found?.roomRun).toMatchObject({
      roomId,
      goal: "Agree on a lamp schedule",
      startKind: "manual",
      limits: { rounds: 3, minutes: 30, tokens: 200_000 },
      roundsDone: 0,
      tokensUsed: 0,
      activeMs: 0,
      endReason: null,
      endedAt: null,
    });
  });

  it("allows one run that hasn't ended per room", async () => {
    const roomId = await room();
    await newRun(roomId);
    await expect(newRun(roomId)).rejects.toThrow();
    // Another room is unaffected.
    await expect(newRun(await room())).resolves.toHaveProperty("runId");
  });

  it("requires an end reason exactly when the run has ended", async () => {
    const roomId = await room();
    const { runId } = await newRun(roomId);
    await expect(
      db
        .update(roomRuns)
        .set({ endedAt: new Date() })
        .where(eq(roomRuns.runId, runId)),
    ).rejects.toThrow();
    await expect(
      db
        .update(roomRuns)
        .set({ endReason: "stopped" })
        .where(eq(roomRuns.runId, runId)),
    ).rejects.toThrow();
    // Ending it frees the room for the next run.
    expect(await endRoomRun(db, ownerId, runId, "stopped")).toBe(true);
    expect(await endRoomRun(db, ownerId, runId, "failed")).toBe(false);
    const after = await getRoomRun(db, ownerId, runId);
    expect(after?.roomRun).toMatchObject({ endReason: "stopped" });
    expect(after?.roomRun.endedAt).toBeInstanceOf(Date);
    expect(after?.run.status).toBe("stopped");
    await expect(newRun(roomId)).resolves.toHaveProperty("runId");
  });

  it("maps end reasons to the shared run status", async () => {
    const cases = [
      ["goal_met", "complete"],
      ["round_limit", "complete"],
      ["token_limit", "complete"],
      ["time_limit", "complete"],
      ["stopped", "stopped"],
      ["expired", "failed"],
      ["failed", "failed"],
      ["too_few_members", "stopped"],
      ["rooms_off", "stopped"],
    ] as const;
    for (const [reason, status] of cases) {
      const { runId } = await newRun(await room());
      await endRoomRun(db, ownerId, runId, reason);
      expect((await getRoomRun(db, ownerId, runId))?.run.status).toBe(status);
    }
  });

  it("sets and clears the room's active run with conditional updates", async () => {
    const roomId = await room();
    const { runId } = await newRun(roomId);
    expect(await claimRoomForRun(db, ownerId, roomId, runId)).toBe(true);
    expect(await claimRoomForRun(db, ownerId, roomId, "other-run")).toBe(false);
    const [r] = await db.select().from(rooms).where(eq(rooms.id, roomId));
    expect(r.activeRunId).toBe(runId);
    // Only the run that holds it can release it.
    expect(await releaseRoomFromRun(db, ownerId, roomId, "other-run")).toBe(
      false,
    );
    expect(await releaseRoomFromRun(db, ownerId, roomId, runId)).toBe(true);
    // A room with a round going can't be claimed by a run.
    await db
      .update(rooms)
      .set({ activeRoundId: "a-round" })
      .where(eq(rooms.id, roomId));
    expect(await claimRoomForRun(db, ownerId, roomId, runId)).toBe(false);
    await db
      .update(rooms)
      .set({ activeRoundId: null })
      .where(eq(rooms.id, roomId));
  });

  it("ending a run also releases its room", async () => {
    const roomId = await room();
    const { runId } = await newRun(roomId);
    await claimRoomForRun(db, ownerId, roomId, runId);
    await endRoomRun(db, ownerId, runId, "round_limit");
    const [r] = await db.select().from(rooms).where(eq(rooms.id, roomId));
    expect(r.activeRunId).toBeNull();
  });

  it("moves status only from the given states, and never out of an ended run", async () => {
    const { runId } = await newRun(await room());
    expect(
      await setRoomRunStatus(db, ownerId, runId, ["queued"], "running"),
    ).toBe(true);
    expect(
      await setRoomRunStatus(db, ownerId, runId, ["queued"], "running"),
    ).toBe(false);
    const started = (await getRoomRun(db, ownerId, runId))!.run.startedAt;
    expect(
      await setRoomRunStatus(
        db,
        ownerId,
        runId,
        ["running"],
        "awaiting_approval",
      ),
    ).toBe(true);
    // Resuming keeps the original start time.
    expect(
      await setRoomRunStatus(
        db,
        ownerId,
        runId,
        ["awaiting_approval"],
        "running",
      ),
    ).toBe(true);
    expect((await getRoomRun(db, ownerId, runId))!.run.startedAt).toEqual(
      started,
    );
    await endRoomRun(db, ownerId, runId, "stopped");
    expect(
      await setRoomRunStatus(db, ownerId, runId, ["running"], "running"),
    ).toBe(false);
  });

  it("adds usage atomically and records typing", async () => {
    const { runId } = await newRun(await room());
    await Promise.all([
      addRoomRunUsage(db, ownerId, runId, { tokens: 1000, activeMs: 500 }),
      addRoomRunUsage(db, ownerId, runId, { tokens: 250, activeMs: 100 }),
      addRoomRunUsage(db, ownerId, runId, { rounds: 1 }),
    ]);
    const until = new Date(Date.now() + 20_000);
    await setRoomRunTyping(db, ownerId, runId, until);
    expect((await getRoomRun(db, ownerId, runId))!.roomRun).toMatchObject({
      tokensUsed: 1250,
      activeMs: 600,
      roundsDone: 1,
      typingUntil: until,
    });
  });

  it("stores a round's run and position", async () => {
    const roomId = await room();
    const { runId } = await newRun(roomId);
    const roundId = randomUUID();
    await db.insert(roomRounds).values({
      id: roundId,
      ownerId,
      roomId,
      kind: "message",
      style: "independent",
      speakers: [],
    });
    expect(await linkRoundToRun(db, ownerId, roundId, runId, 2)).toBe(true);
    const [round] = await db
      .select()
      .from(roomRounds)
      .where(eq(roomRounds.id, roundId));
    expect(round).toMatchObject({ runId, runPosition: 2 });
  });

  it("lists a room's runs newest first, a page at a time", async () => {
    const roomId = await room();
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const { runId } = await newRun(roomId, `Goal ${i}`);
      ids.push(runId);
      await endRoomRun(db, ownerId, runId, "round_limit");
    }
    const page1 = await listRoomRuns(db, ownerId, roomId, { limit: 2 });
    expect(page1.map((r) => r.run.id)).toEqual([ids[2], ids[1]]);
    const page2 = await listRoomRuns(db, ownerId, roomId, {
      limit: 2,
      before: page1.at(-1)!.roomRun.createdAt,
    });
    expect(page2.map((r) => r.run.id)).toEqual([ids[0]]);
  });

  it("scheduled_runs accepts a room target only with no persona, and keeps history when the room goes", async () => {
    const roomId = await room();
    const scheduleId = randomUUID();
    await db.insert(personaSchedules).values({
      id: scheduleId,
      ownerId,
      targetKind: "room",
      roomId,
      name: "Weekly review",
      instructions: "Review the lamp schedule.",
      cadence: { kind: "daily", at: "09:00" },
      timeZone: "UTC",
    });
    const base = {
      ownerId,
      scheduleId,
      scheduleName: "Weekly review",
      runNumber: 1,
      status: "queued" as const,
      scheduledFor: new Date(),
    };
    await db
      .insert(scheduledRuns)
      .values({ ...base, id: randomUUID(), occurrence: "o1", roomId });
    await expect(
      db.insert(scheduledRuns).values({
        ...base,
        id: randomUUID(),
        occurrence: "o2",
        roomId,
        personaId: personas[0],
      }),
    ).rejects.toThrow();
    // Deleting the room leaves the schedule (room_id null) and the run history.
    await db.delete(rooms).where(eq(rooms.id, roomId));
    const [s] = await db
      .select()
      .from(personaSchedules)
      .where(eq(personaSchedules.id, scheduleId));
    expect(s.roomId).toBeNull();
    const history = await db
      .select()
      .from(scheduledRuns)
      .where(eq(scheduledRuns.scheduleId, scheduleId));
    expect(history).toHaveLength(1);
    expect(history[0].roomId).toBeNull();
  });

  it("deleting a room deletes its runs (the shared rows and the room_runs rows)", async () => {
    const roomId = await room();
    const { runId } = await newRun(roomId);
    await endRoomRun(db, ownerId, runId, "round_limit");
    const r = await deleteRoom(db, ownerId, { roomId, confirm: true });
    expect(r.ok).toBe(true);
    expect(
      await db.select().from(roomRuns).where(eq(roomRuns.runId, runId)),
    ).toEqual([]);
    expect(await db.select().from(runs).where(eq(runs.id, runId))).toEqual([]);
  });
});
