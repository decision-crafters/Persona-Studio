import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { conversations } from "@/lib/server/db/schema";
import { createPersona } from "@/lib/server/repos/personas";
import {
  createConversation,
  deleteConversation,
  listConversations,
  renameConversation,
} from "@/lib/server/repos/conversations";
import { setRoomsEnabled } from "@/lib/server/settings-service";
import { createRoom, getRoom, listRooms } from "@/lib/server/rooms/service";
import { seedUser } from "./helpers";

/**
 * 002 T005 (FR-001, FR-003, FR-004): rooms are created with 2–5 distinct personas the
 * owner owns, get exactly one room conversation (no persona), and never show up in a
 * persona's chat list. Everything is hidden while the Rooms setting is off.
 */
describe("rooms: create and list", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  const personas: string[] = [];

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    for (const name of [
      "Keeper",
      "Gardener",
      "Host",
      "Scout",
      "Pilot",
      "Sixth",
    ])
      personas.push((await createPersona(db, ownerId, { name })).id);
    const r = await setRoomsEnabled(db, ownerId, { enabled: true });
    expect(r.ok).toBe(true);
  });

  it("creates a room with members in order and one room conversation", async () => {
    const r = await createRoom(db, ownerId, {
      name: "  Lamp review  ",
      personaIds: [personas[1], personas[0]],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const room = await getRoom(db, ownerId, { roomId: r.data.roomId });
    expect(room.ok && room.data).toMatchObject({
      name: "Lamp review",
      roundStyle: "independent",
      facilitatorPersonaId: null,
      members: [
        { personaId: personas[1], name: "Gardener", position: 0 },
        { personaId: personas[0], name: "Keeper", position: 1 },
      ],
    });
    const convs = await db
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.ownerId, ownerId),
          eq(conversations.roomId, r.data.roomId),
        ),
      );
    expect(convs).toHaveLength(1);
    expect(convs[0]).toMatchObject({ kind: "room", personaId: null });
    // A persona's own chat list never includes a room conversation.
    await createConversation(db, ownerId, personas[0]);
    const direct = await listConversations(db, ownerId);
    expect(direct.every((c) => c.kind === "direct")).toBe(true);
    expect(direct.some((c) => c.roomId === r.data.roomId)).toBe(false);
  });

  it("lists rooms with their members, newest activity first", async () => {
    const a = await createRoom(db, ownerId, {
      name: "First",
      personaIds: [personas[0], personas[2]],
    });
    const b = await createRoom(db, ownerId, {
      name: "Second",
      personaIds: [personas[3], personas[4]],
    });
    expect(a.ok && b.ok).toBe(true);
    const list = await listRooms(db, ownerId, {});
    expect(list.ok).toBe(true);
    if (!list.ok) return;
    const names = list.data.map((x) => x.name);
    expect(names.indexOf("Second")).toBeLessThan(names.indexOf("First"));
    expect(list.data.find((x) => x.name === "Second")!.members).toEqual([
      { personaId: personas[3], name: "Scout" },
      { personaId: personas[4], name: "Pilot" },
    ]);
  });

  it("refuses 1 or 6 members, duplicates, unknown personas and bad names", async () => {
    const bad = [
      { name: "One", personaIds: [personas[0]] },
      { name: "Six", personaIds: personas.slice(0, 6) },
      { name: "Dupe", personaIds: [personas[0], personas[0]] },
      { name: "Ghost", personaIds: [personas[0], "no-such-persona"] },
      { name: "   ", personaIds: [personas[0], personas[1]] },
      { name: "x".repeat(81), personaIds: [personas[0], personas[1]] },
    ];
    for (const input of bad) {
      const r = await createRoom(db, ownerId, input);
      expect(!r.ok && r.error.code, input.name).toBe("invalid_input");
    }
  });

  it("refuses another owner's persona", async () => {
    const other = await seedUser("Other Owner");
    const theirs = (await createPersona(db, other, { name: "Theirs" })).id;
    const r = await createRoom(db, ownerId, {
      name: "Mixed",
      personaIds: [personas[0], theirs],
    });
    expect(!r.ok && r.error.code).toBe("invalid_input");
  });

  it("the direct-chat rename and delete never touch a room's conversation", async () => {
    const r = await createRoom(db, ownerId, {
      name: "Guarded",
      personaIds: [personas[0], personas[1]],
    });
    if (!r.ok) throw new Error(r.error.message);
    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.roomId, r.data.roomId));
    expect(
      await renameConversation(db, ownerId, conv.id, "Renamed"),
    ).toBeNull();
    expect(await deleteConversation(db, ownerId, conv.id)).toBe(false);
    const [still] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conv.id));
    expect(still).toMatchObject({ kind: "room", title: "Guarded" });
  });

  it("is hidden while the Rooms setting is off", async () => {
    const owner = await seedUser("Rooms Off");
    const p1 = (await createPersona(db, owner, { name: "A" })).id;
    const p2 = (await createPersona(db, owner, { name: "B" })).id;
    const created = await createRoom(db, owner, {
      name: "Hidden",
      personaIds: [p1, p2],
    });
    expect(!created.ok && created.error.code).toBe("not_found");
    const list = await listRooms(db, owner, {});
    expect(!list.ok && list.error.code).toBe("not_found");
  });
});
