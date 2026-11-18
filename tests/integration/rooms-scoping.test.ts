import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { createPersona } from "@/lib/server/repos/personas";
import { setRoomsEnabled } from "@/lib/server/settings-service";
import { createRoom, getRoom, listRooms } from "@/lib/server/rooms/service";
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

  beforeAll(async () => {
    db = await getDb();
    owner = await seedUser("Room Owner");
    intruder = await seedUser("Intruder");
    for (const id of [owner, intruder])
      expect((await setRoomsEnabled(db, id, { enabled: true })).ok).toBe(true);
    const a = (await createPersona(db, owner, { name: "Keeper" })).id;
    const b = (await createPersona(db, owner, { name: "Gardener" })).id;
    const r = await createRoom(db, owner, {
      name: "Private",
      personaIds: [a, b],
    });
    if (!r.ok) throw new Error(r.error.message);
    roomId = r.data.roomId;
  });

  it("another owner can't read the room", async () => {
    const r = await getRoom(db, intruder, { roomId });
    expect(!r.ok && r.error.code).toBe("not_found");
  });

  it("another owner's list doesn't include it", async () => {
    const r = await listRooms(db, intruder, {});
    expect(r.ok && r.data.some((x) => x.id === roomId)).toBe(false);
  });
});
