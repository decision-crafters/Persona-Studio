import "server-only";
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import {
  personas,
  roomMembers,
  roomReadPreapprovals,
  roomReadPreapprovalTools,
  toolCalls,
  tools,
  toolSources,
} from "../db/schema";
import type { RoomToolRow, StoredEntry } from "../rooms/preapproval-rules";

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

/** Replaces the room's list with the one the owner confirmed, and turns the switch on. */
export async function replaceRoomPreapproval(
  db: Db,
  ownerId: string,
  roomId: string,
  entries: StoredEntry[],
): Promise<void> {
  await db.transaction(async (tx) => {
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
    await tx
      .insert(roomReadPreapprovals)
      .values({ roomId, ownerId, enabled: true, confirmedAt: now })
      .onConflictDoUpdate({
        target: roomReadPreapprovals.roomId,
        set: { enabled: true, confirmedAt: now },
        setWhere: eq(roomReadPreapprovals.ownerId, ownerId),
      });
  });
}

/** Turns the room's switch off; the list stays for the next confirmation (FR-012). */
export async function turnOffRoomPreapproval(
  db: Db,
  ownerId: string,
  roomId: string,
): Promise<void> {
  await db
    .update(roomReadPreapprovals)
    .set({ enabled: false })
    .where(
      and(
        eq(roomReadPreapprovals.ownerId, ownerId),
        eq(roomReadPreapprovals.roomId, roomId),
      ),
    );
}

export async function removeRoomPreapprovalEntry(
  db: Db,
  ownerId: string,
  roomId: string,
  personaId: string,
  toolId: string,
): Promise<void> {
  await db
    .delete(roomReadPreapprovalTools)
    .where(
      and(
        eq(roomReadPreapprovalTools.ownerId, ownerId),
        eq(roomReadPreapprovalTools.roomId, roomId),
        eq(roomReadPreapprovalTools.personaId, personaId),
        eq(roomReadPreapprovalTools.toolId, toolId),
      ),
    );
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
