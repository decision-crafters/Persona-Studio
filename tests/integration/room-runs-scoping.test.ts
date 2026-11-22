import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { roomRounds, roomRuns, rooms, runs } from "@/lib/server/db/schema";
import { createPersona } from "@/lib/server/repos/personas";
import {
  addRoomRunUsage,
  claimRoomForRun,
  createRoomRun,
  deleteRoomRunsForRoom,
  endRoomRun,
  getRoomRun,
  linkRoundToRun,
  listRoomRuns,
  releaseRoomFromRun,
  setRoomRunStatus,
  setRoomRunTyping,
} from "@/lib/server/repos/room-runs";
import { setRoomsEnabled } from "@/lib/server/settings-service";
import { createRoom } from "@/lib/server/rooms/service";
import {
  getRun,
  listRuns,
  startRun,
  stopRun,
} from "@/lib/server/rooms/runs/service";
import { seedUser } from "./helpers";

/**
 * 003 T006 (RN5): another owner can't read, list, change, stop or delete a room's runs.
 * PR1 checks the repo; PR2 the services (the actions are in the owner-only route sweep).
 */
describe("room runs: owner scoping (RN5)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let other: string;
  let roomId: string;
  let runId: string;
  let roundId: string;

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser("Room Runs Owner");
    other = await seedUser("Someone Else");
    const ids = [];
    for (const name of ["Keeper", "Gardener"])
      ids.push((await createPersona(db, ownerId, { name })).id);
    await setRoomsEnabled(db, ownerId, { enabled: true });
    const r = await createRoom(db, ownerId, { name: "Lamp", personaIds: ids });
    if (!r.ok) throw new Error(r.error.message);
    roomId = r.data.roomId;
    ({ runId } = await createRoomRun(db, ownerId, {
      roomId,
      goal: "Agree on a lamp schedule",
      limits: { rounds: 3, minutes: 30, tokens: 200_000 },
    }));
    roundId = randomUUID();
    await db.insert(roomRounds).values({
      id: roundId,
      ownerId,
      roomId,
      kind: "message",
      style: "independent",
      speakers: [],
    });
  });

  it("can't read or list the runs", async () => {
    expect(await getRoomRun(db, other, runId)).toBeNull();
    expect(await listRoomRuns(db, other, roomId)).toEqual([]);
  });

  it("can't take or release the room, or move, stop or end the run", async () => {
    expect(await claimRoomForRun(db, other, roomId, runId)).toBe(false);
    expect(await releaseRoomFromRun(db, other, roomId, runId)).toBe(false);
    expect(
      await setRoomRunStatus(db, other, runId, ["queued"], "running"),
    ).toBe(false);
    expect(await endRoomRun(db, other, runId, "stopped")).toBe(false);
    const own = await getRoomRun(db, ownerId, runId);
    expect(own?.run.status).toBe("queued");
    expect(own?.roomRun.endedAt).toBeNull();
    const [room] = await db.select().from(rooms).where(eq(rooms.id, roomId));
    expect(room.activeRunId).toBeNull();
  });

  it("can't add usage, send typing pings, or link a round", async () => {
    await addRoomRunUsage(db, other, runId, { tokens: 999, rounds: 5 });
    await setRoomRunTyping(db, other, runId, new Date(Date.now() + 60_000));
    expect(await linkRoundToRun(db, other, roundId, runId, 1)).toBe(false);
    const [row] = await db
      .select()
      .from(roomRuns)
      .where(eq(roomRuns.runId, runId));
    expect(row).toMatchObject({
      tokensUsed: 0,
      roundsDone: 0,
      typingUntil: null,
    });
    const [round] = await db
      .select()
      .from(roomRounds)
      .where(eq(roomRounds.id, roundId));
    expect(round.runId).toBeNull();
  });

  it("can't start, stop, list or open runs through the services", async () => {
    const deps = {
      start: async (id: string) => ({ runId: `wrun-${id}` }),
      cancel: async () => {},
    };
    expect(
      await startRun(db, other, { roomId, goal: "Take over" }, deps),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await stopRun(db, other, { runId }, deps)).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(await listRuns(db, other, { roomId })).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(await getRun(db, other, { runId })).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect((await getRoomRun(db, ownerId, runId))?.roomRun.endedAt).toBeNull();
  });

  it("can't delete them", async () => {
    await deleteRoomRunsForRoom(db, other, roomId);
    expect(await db.select().from(runs).where(eq(runs.id, runId))).toHaveLength(
      1,
    );
  });
});
