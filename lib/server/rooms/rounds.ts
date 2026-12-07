import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client";
import {
  conversations,
  messages,
  roomRounds,
  rooms,
  type MessageMetadataJson,
} from "../db/schema";
import { fail, ok, type ActionResult } from "../actions/result";
import { listMessages } from "../repos/conversations";
import {
  getRoomConversation,
  getRoomRow,
  getRoundRow,
  listMembers,
  type RoundRow,
} from "../repos/rooms";
import { noteRoomActivity } from "../grants/service";
import { endOverdueRound } from "./overdue";
import { roomsEnabled } from "./service";
import { planSpeakers, type Slot } from "./speakers";
import { ROOM_UPTAKE_READY } from "./uptake";

/**
 * Room rounds (002 FR-005–FR-008; research R5; contracts/http-routes.md): one owner
 * message (or a discuss request) and the replies it gets. The speakers are fixed when the
 * round starts; one round runs at a time per room (a conditional update on the room's
 * `active_round_id`); a stop refuses every turn not yet started.
 *
 * Failures use the action codes (`conflict`, `invalid_input`, `not_found`) with the
 * contract's reason in `issues.reason` (round_running, too_few_members, …), which the
 * routes return as the error code.
 */
const NOT_FOUND = "Room not found";
const conflict = (reason: string, message: string) =>
  fail("conflict", message, { reason });

const startSchema = z.object({
  roomId: z.string().min(1),
  kind: z.enum(["message", "discuss"]),
  message: z
    .object({
      id: z.string().min(1).max(100),
      text: z
        .string()
        .transform((s) => s.trim())
        .pipe(z.string().min(1).max(8000)),
    })
    .optional(),
  addressed: z.array(z.string().min(1).max(100)).max(5).optional(),
});

export type StartedRound = {
  roundId: string;
  style: "independent" | "in_turn";
  speakers: Slot[];
  /** 021: the setting the round started with. */
  uptake: boolean;
};

export async function startRound(
  db: Db,
  ownerId: string,
  input: unknown,
  /**
   * 003: a room run's own round (server only, never from a request). Without it, a round
   * is refused while the room has a run going (FR-003).
   */
  run?: { runId: string; position: number; style: "independent" | "in_turn" },
): Promise<ActionResult<StartedRound>> {
  const parsed = startSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Invalid round");
  const { roomId, kind, message } = parsed.data;
  const addressed = [...new Set(parsed.data.addressed ?? [])];
  if (kind === "message" && !message)
    return fail("invalid_input", "Write a message to the room");
  if (kind === "discuss" && (message || addressed.length))
    return fail("invalid_input", "A discuss round takes no message");
  if (!(await roomsEnabled(db, ownerId))) return fail("not_found", NOT_FOUND);
  await endOverdueRound(db, ownerId, roomId);
  const room = await getRoomRow(db, ownerId, roomId);
  if (!room) return fail("not_found", NOT_FOUND);
  if (room.activeRunId && room.activeRunId !== run?.runId)
    return conflict(
      "run_running",
      "The room is working on a goal; stop the run to write to it",
    );
  const conversation = await getRoomConversation(db, ownerId, roomId);
  if (!conversation) return fail("not_found", NOT_FOUND);
  const members = (await listMembers(db, ownerId, [roomId])).get(roomId) ?? [];
  if (members.length < 2)
    return conflict(
      "too_few_members",
      "Add another persona to the room before continuing",
    );
  const memberIds = members.map((m) => m.personaId);
  if (addressed.some((id) => !memberIds.includes(id)))
    return fail("invalid_input", "Name only personas in this room");
  const history = await listMessages(db, ownerId, conversation.id);
  if (kind === "discuss" && !history.some((m) => m.role === "assistant"))
    return conflict("nothing_to_discuss", "There's nothing to discuss yet");
  if (message && history.some((m) => m.id === message.id))
    return fail("conflict", "Message already sent");

  const speakers = planSpeakers({
    members: memberIds,
    facilitatorId: room.facilitatorPersonaId,
    addressed: kind === "discuss" ? [] : addressed,
  });
  // A discuss round is always sequential: members respond to one another.
  // A run sets its own (its first round is independent whatever the room's style).
  const style =
    run?.style ?? (kind === "discuss" ? "in_turn" : room.roundStyle);
  const roundId = randomUUID();
  const now = new Date();
  let uptake = false;
  // 027: a round's start is activity in the room's own session (a run's rounds belong to the
  // run's session). Checked before the round runs: a session already idle is ended here,
  // never renewed by the running round.
  if (!run) await noteRoomActivity(db, ownerId, roomId);
  const started = await db.transaction(async (tx) => {
    const claimed = await tx
      .update(rooms)
      .set({ activeRoundId: roundId, lastActivityAt: now, updatedAt: now })
      .where(
        and(
          eq(rooms.ownerId, ownerId),
          eq(rooms.id, roomId),
          isNull(rooms.activeRoundId),
          run ? eq(rooms.activeRunId, run.runId) : isNull(rooms.activeRunId),
        ),
      )
      .returning({ uptake: rooms.uptake });
    if (!claimed.length) return false;
    // The gate is also an off switch: no new round has uptake while it is false.
    uptake = ROOM_UPTAKE_READY && claimed[0].uptake;
    await tx.insert(roomRounds).values({
      id: roundId,
      ownerId,
      roomId,
      kind,
      style,
      ownerMessageId: message?.id ?? null,
      speakers,
      addressed,
      uptake,
      ...(run ? { runId: run.runId, runPosition: run.position } : {}),
    });
    if (message) {
      const metadata: MessageMetadataJson = {
        grounded: false,
        invalidMarkers: [],
        model: "",
        status: "complete",
        createdAt: now.toISOString(),
        roomRoundId: roundId,
      };
      await tx.insert(messages).values({
        id: message.id,
        ownerId,
        conversationId: conversation.id,
        role: "user",
        parts: [{ type: "text", text: message.text }],
        metadata,
      });
    }
    await tx
      .update(conversations)
      .set({ lastMessageAt: now })
      .where(eq(conversations.id, conversation.id));
    return true;
  });
  if (!started)
    return conflict("round_running", "Wait for the current round to finish");
  return ok({ roundId, style, speakers, uptake });
}

/** Marks a running round stopped (idempotent) and frees the room for the next one. */
export async function stopRound(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ status: "stopped" | "complete" }>> {
  const parsed = z
    .object({ roomId: z.string().min(1), roundId: z.string().min(1) })
    .safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Invalid round");
  if (!(await roomsEnabled(db, ownerId))) return fail("not_found", NOT_FOUND);
  const round = await getRoundRow(
    db,
    ownerId,
    parsed.data.roomId,
    parsed.data.roundId,
  );
  if (!round) return fail("not_found", "Round not found");
  if (round.status === "complete") return ok({ status: "complete" });
  // 027: record the end while the round still runs, so the session isn't read as idle.
  if (!round.runId && round.status === "running")
    await noteRoomActivity(db, ownerId, round.roomId);
  await db
    .update(roomRounds)
    .set({ status: "stopped", finishedAt: new Date() })
    .where(and(eq(roomRounds.id, round.id), eq(roomRounds.status, "running")));
  await releaseRoom(db, ownerId, round.roomId, round.id);
  return ok({ status: "stopped" });
}

async function releaseRoom(
  db: Db,
  ownerId: string,
  roomId: string,
  roundId: string,
) {
  await db
    .update(rooms)
    .set({ activeRoundId: null, lastActivityAt: new Date() })
    .where(
      and(
        eq(rooms.ownerId, ownerId),
        eq(rooms.id, roomId),
        eq(rooms.activeRoundId, roundId),
      ),
    );
}

type Row = Awaited<ReturnType<typeof listMessages>>[number];

/** The message of each speaker slot in this round, if it exists yet. */
export function slotMessages(round: RoundRow, rows: readonly Row[]) {
  return round.speakers.map((slot) =>
    rows.find(
      (r) =>
        r.role === "assistant" &&
        r.authorPersonaId === slot.personaId &&
        r.metadata?.roomRoundId === round.id &&
        r.metadata?.roomTurn === slot.turn,
    ),
  );
}

/** A turn has finished when its reply is saved with no approval still waiting. */
export function isFinished(row: Row | undefined): boolean {
  if (!row) return false;
  return !(row.parts as { type?: string; state?: string }[]).some(
    (p) => p.type === "dynamic-tool" && p.state === "approval-requested",
  );
}

/** Completes the round once every speaker's turn has finished, and frees the room. */
export async function completeRoundIfDone(
  db: Db,
  ownerId: string,
  roomId: string,
  roundId: string,
) {
  const round = await getRoundRow(db, ownerId, roomId, roundId);
  if (!round || round.status !== "running") return;
  const conversation = await getRoomConversation(db, ownerId, roomId);
  if (!conversation) return;
  const rows = await listMessages(db, ownerId, conversation.id);
  if (!slotMessages(round, rows).every(isFinished)) return;
  // 027: record the end while the round still runs, so the session isn't read as idle.
  if (!round.runId) await noteRoomActivity(db, ownerId, roomId);
  const done = await db
    .update(roomRounds)
    .set({ status: "complete", finishedAt: new Date() })
    .where(and(eq(roomRounds.id, round.id), eq(roomRounds.status, "running")))
    .returning({ id: roomRounds.id });
  if (!done.length) return;
  await releaseRoom(db, ownerId, roomId, round.id);
}
