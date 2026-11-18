import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { createPersona } from "@/lib/server/repos/personas";
import { setRoomsEnabled } from "@/lib/server/settings-service";
import {
  createRoom,
  getRoom,
  listRooms,
  setFacilitator,
  setRoundStyle,
} from "@/lib/server/rooms/service";
import { startRound, stopRound } from "@/lib/server/rooms/rounds";
import { runRoomTurn } from "@/lib/server/rooms/turn";
import { roomModel } from "./rooms-helpers";
import { seedUser } from "./helpers";

/**
 * 002 T006, threat row RM8 (FR-021): one owner can't see or reach another owner's room.
 * Later PRs extend this to rounds, turns and outcomes.
 */
describe("rooms are owner-scoped (RM8)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let owner: string;
  let intruder: string;
  let roomId: string;
  let roundId: string;
  let keeper: string;

  beforeAll(async () => {
    db = await getDb();
    owner = await seedUser("Room Owner");
    intruder = await seedUser("Intruder");
    for (const id of [owner, intruder])
      expect((await setRoomsEnabled(db, id, { enabled: true })).ok).toBe(true);
    const a = (keeper = (await createPersona(db, owner, { name: "Keeper" }))
      .id);
    const b = (await createPersona(db, owner, { name: "Gardener" })).id;
    const r = await createRoom(db, owner, {
      name: "Private",
      personaIds: [a, b],
    });
    if (!r.ok) throw new Error(r.error.message);
    roomId = r.data.roomId;
    const started = await startRound(db, owner, {
      roomId,
      kind: "message",
      message: { id: "u-scoping-1", text: "Hello" },
    });
    if (!started.ok) throw new Error(started.error.message);
    roundId = started.data.roundId;
  });

  it("another owner can't read the room", async () => {
    const r = await getRoom(db, intruder, { roomId });
    expect(!r.ok && r.error.code).toBe("not_found");
  });

  it("another owner's list doesn't include it", async () => {
    const r = await listRooms(db, intruder, {});
    expect(r.ok && r.data.some((x) => x.id === roomId)).toBe(false);
  });

  it("another owner can't start or stop a round, take a turn, or change the room", async () => {
    const start = await startRound(db, intruder, {
      roomId,
      kind: "message",
      message: { id: "u-intruder", text: "Mine now" },
    });
    expect(!start.ok && start.error.code).toBe("not_found");
    const turn = await runRoomTurn(
      { db, ownerId: intruder, model: roomModel(["Keeper"]).model },
      { roomId, roundId, personaId: keeper, turn: "reply" },
      { signal: new AbortController().signal },
    );
    expect(!turn.ok && turn.status).toBe(404);
    const stop = await stopRound(db, intruder, { roomId, roundId });
    expect(!stop.ok && stop.error.code).toBe("not_found");
    const style = await setRoundStyle(db, intruder, {
      roomId,
      style: "in_turn",
    });
    expect(!style.ok && style.error.code).toBe("not_found");
    const facilitator = await setFacilitator(db, intruder, {
      roomId,
      personaId: null,
    });
    expect(!facilitator.ok && facilitator.error.code).toBe("not_found");
    // The owner's round is untouched.
    const detail = await getRoom(db, owner, { roomId });
    expect(detail.ok && detail.data.activeRoundId).toBe(roundId);
  });
});
