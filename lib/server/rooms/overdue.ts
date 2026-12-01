import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, isNotNull } from "drizzle-orm";
import { READ_COMMITTED } from "../account/isolation";
import type { Db } from "../db/client";
import { roomRounds, rooms } from "../db/schema";
import { listMessages, upsertMessage } from "../repos/conversations";
import { getRoomConversation, ownedPersonaIds } from "../repos/rooms";
import { isFinished, slotMessages } from "./rounds";
import { slotReady } from "./speakers";

/**
 * After the latest turn of an owner's round started, how long until the turns with
 * nothing saved count as not answered (#77). Past the turn route's `maxDuration` (300 s),
 * so nothing that could still save a reply is ended.
 */
export const ROUND_OVERDUE_MS = 360_000;
/** After this, the page is gone too: nobody else is waited for. */
export const ROUND_ABANDONED_MS = 2 * ROUND_OVERDUE_MS;

/**
 * Ends what an owner's round can no longer do by itself (#77): the page starts its turns,
 * so a turn cut off after its claim, or a closed page, left it running and the room held.
 * Called wherever a running round matters; there is no timer, so a round nobody looks at
 * waits until somebody does.
 *
 * A turn cut off is saved as an empty failed reply, and the members after it get a whole
 * limit to speak. When none was cut off, or the round is abandoned, those still to start
 * are marked too and the round closes. A reply waiting for a card is left alone, with the
 * speakers behind it: nothing here decides a card. A run's rounds are its engine's.
 *
 * The locks are what make it safe: a claim updates the same round row, so it either comes
 * first (and the turn isn't overdue) or finds its slot taken. Room before round, as a
 * room's deletion takes them.
 */
export async function endOverdueRound(
  db: Db,
  ownerId: string,
  roomId: string,
): Promise<void> {
  // Most rooms hold nothing; look without a lock first.
  const [seen] = await db
    .select({ id: rooms.id })
    .from(rooms)
    .where(
      and(
        eq(rooms.ownerId, ownerId),
        eq(rooms.id, roomId),
        isNotNull(rooms.activeRoundId),
      ),
    );
  if (!seen) return;
  await db.transaction(async (t) => {
    const tx = t as unknown as Db;
    const [room] = await tx
      .select()
      .from(rooms)
      .where(and(eq(rooms.ownerId, ownerId), eq(rooms.id, roomId)))
      .for("update");
    if (!room?.activeRoundId) return;
    const [round] = await tx
      .select()
      .from(roomRounds)
      .where(
        and(
          eq(roomRounds.ownerId, ownerId),
          eq(roomRounds.roomId, roomId),
          eq(roomRounds.id, room.activeRoundId),
        ),
      )
      .for("update");
    if (!round || round.runId) return;
    const release = () =>
      tx
        .update(rooms)
        .set({ activeRoundId: null })
        .where(and(eq(rooms.ownerId, ownerId), eq(rooms.id, roomId)));
    // Ended, and cut off before the room was freed.
    if (round.status !== "running") return void (await release());
    const idle = Date.now() - round.turnAt.getTime();
    if (idle < ROUND_OVERDUE_MS) return;
    const conversation = await getRoomConversation(tx, ownerId, roomId);
    if (!conversation) return;

    const slots = slotMessages(
      round,
      await listMessages(tx, ownerId, conversation.id),
    );
    const there = await ownedPersonaIds(
      tx,
      ownerId,
      round.speakers.map((s) => s.personaId),
    );
    // A deleted persona's card can't be decided any more.
    const waiting = round.speakers.map(
      (s, k) => !!slots[k] && !isFinished(slots[k]) && there.has(s.personaId),
    );
    const sequential = round.kind === "discuss" || round.style === "in_turn";
    const cutOff = round.speakers.flatMap((_, k) =>
      !slots[k] && round.claimed.includes(String(k)) ? [k] : [],
    );
    const movesOn = cutOff.length > 0 && idle < ROUND_ABANDONED_MS;
    const unstarted = round.speakers.flatMap((_, k) =>
      !slots[k] &&
      !round.claimed.includes(String(k)) &&
      slotReady({
        sequential,
        slots: round.speakers,
        k,
        finished: waiting.map((w) => !w),
      })
        ? [k]
        : [],
    );
    const ended = movesOn ? cutOff : [...cutOff, ...unstarted];
    for (const k of ended)
      await upsertMessage(tx, ownerId, conversation.id, {
        id: randomUUID(),
        role: "assistant",
        parts: [{ type: "text", text: "" }],
        metadata: {
          grounded: false,
          invalidMarkers: [],
          model: "",
          status: "failed",
          createdAt: new Date().toISOString(),
          roomRoundId: round.id,
          roomTurn: round.speakers[k].turn,
          notAnswered: true,
        },
        authorPersonaId: round.speakers[k].personaId,
      });
    const left = round.speakers.some(
      (_, k) => waiting[k] || (!slots[k] && !ended.includes(k)),
    );
    if (!left) {
      await tx
        .update(roomRounds)
        .set({ status: "complete", finishedAt: new Date() })
        .where(eq(roomRounds.id, round.id));
      await release();
    } else if (ended.length)
      await tx
        .update(roomRounds)
        .set({
          turnAt: new Date(),
          claimed: [...new Set([...round.claimed, ...ended.map(String)])],
        })
        .where(eq(roomRounds.id, round.id));
  }, READ_COMMITTED);
}
