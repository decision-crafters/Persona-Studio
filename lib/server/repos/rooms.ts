import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "../db/client";
import { personas, roomMembers, rooms } from "../db/schema";

/** Owner-scoped room queries (002 data-model.md). */
export type RoomRow = typeof rooms.$inferSelect;

export type RoomMemberView = {
  personaId: string;
  name: string;
  position: number;
};

export async function getRoomRow(db: Db, ownerId: string, roomId: string) {
  const [row] = await db
    .select()
    .from(rooms)
    .where(and(eq(rooms.ownerId, ownerId), eq(rooms.id, roomId)));
  return row ?? null;
}

export async function listRoomRows(db: Db, ownerId: string) {
  return db
    .select()
    .from(rooms)
    .where(eq(rooms.ownerId, ownerId))
    .orderBy(desc(rooms.lastActivityAt), desc(rooms.createdAt));
}

/** Members of the given rooms, in member order, with the persona's current name. */
export async function listMembers(
  db: Db,
  ownerId: string,
  roomIds: string[],
): Promise<Map<string, RoomMemberView[]>> {
  const out = new Map<string, RoomMemberView[]>(roomIds.map((id) => [id, []]));
  if (!roomIds.length) return out;
  const rows = await db
    .select({
      roomId: roomMembers.roomId,
      personaId: roomMembers.personaId,
      position: roomMembers.position,
      name: personas.name,
    })
    .from(roomMembers)
    .innerJoin(personas, eq(personas.id, roomMembers.personaId))
    .where(
      and(
        eq(roomMembers.ownerId, ownerId),
        inArray(roomMembers.roomId, roomIds),
      ),
    )
    .orderBy(asc(roomMembers.roomId), asc(roomMembers.position));
  for (const r of rows)
    out.get(r.roomId)?.push({
      personaId: r.personaId,
      name: r.name,
      position: r.position,
    });
  return out;
}

/** The ids among `ids` that are personas this owner owns. */
export async function ownedPersonaIds(db: Db, ownerId: string, ids: string[]) {
  if (!ids.length) return new Set<string>();
  const rows = await db
    .select({ id: personas.id })
    .from(personas)
    .where(and(eq(personas.ownerId, ownerId), inArray(personas.id, ids)));
  return new Set(rows.map((r) => r.id));
}
