import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Bug room-round-stays-running (#15): an ordinary round must close as soon as its last
 * turn ends, even on a serverless host where work left running after a response may be
 * paused, and even when a turn is refused before it starts.
 */
const h = vi.hoisted(() => ({
  ownerId: "",
  after: [] as Promise<unknown>[],
}));

vi.mock("@/lib/server/require-owner", () => ({
  ownerOr401: async () => ({
    ownerId: h.ownerId,
    name: "Owner",
    email: "owner@example.test",
  }),
}));

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: Promise<unknown> | (() => unknown)) => {
    h.after.push(
      typeof task === "function" ? Promise.resolve().then(task) : task,
    );
  },
}));

import { messages, roomRounds, rooms } from "@/lib/server/db/schema";
import { POST as turnPOST } from "@/app/api/rooms/[roomId]/turn/route";
import { requestSignal } from "@/lib/server/request-signal";
import { chunksOfStream, roomCtx, roomModel, setupRoom } from "./rooms-helpers";

const NAMES = ["Keeper", "Gardener"];

describe("an ordinary round closes when its last turn ends (#15)", () => {
  let ctx: Awaited<ReturnType<typeof setupRoom>>;
  const id = (n: string) => ctx.personas[n];
  const roomRow = async () =>
    (await ctx.db.select().from(rooms).where(eq(rooms.id, ctx.roomId)))[0];
  const roundRow = async (roundId: string) =>
    (
      await ctx.db.select().from(roomRounds).where(eq(roomRounds.id, roundId))
    )[0];

  beforeAll(() => {
    process.env.AI_PROVIDER = "mock";
  });

  beforeEach(async () => {
    process.env.RATE_LIMIT_CHAT_PER_10_MIN = "200";
    h.after.length = 0;
    ctx = await setupRoom(NAMES);
    h.ownerId = ctx.ownerId;
  });

  it("the turn route keeps the round's completion alive with after()", async () => {
    const room = roomCtx(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
      roomModel(NAMES).model,
    );
    const r = await room.start({ text: "Hello room" });
    if (!r.ok) throw new Error(r.error.message);
    for (const n of NAMES) {
      const res = await turnPOST(
        new Request(`http://localhost/api/rooms/${ctx.roomId}/turn`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            roundId: r.data.roundId,
            personaId: id(n),
            turn: "reply",
          }),
        }),
        { params: Promise.resolve({ roomId: ctx.roomId }) },
      );
      expect(res.status).toBe(200);
      await res.text();
    }
    // The completion is handed to the platform, not left floating after the response.
    expect(h.after).toHaveLength(NAMES.length);
    await Promise.all(h.after);
    expect((await roundRow(r.data.roundId)).status).toBe("complete");
    expect((await roomRow()).activeRoundId).toBeNull();
  });

  it("a turn refused by the reply limit ends that slot, so the round still closes", async () => {
    process.env.RATE_LIMIT_CHAT_PER_10_MIN = "1";
    const room = roomCtx(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
      roomModel(NAMES).model,
    );
    const r = await room.start({ text: "Hello room" });
    if (!r.ok) throw new Error(r.error.message);
    await chunksOfStream(await room.turn(r.data.roundId, id("Keeper")));
    const refused = await room.turn(r.data.roundId, id("Gardener"));
    expect(!refused.ok && refused.status).toBe(429);

    const stored = await ctx.db
      .select()
      .from(messages)
      .where(eq(messages.authorPersonaId, id("Gardener")));
    expect(stored).toHaveLength(1);
    expect(stored[0].metadata).toMatchObject({
      status: "failed",
      roomRoundId: r.data.roundId,
      roomTurn: "reply",
    });
    // Nothing the other members would read as Gardener's words.
    expect(JSON.stringify(stored[0].parts)).not.toMatch(/limit/i);

    expect((await roundRow(r.data.roundId)).status).toBe("complete");
    expect((await roomRow()).activeRoundId).toBeNull();
    // The slot is spent: a retry is refused as already taken, not run twice.
    const again = await room.turn(r.data.roundId, id("Gardener"));
    expect(!again.ok && again.code).toBe("round_not_running");
  });

  it("a refusal for a turn that isn't ready yet changes nothing", async () => {
    process.env.RATE_LIMIT_CHAT_PER_10_MIN = "200";
    const { setRoundStyle } = await import("@/lib/server/rooms/service");
    await setRoundStyle(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      style: "in_turn",
    });
    const room = roomCtx(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
      roomModel(NAMES).model,
    );
    const r = await room.start({ text: "In turn" });
    if (!r.ok) throw new Error(r.error.message);
    const early = await room.turn(r.data.roundId, r.data.speakers[1].personaId);
    expect(!early.ok && early.code).toBe("not_your_turn");
    expect((await roundRow(r.data.roundId)).claimed).toEqual([]);
    expect((await roundRow(r.data.roundId)).status).toBe("running");
  });
});

describe("a turn's time limit", () => {
  it("aborts the request signal before the platform's limit", async () => {
    // AbortSignal.timeout runs on Node's own timers, which fake timers don't drive.
    const signal = requestSignal(new Request("http://localhost/"), {
      timeoutMs: 20,
    });
    expect(signal.aborted).toBe(false);
    await new Promise((r) => setTimeout(r, 60));
    expect(signal.aborted).toBe(true);
  });

  it("still follows the request's own abort", () => {
    const c = new AbortController();
    const signal = requestSignal(
      new Request("http://localhost/", { signal: c.signal }),
      { timeoutMs: 60_000 },
    );
    c.abort();
    expect(signal.aborted).toBe(true);
  });
});
