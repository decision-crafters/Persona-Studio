import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import {
  conversations,
  messages,
  personas,
  roomMembers,
  roomRounds,
  rooms,
} from "../db/schema";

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

// --- Rounds (002 T021) ---
export type RoundRow = typeof roomRounds.$inferSelect;

export async function getRoundRow(
  db: Db,
  ownerId: string,
  roomId: string,
  roundId: string,
) {
  const [row] = await db
    .select()
    .from(roomRounds)
    .where(
      and(
        eq(roomRounds.ownerId, ownerId),
        eq(roomRounds.roomId, roomId),
        eq(roomRounds.id, roundId),
      ),
    );
  return row ?? null;
}

/** The room's one conversation. */
export async function getRoomConversation(
  db: Db,
  ownerId: string,
  roomId: string,
) {
  const [row] = await db
    .select()
    .from(conversations)
    .where(
      and(
        eq(conversations.ownerId, ownerId),
        eq(conversations.roomId, roomId),
        eq(conversations.kind, "room"),
      ),
    );
  return row ?? null;
}

/**
 * Claims speaker slot `key` of a running round, once (RM5): a conditional update, so two
 * requests for the same turn can't both run it.
 */
export async function claimSlot(
  db: Db,
  ownerId: string,
  roundId: string,
  key: string,
) {
  const rows = await db
    .update(roomRounds)
    .set({
      claimed: sql`${roomRounds.claimed} || ${JSON.stringify([key])}::jsonb`,
      turnAt: new Date(),
    })
    .where(
      and(
        eq(roomRounds.ownerId, ownerId),
        eq(roomRounds.id, roundId),
        eq(roomRounds.status, "running"),
        sql`NOT (${roomRounds.claimed} @> ${JSON.stringify([key])}::jsonb)`,
      ),
    )
    .returning({ id: roomRounds.id });
  return rows.length > 0;
}

/** Restarts a running round's clock for a resumed turn (#77); false once it has ended. */
export async function touchRound(db: Db, ownerId: string, roundId: string) {
  const rows = await db
    .update(roomRounds)
    .set({ turnAt: new Date() })
    .where(
      and(
        eq(roomRounds.ownerId, ownerId),
        eq(roomRounds.id, roundId),
        eq(roomRounds.status, "running"),
      ),
    )
    .returning({ id: roomRounds.id });
  return rows.length > 0;
}

/** Latest message parts for each room, for the rooms list preview. */
export async function listLatestRoomMessages(
  db: Db,
  ownerId: string,
  roomIds: string[],
): Promise<Map<string, unknown[]>> {
  const out = new Map<string, unknown[]>();
  if (!roomIds.length) return out;
  const convs = await db
    .select({
      id: conversations.id,
      roomId: conversations.roomId,
    })
    .from(conversations)
    .where(
      and(
        eq(conversations.ownerId, ownerId),
        eq(conversations.kind, "room"),
        inArray(conversations.roomId, roomIds),
      ),
    );
  const convIds = convs.map((c) => c.id);
  if (!convIds.length) return out;
  const rows = await db
    .selectDistinctOn([messages.conversationId], {
      conversationId: messages.conversationId,
      parts: messages.parts,
    })
    .from(messages)
    .where(
      and(
        eq(messages.ownerId, ownerId),
        inArray(messages.conversationId, convIds),
      ),
    )
    .orderBy(
      messages.conversationId,
      desc(messages.createdAt),
      desc(messages.id),
    );
  const roomOf = new Map(convs.map((c) => [c.id, c.roomId]));
  for (const row of rows) {
    const roomId = roomOf.get(row.conversationId);
    if (!roomId || out.has(roomId)) continue;
    out.set(roomId, row.parts);
  }
  return out;
}

/** The room's rounds, oldest first. */
export async function listRoundRows(db: Db, ownerId: string, roomId: string) {
  return db
    .select()
    .from(roomRounds)
    .where(and(eq(roomRounds.ownerId, ownerId), eq(roomRounds.roomId, roomId)))
    .orderBy(asc(roomRounds.createdAt));
}
