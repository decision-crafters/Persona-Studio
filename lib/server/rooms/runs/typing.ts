import "server-only";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../../db/client";
import {
  conversations,
  messages,
  type MessageMetadataJson,
} from "../../db/schema";
import { fail, ok, type ActionResult } from "../../actions/result";
import { getRoomConversation, getRoomRow } from "../../repos/rooms";
import * as repo from "../../repos/room-runs";
import { ROOM_RUN_CONTROLS_REVIEWED } from "../../mcp/policy";
import { roomsEnabled } from "../service";

/**
 * The owner in a room while its run goes on (003 US3; research R5; FR-010, FR-011).
 * - Typing: a ping sets `typing_until` to 10 s from now, and the run starts no new turn
 *   until it passes. At most one write every 3 s; a ping for a run that isn't going is
 *   ignored. Off until the Q14 review (the ping changes nothing).
 * - Input: a message sent while a run goes on is stored in the room, not answered by an
 *   owner round; the members read it in their next turns. It ends the typing pause.
 */
const TYPING_MS = 10_000;
const PING_EVERY_MS = 3_000;

const activeRun = async (db: Db, ownerId: string, roomId: string) => {
  const room = await getRoomRow(db, ownerId, roomId);
  if (!room?.activeRunId) return null;
  const row = await repo.getRoomRun(db, ownerId, room.activeRunId);
  return row && !row.roomRun.endedAt ? row : null;
};

export async function pingTyping(
  db: Db,
  ownerId: string,
  raw: unknown,
  now = new Date(),
): Promise<ActionResult<{ typingUntil: string | null }>> {
  const p = z
    .object({ roomId: z.string().min(1), runId: z.string().min(1) })
    .safeParse(raw);
  if (!p.success) return fail("invalid_input", "Choose a room");
  if (!ROOM_RUN_CONTROLS_REVIEWED || !(await roomsEnabled(db, ownerId)))
    return ok({ typingUntil: null });
  const row = await activeRun(db, ownerId, p.data.roomId);
  if (!row || row.run.id !== p.data.runId) return ok({ typingUntil: null });
  const current = row.roomRun.typingUntil;
  if (current && current.getTime() - now.getTime() > TYPING_MS - PING_EVERY_MS)
    return ok({ typingUntil: current.toISOString() });
  const until = new Date(now.getTime() + TYPING_MS);
  await repo.setRoomRunTyping(db, ownerId, row.run.id, until);
  return ok({ typingUntil: until.toISOString() });
}

const inputSchema = z.object({
  roomId: z.string().min(1),
  message: z.object({
    id: z.string().min(1).max(100),
    text: z
      .string()
      .transform((s) => s.trim())
      .pipe(z.string().min(1).max(8000)),
  }),
});

/**
 * Stores the owner's message during a run (FR-011). Returns null when the room has no run
 * going, so the caller starts an owner round as before.
 */
export async function addRunInput(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<ActionResult<{ runId: string; stored: true }> | null> {
  const p = inputSchema.safeParse(raw);
  if (!p.success) return null;
  if (!(await roomsEnabled(db, ownerId))) return null;
  const row = await activeRun(db, ownerId, p.data.roomId);
  if (!row) return null;
  const conversation = await getRoomConversation(db, ownerId, p.data.roomId);
  if (!conversation) return fail("not_found", "Room not found");
  const now = new Date();
  const metadata: MessageMetadataJson = {
    grounded: false,
    invalidMarkers: [],
    model: "",
    status: "complete",
    createdAt: now.toISOString(),
  };
  const inserted = await db
    .insert(messages)
    .values({
      id: p.data.message.id,
      ownerId,
      conversationId: conversation.id,
      role: "user",
      parts: [{ type: "text", text: p.data.message.text }],
      metadata,
    })
    .onConflictDoNothing()
    .returning({ id: messages.id });
  if (!inserted.length)
    return fail("conflict", "That message was already sent");
  await db
    .update(conversations)
    .set({ lastMessageAt: now })
    .where(
      and(
        eq(conversations.ownerId, ownerId),
        eq(conversations.id, conversation.id),
      ),
    );
  await repo.setRoomRunTyping(db, ownerId, row.run.id, null);
  return ok({ runId: row.run.id, stored: true });
}
