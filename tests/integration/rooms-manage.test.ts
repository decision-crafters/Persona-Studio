import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import {
  conversations,
  messages,
  roomOutcomes,
  roomRounds,
  rooms,
  toolCalls,
  citations,
} from "@/lib/server/db/schema";
import { createPersona, getPersona } from "@/lib/server/repos/personas";
import { deletePersona } from "@/lib/server/persona-delete";
import { exportPersona } from "@/lib/server/persona-service";
import { setRoomsEnabled } from "@/lib/server/settings-service";
import {
  deleteRoom,
  getRoom,
  renameRoom,
  setFacilitator,
  setRoomMembers,
} from "@/lib/server/rooms/service";
import { startRound } from "@/lib/server/rooms/rounds";
import { seedUser } from "./helpers";
import { chunksOfStream, roomCtx, roomModel, setupRoom } from "./rooms-helpers";

/**
 * 002 T041, T042, T045, and the rest of T006 (FR-002, FR-003, FR-021; threat row RM8):
 * rename, change members (2–5, not during a round), delete (the room and everything in
 * it, never the personas); deleting a persona removes it from rooms but keeps its replies;
 * a persona file never contains room data; another owner can't do any of it.
 */
process.env.RATE_LIMIT_CHAT_PER_10_MIN = "200";

describe("managing rooms", () => {
  let ctx: Awaited<ReturnType<typeof setupRoom>>;
  const id = (n: string) => ctx.personas[n];
  let extra: string;

  beforeAll(async () => {
    ctx = await setupRoom(["Keeper", "Gardener", "Host"]);
    extra = (await createPersona(ctx.db, ctx.ownerId, { name: "Scout" })).id;
    const room = roomCtx(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
      roomModel(["Keeper", "Gardener", "Host"]).model,
    );
    const r = await room.start({ text: "The secret word is lighthouse." });
    if (!r.ok) throw new Error(r.error.message);
    for (const n of ["Keeper", "Gardener", "Host"])
      await chunksOfStream(await room.turn(r.data.roundId, id(n)));
  });

  it("renames a room (1–80 characters, trimmed)", async () => {
    const r = await renameRoom(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      name: "  Harbour council  ",
    });
    expect(r.ok).toBe(true);
    const detail = await getRoom(ctx.db, ctx.ownerId, { roomId: ctx.roomId });
    expect(detail.ok && detail.data.name).toBe("Harbour council");
    for (const name of ["   ", "x".repeat(81)]) {
      const bad = await renameRoom(ctx.db, ctx.ownerId, {
        roomId: ctx.roomId,
        name,
      });
      expect(!bad.ok && bad.error.code).toBe("invalid_input");
    }
  });

  it("changes members (2–5, in the new order) and clears a removed facilitator", async () => {
    await setFacilitator(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      personaId: id("Host"),
    });
    const r = await setRoomMembers(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      personaIds: [extra, id("Gardener"), id("Keeper")],
    });
    expect(r.ok).toBe(true);
    const detail = await getRoom(ctx.db, ctx.ownerId, { roomId: ctx.roomId });
    if (!detail.ok) throw new Error(detail.error.message);
    expect(detail.data.members.map((m) => m.name)).toEqual([
      "Scout",
      "Gardener",
      "Keeper",
    ]);
    expect(detail.data.facilitatorPersonaId).toBeNull();
    // The removed member's earlier reply stays, under its name.
    expect(
      detail.data.messages.some((m) => m.authorPersonaId === id("Host")),
    ).toBe(true);
    for (const personaIds of [
      [id("Keeper")],
      [id("Keeper"), id("Keeper")],
      [id("Keeper"), "not-a-persona"],
    ]) {
      const bad = await setRoomMembers(ctx.db, ctx.ownerId, {
        roomId: ctx.roomId,
        personaIds,
      });
      expect(!bad.ok && bad.error.code).toBe("invalid_input");
    }
  });

  it("a new member doesn't reply to earlier rounds; members can't change during a round", async () => {
    const [earlier] = await ctx.db
      .select()
      .from(roomRounds)
      .where(eq(roomRounds.roomId, ctx.roomId));
    expect(earlier.speakers.map((s) => s.personaId)).not.toContain(extra);
    const r = await startRound(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      kind: "message",
      message: { id: `u-${crypto.randomUUID()}`, text: "Hello" },
    });
    if (!r.ok) throw new Error(r.error.message);
    expect(r.data.speakers.map((s) => s.personaId)).toContain(extra);
    const during = await setRoomMembers(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      personaIds: [id("Keeper"), id("Gardener")],
    });
    expect(!during.ok && during.error.code).toBe("conflict");
    const { stopRound } = await import("@/lib/server/rooms/rounds");
    await stopRound(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      roundId: r.data.roundId,
    });
  });

  it("a persona file never contains room data (FR-021)", async () => {
    const r = await exportPersona(ctx.db, ctx.ownerId, {
      id: id("Keeper"),
      includeMemory: true,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.json).not.toContain("lighthouse");
    expect(r.data.json).not.toContain("Harbour council");
    expect(r.data.json).not.toContain(ctx.roomId);
  });

  it("deleting a persona removes it from the room and keeps its replies", async () => {
    const before = await getRoom(ctx.db, ctx.ownerId, { roomId: ctx.roomId });
    if (!before.ok) throw new Error(before.error.message);
    const keeperReplies = before.data.messages.filter(
      (m) => m.authorPersonaId === id("Keeper"),
    ).length;
    expect(await deletePersona(ctx.db, ctx.ownerId, id("Keeper"))).toBe(true);
    const after = await getRoom(ctx.db, ctx.ownerId, { roomId: ctx.roomId });
    if (!after.ok) throw new Error(after.error.message);
    expect(after.data.members.map((m) => m.name)).toEqual([
      "Scout",
      "Gardener",
    ]);
    expect(
      after.data.messages.filter((m) => m.authorPersonaId === id("Keeper"))
        .length,
    ).toBe(keeperReplies);
  });

  it("a room left with one member refuses new rounds", async () => {
    await deletePersona(ctx.db, ctx.ownerId, extra);
    const r = await startRound(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      kind: "message",
      message: { id: `u-${crypto.randomUUID()}`, text: "Anyone?" },
    });
    expect(!r.ok && (r.error.issues as { reason?: string })?.reason).toBe(
      "too_few_members",
    );
  });

  it("another owner can't rename, change members or delete the room (RM8)", async () => {
    const intruder = await seedUser("Manage Intruder");
    await setRoomsEnabled(ctx.db, intruder, { enabled: true });
    const theirs = (await createPersona(ctx.db, intruder, { name: "Theirs" }))
      .id;
    const rename = await renameRoom(ctx.db, intruder, {
      roomId: ctx.roomId,
      name: "Mine",
    });
    expect(!rename.ok && rename.error.code).toBe("not_found");
    const theirs2 = (
      await createPersona(ctx.db, intruder, { name: "Theirs too" })
    ).id;
    const members = await setRoomMembers(ctx.db, intruder, {
      roomId: ctx.roomId,
      personaIds: [theirs, theirs2],
    });
    expect(!members.ok && members.error.code).toBe("not_found");
    const del = await deleteRoom(ctx.db, intruder, {
      roomId: ctx.roomId,
      confirm: true,
    });
    expect(!del.ok && del.error.code).toBe("not_found");
    expect(
      (await getRoom(ctx.db, ctx.ownerId, { roomId: ctx.roomId })).ok,
    ).toBe(true);
  });

  it("deleting a room removes everything in it and leaves the personas", async () => {
    const room = await setupRoom(["Ana", "Ben"], {
      db: ctx.db,
      ownerId: ctx.ownerId,
    });
    const run = roomCtx(
      ctx.db,
      ctx.ownerId,
      room.roomId,
      roomModel(["Ana", "Ben"]).model,
    );
    const r = await run.start({ text: "Hi" });
    if (!r.ok) throw new Error(r.error.message);
    for (const n of ["Ana", "Ben"])
      await chunksOfStream(await run.turn(r.data.roundId, room.personas[n]));
    const [conv] = await ctx.db
      .select()
      .from(conversations)
      .where(eq(conversations.roomId, room.roomId));
    const unconfirmed = await deleteRoom(ctx.db, ctx.ownerId, {
      roomId: room.roomId,
    });
    expect(!unconfirmed.ok && unconfirmed.error.code).toBe("invalid_input");
    const d = await deleteRoom(ctx.db, ctx.ownerId, {
      roomId: room.roomId,
      confirm: true,
    });
    expect(d.ok).toBe(true);
    const count = async (rows: Promise<unknown[]>) => (await rows).length;
    expect(
      await count(ctx.db.select().from(rooms).where(eq(rooms.id, room.roomId))),
    ).toBe(0);
    expect(
      await count(
        ctx.db
          .select()
          .from(conversations)
          .where(eq(conversations.id, conv.id)),
      ),
    ).toBe(0);
    expect(
      await count(
        ctx.db
          .select()
          .from(messages)
          .where(eq(messages.conversationId, conv.id)),
      ),
    ).toBe(0);
    expect(
      await count(
        ctx.db
          .select()
          .from(toolCalls)
          .where(eq(toolCalls.conversationId, conv.id)),
      ),
    ).toBe(0);
    expect(
      await count(
        ctx.db
          .select()
          .from(roomRounds)
          .where(eq(roomRounds.roomId, room.roomId)),
      ),
    ).toBe(0);
    expect(
      await count(
        ctx.db
          .select()
          .from(roomOutcomes)
          .where(eq(roomOutcomes.roomId, room.roomId)),
      ),
    ).toBe(0);
    void citations;
    for (const p of Object.values(room.personas))
      expect(await getPersona(ctx.db, ctx.ownerId, p)).not.toBeNull();
  });
});
