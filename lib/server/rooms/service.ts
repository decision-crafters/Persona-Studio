import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client";
import { and, eq } from "drizzle-orm";
import {
  conversations,
  roomMembers,
  rooms,
  type MessageMetadataJson,
} from "../db/schema";
import { fail, ok, type ActionResult } from "../actions/result";
import { stopGrantsOfLeavers } from "../grants/service";
import { workspaceRow } from "../settings-service";
import {
  getRoomConversation,
  getRoomRow,
  getRoundRow,
  listMembers,
  listRoomRows,
  listRoundRows,
  ownedPersonaIds,
  type RoomMemberView,
} from "../repos/rooms";
import { listMessages } from "../repos/conversations";
import { endOverdueRound } from "./overdue";
import type { Slot } from "./speakers";
import {
  counts,
  ROOM_UPTAKE_READY,
  suggestsDiscuss,
  uptakeStates,
  type UptakeSwitch,
} from "./uptake";
import { deleteRoomRunsForRoom } from "../repos/room-runs";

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

export type RoomMessage = {
  id: string;
  role: "user" | "assistant";
  authorPersonaId: string | null;
  roomRoundId: string | null;
  roomTurn: "open" | "reply" | "close" | null;
  parts: unknown[];
  metadata: MessageMetadataJson | null;
  createdAt: string;
};

export type RoomDetail = {
  id: string;
  name: string;
  roundStyle: "independent" | "in_turn";
  facilitatorPersonaId: string | null;
  activeRoundId: string | null;
  /** The running round, so a reload can rebuild its speaker slots. */
  activeRound: {
    id: string;
    style: "independent" | "in_turn";
    kind: "message" | "discuss";
    speakers: Slot[];
    uptake: boolean;
    startedAt: string;
  } | null;
  /** 021 FR-018: the latest round was separate answers; Discuss is suggested. */
  discussSuggested: boolean;
  /** 021: the setting, and whether it can be changed yet. */
  uptake: boolean;
  uptakeSwitch: UptakeSwitch;
  /** 021 FR-011: by reply id, for replies with a recorded uptake. */
  uptakeStates: Record<
    string,
    { state: "unconfirmed" | "uncorrected" | "corrected"; correction?: string }
  >;
  members: RoomMemberView[];
  /** The room's history in order (FR-010): owner messages and member replies. */
  messages: RoomMessage[];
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
  await endOverdueRound(db, ownerId, parsed.data.roomId);
  const row = await getRoomRow(db, ownerId, parsed.data.roomId);
  if (!row) return fail("not_found", NOT_FOUND);
  const members = await listMembers(db, ownerId, [row.id]);
  const active = row.activeRoundId
    ? await getRoundRow(db, ownerId, row.id, row.activeRoundId)
    : null;
  const conversation = await getRoomConversation(db, ownerId, row.id);
  const rows = conversation
    ? await listMessages(db, ownerId, conversation.id)
    : [];
  return ok({
    id: row.id,
    name: row.name,
    roundStyle: row.roundStyle,
    facilitatorPersonaId: row.facilitatorPersonaId,
    activeRoundId: row.activeRoundId,
    // 003: a run's round is the engine's to drive, never the page's.
    activeRound:
      active && active.status === "running" && !active.runId
        ? {
            id: active.id,
            style: active.style,
            kind: active.kind,
            speakers: active.speakers,
            uptake: active.uptake,
            startedAt: active.createdAt.toISOString(),
          }
        : null,
    uptake: row.uptake,
    uptakeSwitch: ROOM_UPTAKE_READY ? "on-off" : row.uptake ? "off-only" : null,
    uptakeStates: uptakeStates(
      rows
        .filter((m) => m.role === "assistant")
        .map((m) => ({
          messageId: m.id,
          authorId: m.authorPersonaId,
          completed: counts(m.parts, m.metadata),
          uptake: m.metadata?.uptake,
          restatementsShown: m.metadata?.restatementsShown,
          corrections: m.metadata?.corrections,
          correctionsUnread: m.metadata?.correctionsUnread,
        })),
    ),
    discussSuggested:
      ROOM_UPTAKE_READY &&
      row.uptake &&
      suggestsDiscuss({
        uptake: row.uptake,
        rounds: await listRoundRows(db, ownerId, row.id),
        replies: rows
          .filter((m) => m.role === "assistant")
          .map((m) => ({
            roundId: m.metadata?.roomRoundId ?? null,
            authorId: m.authorPersonaId,
            completed: m.metadata?.status === "complete",
            hasText: (m.parts as { type?: string; text?: string }[]).some(
              (p) => p.type === "text" && !!p.text?.trim(),
            ),
          })),
      }),
    members: members.get(row.id) ?? [],
    messages: rows.map((m) => ({
      id: m.id,
      role: m.role === "user" ? "user" : "assistant",
      authorPersonaId: m.authorPersonaId,
      roomRoundId: m.metadata?.roomRoundId ?? null,
      roomTurn: m.metadata?.roomTurn ?? null,
      parts: m.parts,
      metadata: m.metadata,
      createdAt: m.createdAt.toISOString(),
    })),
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
    await tx.insert(rooms).values({
      id: roomId,
      ownerId,
      name: parsed.data.name,
      // 021 T030: new rooms take up what was said, when the gate allows it. Existing
      // rooms keep their setting; the column's default stays off.
      uptake: ROOM_UPTAKE_READY,
    });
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

/** FR-005a: the room's round style; later rounds use it (a running round keeps its own). */
export async function setRoundStyle(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ style: "independent" | "in_turn" }>> {
  const parsed = z
    .object({
      roomId: z.string().min(1),
      style: z.enum(["independent", "in_turn"]),
    })
    .safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Choose a round style");
  if (!(await roomsEnabled(db, ownerId))) return fail("not_found", NOT_FOUND);
  const rows = await db
    .update(rooms)
    .set({ roundStyle: parsed.data.style, updatedAt: new Date() })
    .where(and(eq(rooms.ownerId, ownerId), eq(rooms.id, parsed.data.roomId)))
    .returning({ id: rooms.id });
  if (!rows.length) return fail("not_found", NOT_FOUND);
  return ok({ style: parsed.data.style });
}

/**
 * 021 FR-001: whether the room's replies take up what was said; a running round keeps its
 * own. On is refused while the gate is false (plan D6).
 */
export async function setRoomUptake(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ on: boolean }>> {
  const parsed = z
    .object({ roomId: z.string().min(1), on: z.boolean() })
    .safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Choose on or off");
  // Turning it off is never refused: while the gate is false, a room left on would
  // resume when the gate returns.
  if (
    (parsed.data.on && !ROOM_UPTAKE_READY) ||
    !(await roomsEnabled(db, ownerId))
  )
    return fail("not_found", NOT_FOUND);
  const rows = await db
    .update(rooms)
    .set({ uptake: parsed.data.on, updatedAt: new Date() })
    .where(and(eq(rooms.ownerId, ownerId), eq(rooms.id, parsed.data.roomId)))
    .returning({ id: rooms.id });
  if (!rows.length) return fail("not_found", NOT_FOUND);
  return ok({ on: parsed.data.on });
}

/** FR-014: at most one facilitator, who must be a member; null removes the role. */
export async function setFacilitator(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ personaId: string | null }>> {
  const parsed = z
    .object({
      roomId: z.string().min(1),
      personaId: z.string().min(1).nullable(),
    })
    .safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Choose a facilitator");
  if (!(await roomsEnabled(db, ownerId))) return fail("not_found", NOT_FOUND);
  const { roomId, personaId } = parsed.data;
  const room = await getRoomRow(db, ownerId, roomId);
  if (!room) return fail("not_found", NOT_FOUND);
  if (personaId) {
    const members =
      (await listMembers(db, ownerId, [roomId])).get(roomId) ?? [];
    if (!members.some((m) => m.personaId === personaId))
      return fail("invalid_input", "The facilitator must be in the room");
  }
  await db
    .update(rooms)
    .set({ facilitatorPersonaId: personaId, updatedAt: new Date() })
    .where(and(eq(rooms.ownerId, ownerId), eq(rooms.id, roomId)));
  return ok({ personaId });
}

/** FR-002: rename a room (1–80 characters, trimmed). */
export async function renameRoom(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ name: string }>> {
  const parsed = z.object({ roomId: z.string().min(1), name }).safeParse(input);
  if (!parsed.success)
    return fail("invalid_input", "Name the room (up to 80 characters)");
  if (!(await roomsEnabled(db, ownerId))) return fail("not_found", NOT_FOUND);
  const now = new Date();
  const rows = await db
    .update(rooms)
    .set({ name: parsed.data.name, updatedAt: now })
    .where(and(eq(rooms.ownerId, ownerId), eq(rooms.id, parsed.data.roomId)))
    .returning({ id: rooms.id });
  if (!rows.length) return fail("not_found", NOT_FOUND);
  await db
    .update(conversations)
    .set({ title: parsed.data.name })
    .where(
      and(
        eq(conversations.ownerId, ownerId),
        eq(conversations.roomId, parsed.data.roomId),
      ),
    );
  return ok({ name: parsed.data.name });
}

/**
 * FR-002, FR-003: the room's members, 2–5 distinct owned personas, in the new order.
 * Refused while a round runs (its speakers are fixed). A member who stays keeps its join
 * time; a new member takes part from the next round; a removed facilitator loses the role.
 * A removed member's earlier replies stay in the history.
 */
export async function setRoomMembers(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ personaIds: string[] }>> {
  const parsed = z
    .object({ roomId: z.string().min(1), personaIds: memberIds })
    .safeParse(input);
  if (!parsed.success)
    return fail(
      "invalid_input",
      `Choose ${MIN_MEMBERS} to ${MAX_MEMBERS} different personas`,
    );
  if (!(await roomsEnabled(db, ownerId))) return fail("not_found", NOT_FOUND);
  const { roomId, personaIds } = parsed.data;
  await endOverdueRound(db, ownerId, roomId);
  const room = await getRoomRow(db, ownerId, roomId);
  if (!room) return fail("not_found", NOT_FOUND);
  if (room.activeRoundId)
    return fail("conflict", "Wait for the current round to finish", {
      reason: "round_running",
    });
  const owned = await ownedPersonaIds(db, ownerId, personaIds);
  if (personaIds.some((id) => !owned.has(id)))
    return fail("invalid_input", "Choose personas from your studio");
  const current = await db
    .select()
    .from(roomMembers)
    .where(
      and(eq(roomMembers.ownerId, ownerId), eq(roomMembers.roomId, roomId)),
    );
  const joined = new Map(current.map((m) => [m.personaId, m.joinedAt]));
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .delete(roomMembers)
      .where(
        and(eq(roomMembers.ownerId, ownerId), eq(roomMembers.roomId, roomId)),
      );
    await tx.insert(roomMembers).values(
      personaIds.map((personaId, position) => ({
        roomId,
        personaId,
        ownerId,
        position,
        joinedAt: joined.get(personaId) ?? now,
      })),
    );
    await tx
      .update(rooms)
      .set({
        updatedAt: now,
        ...(room.facilitatorPersonaId &&
        !personaIds.includes(room.facilitatorPersonaId)
          ? { facilitatorPersonaId: null }
          : {}),
      })
      .where(and(eq(rooms.ownerId, ownerId), eq(rooms.id, roomId)));
    // 027 FR-017: a member who left loses their session grants here, in the same transaction.
    await stopGrantsOfLeavers(
      tx as unknown as Db,
      ownerId,
      roomId,
      current.map((m) => m.personaId).filter((id) => !personaIds.includes(id)),
    );
  });
  return ok({ personaIds });
}

/**
 * FR-002: deletes a room after the owner confirms, with its conversation (messages, tool
 * calls, citations), rounds and outcomes. The personas are never touched.
 */
export async function deleteRoom(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ roomId: string }>> {
  const parsed = z
    .object({ roomId: z.string().min(1), confirm: z.literal(true) })
    .safeParse(input);
  if (!parsed.success)
    return fail("invalid_input", "Confirm that you want to delete the room");
  if (!(await roomsEnabled(db, ownerId))) return fail("not_found", NOT_FOUND);
  // 003: a room's runs go with it (the shared `runs` rows have no room key to cascade).
  await deleteRoomRunsForRoom(db, ownerId, parsed.data.roomId);
  const rows = await db
    .delete(rooms)
    .where(and(eq(rooms.ownerId, ownerId), eq(rooms.id, parsed.data.roomId)))
    .returning({ id: rooms.id });
  if (!rows.length) return fail("not_found", NOT_FOUND);
  return ok({ roomId: parsed.data.roomId });
}
