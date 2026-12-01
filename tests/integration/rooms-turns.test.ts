import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { rooms, roomRounds } from "@/lib/server/db/schema";
import { stopRound } from "@/lib/server/rooms/rounds";
import { setFacilitator, setRoundStyle } from "@/lib/server/rooms/service";
import { getRoom } from "@/lib/server/rooms/service";
import {
  chunksOfStream,
  roomCtx,
  roomModel,
  setupRoom,
  textOfChunks,
} from "./rooms-helpers";

/**
 * 002 T017, T018, T020 (FR-005–FR-010, SC-008; threat rows RM4, RM5): rounds, turn order
 * and independence, through the room services with a model scripted per persona.
 */
// Many turns from one owner here; the limit itself is tested in rate-limit.test.ts.
process.env.RATE_LIMIT_CHAT_PER_10_MIN = "200";
const NAMES = ["Keeper", "Gardener", "Host"];

describe("room rounds and turns", () => {
  let ctx: Awaited<ReturnType<typeof setupRoom>>;
  let m: ReturnType<typeof roomModel>;
  let room: ReturnType<typeof roomCtx>;
  const id = (name: string) => ctx.personas[name];

  beforeAll(async () => {
    ctx = await setupRoom(NAMES);
    m = roomModel(NAMES, (name, prompt) =>
      name === "Keeper" && prompt.includes("secret")
        ? "Keeper's secret answer is 42."
        : `${name} answers.`,
    );
    room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, m.model);
  });

  const roomRow = async () =>
    (await ctx.db.select().from(rooms).where(eq(rooms.id, ctx.roomId)))[0];
  const roundRow = async (roundId: string) =>
    (
      await ctx.db.select().from(roomRounds).where(eq(roomRounds.id, roundId))
    )[0];

  it("starts a round, refuses a second, and completes after the last speaker", async () => {
    const r = await room.start({ text: "Hello room" });
    expect(r.ok && r.data).toMatchObject({
      style: "independent",
      speakers: NAMES.map((n) => ({ personaId: id(n), turn: "reply" })),
    });
    if (!r.ok) return;
    const second = await room.start({ text: "Again" });
    expect(!second.ok && second.error.code).toBe("conflict");
    for (const n of NAMES) {
      const cs = await chunksOfStream(await room.turn(r.data.roundId, id(n)));
      expect(textOfChunks(cs)).toBe(`${n} answers.`);
    }
    expect((await roundRow(r.data.roundId)).status).toBe("complete");
    expect((await roomRow()).activeRoundId).toBeNull();
  });

  it("refuses a turn already taken, a non-speaker, and turns after a stop", async () => {
    const r = await room.start({ text: "Second", addressed: [id("Keeper")] });
    if (!r.ok) throw new Error(r.error.message);
    expect(r.data.speakers).toEqual([
      { personaId: id("Keeper"), turn: "reply" },
    ]);
    const outsider = await room.turn(r.data.roundId, id("Gardener"));
    expect(!outsider.ok && outsider.code).toBe("invalid_input");
    await chunksOfStream(await room.turn(r.data.roundId, id("Keeper")));
    const again = await room.turn(r.data.roundId, id("Keeper"));
    expect(!again.ok && again.code).toBe("round_not_running");

    const s = await room.start({ text: "To be stopped" });
    if (!s.ok) throw new Error(s.error.message);
    const stopped = await stopRound(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      roundId: s.data.roundId,
    });
    expect(stopped.ok).toBe(true);
    const late = await room.turn(s.data.roundId, id("Keeper"));
    expect(!late.ok && late.code).toBe("round_not_running");
    expect((await roomRow()).activeRoundId).toBeNull();
  });

  it("a speaker's turn can be claimed only once", async () => {
    const r = await room.start({ text: "Race" });
    if (!r.ok) throw new Error(r.error.message);
    const [a, b] = await Promise.all([
      room.turn(r.data.roundId, id("Keeper")),
      room.turn(r.data.roundId, id("Keeper")),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    const lost = a.ok ? b : a;
    expect(!lost.ok && lost.code).toBe("turn_already_taken");
    await chunksOfStream(a.ok ? a : b);
    await stopRound(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      roundId: r.data.roundId,
    });
  });

  it("independent: no member sees another member's reply from the same round (SC-008)", async () => {
    const r = await room.start({ text: "What is the secret?" });
    if (!r.ok) throw new Error(r.error.message);
    const before = m.calls.length;
    // Keeper answers first; Gardener's turn must not see Keeper's answer.
    await chunksOfStream(await room.turn(r.data.roundId, id("Keeper")));
    await chunksOfStream(await room.turn(r.data.roundId, id("Gardener")));
    await chunksOfStream(await room.turn(r.data.roundId, id("Host")));
    const calls = m.calls.slice(before);
    for (const c of calls.filter((c) => c.persona !== "Keeper"))
      // The answer, not its "42": with uptake on, random reply ids often contain that.
      expect(c.prompt).not.toContain("secret answer is 42");
    expect(calls.map((c) => c.persona).sort()).toEqual([...NAMES].sort());
  });

  it("in turn: each member sees the replies before it", async () => {
    expect(
      (
        await setRoundStyle(ctx.db, ctx.ownerId, {
          roomId: ctx.roomId,
          style: "in_turn",
        })
      ).ok,
    ).toBe(true);
    const r = await room.start({ text: "Tell me the secret again" });
    if (!r.ok) throw new Error(r.error.message);
    expect(r.data.style).toBe("in_turn");
    // Gardener can't go before Keeper in an in-turn round (RM5).
    const early = await room.turn(r.data.roundId, id("Gardener"));
    expect(!early.ok && early.code).toBe("not_your_turn");
    const before = m.calls.length;
    await chunksOfStream(await room.turn(r.data.roundId, id("Keeper")));
    await chunksOfStream(await room.turn(r.data.roundId, id("Gardener")));
    await chunksOfStream(await room.turn(r.data.roundId, id("Host")));
    const gardener = m.calls
      .slice(before)
      .find((c) => c.persona === "Gardener");
    expect(gardener!.prompt).toContain("secret answer is 42");
    expect(gardener!.prompt).toContain("room_reply");
    await setRoundStyle(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      style: "independent",
    });
  });

  it("discuss: members reply again in order and see everything", async () => {
    const r = await room.start({ kind: "discuss" });
    if (!r.ok) throw new Error(r.error.message);
    expect(r.data.style).toBe("in_turn");
    const before = m.calls.length;
    for (const n of NAMES)
      await chunksOfStream(await room.turn(r.data.roundId, id(n)));
    const host = m.calls.slice(before).find((c) => c.persona === "Host");
    expect(host!.prompt).toContain("asked the room to discuss");
    expect(host!.prompt).toContain("Gardener answers.");
  });

  it("a facilitator opens first and closes last", async () => {
    expect(
      (
        await setFacilitator(ctx.db, ctx.ownerId, {
          roomId: ctx.roomId,
          personaId: id("Host"),
        })
      ).ok,
    ).toBe(true);
    const r = await room.start({ text: "Plan the week" });
    if (!r.ok) throw new Error(r.error.message);
    expect(r.data.speakers.map((s) => s.turn)).toEqual([
      "open",
      "reply",
      "reply",
      "close",
    ]);
    const reply = await room.turn(r.data.roundId, id("Keeper"));
    expect(!reply.ok && reply.code).toBe("not_your_turn");
    await chunksOfStream(await room.turn(r.data.roundId, id("Host"), "open"));
    const close = await room.turn(r.data.roundId, id("Host"), "close");
    expect(!close.ok && close.code).toBe("not_your_turn");
    await chunksOfStream(await room.turn(r.data.roundId, id("Keeper")));
    await chunksOfStream(await room.turn(r.data.roundId, id("Gardener")));
    await chunksOfStream(await room.turn(r.data.roundId, id("Host"), "close"));
    expect((await roundRow(r.data.roundId)).status).toBe("complete");
    await setFacilitator(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      personaId: null,
    });
  });

  it("the room reloads with every message, author and round", async () => {
    const detail = await getRoom(ctx.db, ctx.ownerId, { roomId: ctx.roomId });
    expect(detail.ok).toBe(true);
    if (!detail.ok) return;
    const replies = detail.data.messages.filter((x) => x.role === "assistant");
    expect(replies.length).toBeGreaterThan(5);
    expect(replies.every((x) => x.authorPersonaId && x.roomRoundId)).toBe(true);
    expect(
      detail.data.messages.filter((x) => x.role === "user").length,
    ).toBeGreaterThan(3);
  });
});
