import "server-only";
import { and, asc, count, eq } from "drizzle-orm";
import { READ_COMMITTED } from "../account/isolation";
import { logInfo } from "../log";
import type { Db } from "../db/client";
import {
  personas,
  roomMembers,
  roomReadPreapprovals,
  roomReadPreapprovalTools,
  roomRounds,
  rooms,
  toolCalls,
  tools,
  toolSources,
} from "../db/schema";
import { ROOM_REPLY_CAP, ROOM_ROUND_CAP } from "../mcp/policy";
import {
  eligibleForRoom,
  entryMatches,
  type RoomToolRow,
  type StoredEntry,
} from "../rooms/preapproval-rules";
import { hashArgs, toolCallRowId } from "./tool-calls";

/**
 * 022: a room's read tools without a card, owner-scoped (FR-001, FR-012, FR-014). The service
 * checks the room is the owner's and the list is eligible before it writes; nothing here
 * decides a call.
 */
export type RoomPreapproval = {
  enabled: boolean;
  confirmedAt: Date | null;
  entries: StoredEntry[];
};

export async function getRoomPreapproval(
  db: Db,
  ownerId: string,
  roomId: string,
): Promise<RoomPreapproval> {
  const [sw] = await db
    .select()
    .from(roomReadPreapprovals)
    .where(
      and(
        eq(roomReadPreapprovals.ownerId, ownerId),
        eq(roomReadPreapprovals.roomId, roomId),
      ),
    );
  const entries = await db
    .select({
      personaId: roomReadPreapprovalTools.personaId,
      toolId: roomReadPreapprovalTools.toolId,
      fingerprint: roomReadPreapprovalTools.fingerprint,
      serverUrl: roomReadPreapprovalTools.serverUrl,
    })
    .from(roomReadPreapprovalTools)
    .where(
      and(
        eq(roomReadPreapprovalTools.ownerId, ownerId),
        eq(roomReadPreapprovalTools.roomId, roomId),
      ),
    )
    .orderBy(
      asc(roomReadPreapprovalTools.personaId),
      asc(roomReadPreapprovalTools.toolId),
    );
  return {
    enabled: sw?.enabled ?? false,
    confirmedAt: sw?.confirmedAt ?? null,
    entries,
  };
}

/** A list the repo won't store: not the caller's room, member or tool. Nothing was written. */
export class RoomPreapprovalRefused extends Error {}

/**
 * Replaces the room's list with the one the owner confirmed, and turns the switch on. The
 * room must be the owner's, and each entry one of its members' own tools (the owner's #93
 * review), eligible, and as the tool is now (#104 review); otherwise it throws and stores
 * nothing. The service builds the entries from the server's own rows.
 */
export async function replaceRoomPreapproval(
  db: Db,
  ownerId: string,
  roomId: string,
  entries: StoredEntry[],
): Promise<void> {
  await db.transaction(async (t) => {
    const tx = t as unknown as Db;
    const [room] = await tx
      .select({ id: rooms.id })
      .from(rooms)
      .where(and(eq(rooms.ownerId, ownerId), eq(rooms.id, roomId)))
      .for("update");
    if (!room) throw new RoomPreapprovalRefused("Not this owner's room");
    const held = await listRoomToolRows(tx, ownerId, roomId);
    for (const e of entries) {
      const now = held.find(
        (r) => r.personaId === e.personaId && r.toolId === e.toolId,
      );
      if (!now) throw new RoomPreapprovalRefused("Not a member's own tool");
      // The owner's #104 review: what is stored is the tool as it is now, under the room's
      // lock; a tool that changed or stopped being eligible since it was read is refused.
      if (!eligibleForRoom(now) || !entryMatches(now, e))
        throw new RoomPreapprovalRefused("The tool changed");
    }
    await tx
      .delete(roomReadPreapprovalTools)
      .where(
        and(
          eq(roomReadPreapprovalTools.ownerId, ownerId),
          eq(roomReadPreapprovalTools.roomId, roomId),
        ),
      );
    if (entries.length)
      await tx
        .insert(roomReadPreapprovalTools)
        .values(entries.map((e) => ({ ...e, roomId, ownerId })));
    const now = new Date();
    const [on] = await tx
      .insert(roomReadPreapprovals)
      .values({ roomId, ownerId, enabled: true, confirmedAt: now })
      .onConflictDoUpdate({
        target: roomReadPreapprovals.roomId,
        set: { enabled: true, confirmedAt: now },
        setWhere: eq(roomReadPreapprovals.ownerId, ownerId),
      })
      .returning({ roomId: roomReadPreapprovals.roomId });
    if (!on) throw new RoomPreapprovalRefused("Not this owner's switch");
  });
}

/**
 * Reserves one call in a covered room turn (022 contract "The decision", steps 2, 4, 5;
 * research R2). In one READ COMMITTED transaction it locks the room, then the round (the
 * order `endOverdueRound` uses), re-reads the switch, the entry, the tool and its server as
 * they are now, and the round's status, counts the round's and the reply's calls the room
 * decided, and inserts this call's row as `approved` with `decided_by = 'room'`. Returns true
 * only when the row is this call's; false means a card.
 *
 * A retried request or a second tab sends the same call id: it finds its own row and counts
 * once. Every reserved call counts, whatever happens to it after (a failed or timed-out call
 * counts).
 */
/**
 * 027 contract "Ordering": does 022 cover this persona's tool in this room (the switch is on
 * and the tool is on the confirmed list)? Read without locks; `reserveRoomCall` re-checks
 * under the round's lock, and a covered call it refuses gets a card, never the session grant.
 */
export async function roomCoversTool(
  db: Db,
  ownerId: string,
  input: { roomId: string; personaId: string; toolId: string },
): Promise<boolean> {
  const [sw] = await db
    .select({ enabled: roomReadPreapprovals.enabled })
    .from(roomReadPreapprovals)
    .where(
      and(
        eq(roomReadPreapprovals.ownerId, ownerId),
        eq(roomReadPreapprovals.roomId, input.roomId),
      ),
    );
  if (!sw?.enabled) return false;
  const [entry] = await db
    .select({ toolId: roomReadPreapprovalTools.toolId })
    .from(roomReadPreapprovalTools)
    .where(
      and(
        eq(roomReadPreapprovalTools.ownerId, ownerId),
        eq(roomReadPreapprovalTools.roomId, input.roomId),
        eq(roomReadPreapprovalTools.personaId, input.personaId),
        eq(roomReadPreapprovalTools.toolId, input.toolId),
      ),
    );
  return !!entry;
}

export async function reserveRoomCall(
  db: Db,
  ownerId: string,
  input: {
    roomId: string;
    roundId: string;
    conversationId: string;
    messageId: string;
    personaId: string;
    toolId: string;
    toolCallId: string;
    args: Record<string, unknown>;
  },
): Promise<boolean> {
  const id = toolCallRowId(input.conversationId, input.toolCallId);
  const argsHash = hashArgs(input.args);
  let inRoundNow = 0;
  const reserved = await db.transaction(async (t) => {
    const tx = t as unknown as Db;
    const [room] = await tx
      .select({ id: rooms.id })
      .from(rooms)
      .where(and(eq(rooms.ownerId, ownerId), eq(rooms.id, input.roomId)))
      .for("update");
    if (!room) return false;
    const [round] = await tx
      .select({ status: roomRounds.status })
      .from(roomRounds)
      .where(
        and(
          eq(roomRounds.ownerId, ownerId),
          eq(roomRounds.roomId, input.roomId),
          eq(roomRounds.id, input.roundId),
        ),
      )
      .for("update");
    if (round?.status !== "running") return false;

    const [sw] = await tx
      .select({ enabled: roomReadPreapprovals.enabled })
      .from(roomReadPreapprovals)
      .where(
        and(
          eq(roomReadPreapprovals.ownerId, ownerId),
          eq(roomReadPreapprovals.roomId, input.roomId),
        ),
      );
    if (!sw?.enabled) return false;
    const [entry] = await tx
      .select({
        personaId: roomReadPreapprovalTools.personaId,
        toolId: roomReadPreapprovalTools.toolId,
        fingerprint: roomReadPreapprovalTools.fingerprint,
        serverUrl: roomReadPreapprovalTools.serverUrl,
      })
      .from(roomReadPreapprovalTools)
      .where(
        and(
          eq(roomReadPreapprovalTools.ownerId, ownerId),
          eq(roomReadPreapprovalTools.roomId, input.roomId),
          eq(roomReadPreapprovalTools.personaId, input.personaId),
          eq(roomReadPreapprovalTools.toolId, input.toolId),
        ),
      );
    if (!entry) return false;
    const now = (await listRoomToolRows(tx, ownerId, input.roomId)).find(
      (r) => r.personaId === input.personaId && r.toolId === input.toolId,
    );
    if (!now || !eligibleForRoom(now) || !entryMatches(now, entry))
      return false;

    const [existing] = await tx
      .select({
        decidedBy: toolCalls.decidedBy,
        roomRoundId: toolCalls.roomRoundId,
        argsHash: toolCalls.argsHash,
        toolId: toolCalls.toolId,
      })
      .from(toolCalls)
      .where(and(eq(toolCalls.ownerId, ownerId), eq(toolCalls.id, id)));
    if (existing)
      return (
        existing.decidedBy === "room" &&
        existing.roomRoundId === input.roundId &&
        existing.toolId === input.toolId &&
        existing.argsHash === argsHash
      );

    const counted = (extra?: ReturnType<typeof eq>) =>
      tx
        .select({ n: count() })
        .from(toolCalls)
        .where(
          and(
            eq(toolCalls.ownerId, ownerId),
            eq(toolCalls.roomRoundId, input.roundId),
            eq(toolCalls.decidedBy, "room"),
            extra,
          ),
        );
    const [inRound] = await counted();
    if (inRound.n >= ROOM_ROUND_CAP) return false;
    const [inReply] = await counted(eq(toolCalls.messageId, input.messageId));
    if (inReply.n >= ROOM_REPLY_CAP) return false;

    const [row] = await tx
      .insert(toolCalls)
      .values({
        id,
        ownerId,
        conversationId: input.conversationId,
        messageId: input.messageId,
        personaId: input.personaId,
        toolId: input.toolId,
        args: input.args,
        argsHash,
        status: "approved",
        decidedBy: "room",
        roomRoundId: input.roundId,
        decidedAt: new Date(),
      })
      .onConflictDoNothing()
      .returning({ id: toolCalls.id });
    inRoundNow = inRound.n + 1;
    return !!row;
  }, READ_COMMITTED);
  // T032 (FR-017): one event per call reserved, ids and counts only.
  if (reserved && inRoundNow)
    logInfo("rooms.preapproval", "read tool ran without a card", {
      roomId: input.roomId,
      roundId: input.roundId,
      personaId: input.personaId,
      toolId: input.toolId,
      inRound: inRoundNow,
      perRound: ROOM_ROUND_CAP,
    });
  return reserved;
}

/**
 * Takes the room's lock, the one `reserveRoomCall` holds while it checks the switch and the
 * entry, so a change and a reservation can't interleave: once a change returns, no call is
 * reserved under the old state (the owner's #104 review).
 */
async function underRoomLock(
  db: Db,
  ownerId: string,
  roomId: string,
  change: (tx: Db) => Promise<void>,
): Promise<void> {
  await db.transaction(async (t) => {
    const tx = t as unknown as Db;
    const [room] = await tx
      .select({ id: rooms.id })
      .from(rooms)
      .where(and(eq(rooms.ownerId, ownerId), eq(rooms.id, roomId)))
      .for("update");
    if (room) await change(tx);
  }, READ_COMMITTED);
}

/** Turns the room's switch off; the list stays for the next confirmation (FR-012). */
export async function turnOffRoomPreapproval(
  db: Db,
  ownerId: string,
  roomId: string,
): Promise<void> {
  await underRoomLock(db, ownerId, roomId, async (tx) => {
    await tx
      .update(roomReadPreapprovals)
      .set({ enabled: false })
      .where(
        and(
          eq(roomReadPreapprovals.ownerId, ownerId),
          eq(roomReadPreapprovals.roomId, roomId),
        ),
      );
  });
}

export async function removeRoomPreapprovalEntry(
  db: Db,
  ownerId: string,
  roomId: string,
  personaId: string,
  toolId: string,
): Promise<void> {
  await underRoomLock(db, ownerId, roomId, async (tx) => {
    await tx
      .delete(roomReadPreapprovalTools)
      .where(
        and(
          eq(roomReadPreapprovalTools.ownerId, ownerId),
          eq(roomReadPreapprovalTools.roomId, roomId),
          eq(roomReadPreapprovalTools.personaId, personaId),
          eq(roomReadPreapprovalTools.toolId, toolId),
        ),
      );
  });
}

/** Every member's tools, as the server has them now, for the list and its review (R4). */
export async function listRoomToolRows(
  db: Db,
  ownerId: string,
  roomId: string,
): Promise<RoomToolRow[]> {
  const rows = await db
    .select({
      member: roomMembers,
      persona: personas,
      tool: tools,
      source: toolSources,
    })
    .from(roomMembers)
    .innerJoin(personas, eq(personas.id, roomMembers.personaId))
    .innerJoin(toolSources, eq(toolSources.personaId, roomMembers.personaId))
    .innerJoin(tools, eq(tools.toolSourceId, toolSources.id))
    .where(
      and(
        eq(roomMembers.ownerId, ownerId),
        eq(roomMembers.roomId, roomId),
        eq(personas.ownerId, ownerId),
        eq(toolSources.ownerId, ownerId),
        eq(tools.ownerId, ownerId),
      ),
    )
    .orderBy(
      asc(roomMembers.position),
      asc(toolSources.createdAt),
      asc(tools.name),
    );
  return rows.map(({ persona, tool, source }) => ({
    personaId: persona.id,
    personaName: persona.name,
    toolId: tool.id,
    toolName: tool.name,
    serverName: source.name,
    serverUrl: source.url,
    kind: tool.kind,
    permission: tool.permission,
    drifted: tool.drifted,
    sourceEnabled: source.enabled,
    fingerprint: tool.fingerprint,
  }));
}

/** A round's automatic calls, oldest first: what was sent and where (FR-011). */
export async function listRoundAutoCalls(
  db: Db,
  ownerId: string,
  roundId: string,
) {
  return db
    .select({
      id: toolCalls.id,
      personaId: toolCalls.personaId,
      toolId: toolCalls.toolId,
      args: toolCalls.args,
      status: toolCalls.status,
      decidedAt: toolCalls.decidedAt,
    })
    .from(toolCalls)
    .where(
      and(
        eq(toolCalls.ownerId, ownerId),
        eq(toolCalls.roomRoundId, roundId),
        eq(toolCalls.decidedBy, "room"),
      ),
    )
    .orderBy(asc(toolCalls.decidedAt), asc(toolCalls.id));
}

/** Every call the room decided in this room, oldest first, with its round (FR-011). */
export async function listRoomAutoCalls(
  db: Db,
  ownerId: string,
  roomId: string,
) {
  return db
    .select({
      id: toolCalls.id,
      roundId: roomRounds.id,
      personaId: toolCalls.personaId,
      toolId: toolCalls.toolId,
      args: toolCalls.args,
      status: toolCalls.status,
    })
    .from(toolCalls)
    .innerJoin(roomRounds, eq(roomRounds.id, toolCalls.roomRoundId))
    .where(
      and(
        eq(toolCalls.ownerId, ownerId),
        eq(toolCalls.decidedBy, "room"),
        eq(roomRounds.ownerId, ownerId),
        eq(roomRounds.roomId, roomId),
      ),
    )
    .orderBy(asc(toolCalls.decidedAt), asc(toolCalls.id));
}
