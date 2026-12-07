import "server-only";
import { z } from "zod";
import { fail, ok, type ActionResult } from "../actions/result";
import type { Db } from "../db/client";
import { getRoomConversation } from "../repos/rooms";
import {
  endOpenSessions,
  stopGrant,
  stopLeftMembers,
  touchOwnSession,
} from "../repos/session-grants";
import { logError } from "../log";
import { SESSION_READ_GRANT_REVIEWED } from "../mcp/policy";

const NOT_FOUND = "Not found";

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

/**
 * 027 T038: the owner sent a message in a chat. Counts as activity in the chat's own session,
 * if one is open; an idle one is ended, never revived. A failure never stops the message.
 */
export async function noteChatActivity(
  db: Db,
  ownerId: string,
  conversationId: string,
): Promise<void> {
  if (!SESSION_READ_GRANT_REVIEWED) return;
  try {
    await touchOwnSession(db, ownerId, conversationId);
  } catch (e) {
    logError("grants.activity", e, { conversationId });
  }
}

/**
 * 027 T038 (FR-017): members left a room. Their grants in the room's open sessions stop with
 * `stop_reason = 'left'`. Called inside the membership change's transaction, so the two
 * succeed or fail together (CodeRabbit, #137): a failure here undoes the change.
 */
export async function stopGrantsOfLeavers(
  tx: Db,
  ownerId: string,
  roomId: string,
  personaIds: string[],
): Promise<void> {
  if (!SESSION_READ_GRANT_REVIEWED || !personaIds.length) return;
  const conversation = await getRoomConversation(tx, ownerId, roomId);
  if (conversation)
    await stopLeftMembers(tx, ownerId, {
      conversationId: conversation.id,
      personaIds,
    });
}

/** 027 T038 (FR-016): Stop allowing, for PR3's Server Action. Owner-scoped. */
export async function stopSessionGrant(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ grantId: string }>> {
  const parsed = z.object({ grantId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Choose a grant");
  if (!SESSION_READ_GRANT_REVIEWED) return fail("not_found", NOT_FOUND);
  const stopped = await stopGrant(db, ownerId, parsed.data);
  if (!stopped) return fail("not_found", NOT_FOUND);
  return ok({ grantId: parsed.data.grantId });
}

/** 027 T038 (FR-016): End session, for PR3's Server Action. Owner-scoped. */
export async function endGrantSession(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ ended: number }>> {
  const parsed = z
    .object({ conversationId: z.string().min(1) })
    .safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Choose a conversation");
  if (!SESSION_READ_GRANT_REVIEWED) return fail("not_found", NOT_FOUND);
  return ok({ ended: await endOpenSessions(db, ownerId, parsed.data) });
}
