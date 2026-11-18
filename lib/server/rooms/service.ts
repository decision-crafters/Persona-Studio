import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client";
import { conversations, roomMembers, rooms } from "../db/schema";
import { fail, ok, type ActionResult } from "../actions/result";
import { workspaceRow } from "../settings-service";
import {
  getRoomRow,
  listMembers,
  listRoomRows,
  ownedPersonaIds,
  type RoomMemberView,
} from "../repos/rooms";

/**
 * Rooms (002): several of the owner's personas in one conversation. This service holds
 * the room itself (name, members, round style, facilitator); rounds, turns and outcomes
 * come in their own modules. Everything is owner-scoped (C-03, RM8), and the whole
 * feature answers `not_found` while the owner's Rooms setting is off (FR-004).
 */
export const MIN_MEMBERS = 2;
export const MAX_MEMBERS = 5;

export type RoomSummary = {
  id: string;
  name: string;
  roundStyle: "independent" | "in_turn";
  facilitatorPersonaId: string | null;
  members: { personaId: string; name: string }[];
  lastActivityAt: string;
};

export type RoomDetail = {
  id: string;
  name: string;
  roundStyle: "independent" | "in_turn";
  facilitatorPersonaId: string | null;
  members: RoomMemberView[];
  lastActivityAt: string;
};

const NOT_FOUND = "Room not found";

/** False when the owner hasn't turned Rooms on. */
export async function roomsEnabled(db: Db, ownerId: string) {
  return (await workspaceRow(db, ownerId))?.features?.rooms === true;
}

const name = z
  .string()
  .transform((s) => s.trim())
  .pipe(z.string().min(1).max(80));

const memberIds = z
  .array(z.string().min(1).max(100))
  .min(MIN_MEMBERS)
  .max(MAX_MEMBERS)
  .refine((ids) => new Set(ids).size === ids.length, "A persona joins once");

export async function listRooms(
  db: Db,
  ownerId: string,
  _input: unknown,
): Promise<ActionResult<RoomSummary[]>> {
  if (!(await roomsEnabled(db, ownerId))) return fail("not_found", NOT_FOUND);
  const rows = await listRoomRows(db, ownerId);
  const members = await listMembers(
    db,
    ownerId,
    rows.map((r) => r.id),
  );
  return ok(
    rows.map((r) => ({
      id: r.id,
      name: r.name,
      roundStyle: r.roundStyle,
      facilitatorPersonaId: r.facilitatorPersonaId,
      members: (members.get(r.id) ?? []).map((m) => ({
        personaId: m.personaId,
        name: m.name,
      })),
      lastActivityAt: r.lastActivityAt.toISOString(),
    })),
  );
}

export async function getRoom(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<RoomDetail>> {
  const parsed = z.object({ roomId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Choose a room");
  if (!(await roomsEnabled(db, ownerId))) return fail("not_found", NOT_FOUND);
  const row = await getRoomRow(db, ownerId, parsed.data.roomId);
  if (!row) return fail("not_found", NOT_FOUND);
  const members = await listMembers(db, ownerId, [row.id]);
  return ok({
    id: row.id,
    name: row.name,
    roundStyle: row.roundStyle,
    facilitatorPersonaId: row.facilitatorPersonaId,
    members: members.get(row.id) ?? [],
    lastActivityAt: row.lastActivityAt.toISOString(),
  });
}

/** FR-001: a room with a name and 2–5 distinct personas, plus its one conversation. */
export async function createRoom(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ roomId: string }>> {
  if (!(await roomsEnabled(db, ownerId))) return fail("not_found", NOT_FOUND);
  const parsed = z.object({ name, personaIds: memberIds }).safeParse(input);
  if (!parsed.success)
    return fail(
      "invalid_input",
      `Name the room (up to 80 characters) and choose ${MIN_MEMBERS} to ${MAX_MEMBERS} different personas`,
    );
  const { personaIds } = parsed.data;
  const owned = await ownedPersonaIds(db, ownerId, personaIds);
  if (personaIds.some((id) => !owned.has(id)))
    return fail("invalid_input", "Choose personas from your studio");
  const roomId = randomUUID();
  await db.transaction(async (tx) => {
    await tx
      .insert(rooms)
      .values({ id: roomId, ownerId, name: parsed.data.name });
    await tx.insert(roomMembers).values(
      personaIds.map((personaId, position) => ({
        roomId,
        personaId,
        ownerId,
        position,
      })),
    );
    await tx.insert(conversations).values({
      id: randomUUID(),
      ownerId,
      kind: "room",
      roomId,
      personaId: null,
      title: parsed.data.name,
    });
  });
  return ok({ roomId });
}
