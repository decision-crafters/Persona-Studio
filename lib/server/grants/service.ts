import "server-only";
import type { Db } from "../db/client";
import { getRoomConversation } from "../repos/rooms";
import { touchOwnSession } from "../repos/session-grants";
import { logError } from "../log";
import { SESSION_READ_GRANT_REVIEWED } from "../mcp/policy";

/**
 * 027 T026: a room round's start and end count as activity in the room's own session, so a
 * grant made before a long round isn't ended as idle while the room is in use. With the gate
 * off nothing here touches the 0028 tables, and a failure never stops the round.
 */
export async function noteRoomActivity(
  db: Db,
  ownerId: string,
  roomId: string,
): Promise<void> {
  if (!SESSION_READ_GRANT_REVIEWED) return;
  try {
    const conversation = await getRoomConversation(db, ownerId, roomId);
    if (conversation) await touchOwnSession(db, ownerId, conversation.id);
  } catch (e) {
    logError("grants.activity", e, { roomId });
  }
}
