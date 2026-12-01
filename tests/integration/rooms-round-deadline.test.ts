import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { messages, personas, roomRounds, rooms } from "@/lib/server/db/schema";
import { listMessages } from "@/lib/server/repos/conversations";
import {
  claimSlot,
  getRoomConversation,
  getRoundRow,
  touchRound,
} from "@/lib/server/repos/rooms";
import { draftOutcome } from "@/lib/server/rooms/outcomes";
import {
  endOverdueRound,
  ROUND_ABANDONED_MS,
  ROUND_OVERDUE_MS,
} from "@/lib/server/rooms/overdue";
import { startRound, stopRound } from "@/lib/server/rooms/rounds";
import { getRoom, setRoomMembers } from "@/lib/server/rooms/service";
import { ROOM_TURN_LIMIT_MS } from "@/lib/server/rooms/turn-limit";
import { chunksOfStream, roomCtx, roomModel, setupRoom } from "./rooms-helpers";

/** #77: a round ends by itself, whatever happened to its turns or its page. */
const N = ["A", "B", "C", "D"];
let ctx: Awaited<ReturnType<typeof setupRoom>>;
let room: ReturnType<typeof roomCtx>;
let roundId: string;

const start = async (kind: "message" | "discuss") => {
  const s = await room.start(kind === "message" ? { text: "Hi?" } : { kind });
  if (!s.ok) throw new Error(s.error.message);
  roundId = s.data.roundId;
};
const speak = async (n: string) =>
  void (await chunksOfStream(await room.turn(roundId, ctx.personas[n])));
/** A request that claimed its turn and was then killed, with nothing saved. */
const cutOff = (slot: number) =>
  claimSlot(ctx.db, ctx.ownerId, roundId, String(slot));
const age = (ms: number) =>
  ctx.db
    .update(roomRounds)
    .set({ turnAt: new Date(Date.now() - ms) })
    .where(eq(roomRounds.id, roundId));
const sweep = () => endOverdueRound(ctx.db, ctx.ownerId, ctx.roomId);
const round = async () =>
  (await getRoundRow(ctx.db, ctx.ownerId, ctx.roomId, roundId))!;
const held = async () =>
  (await ctx.db.select().from(rooms).where(eq(rooms.id, ctx.roomId)))[0]
    .activeRoundId;
const replies = async () => {
  const c = (await getRoomConversation(ctx.db, ctx.ownerId, ctx.roomId))!;
  return (await listMessages(ctx.db, ctx.ownerId, c.id)).filter(
    (m) => m.metadata?.roomRoundId === roundId && m.role === "assistant",
  );
};
const unanswered = async () =>
  (await replies())
    .filter((m) => m.metadata?.notAnswered)
    .map((m) => N.find((n) => ctx.personas[n] === m.authorPersonaId))
    .sort();
/** Gives a member's saved reply a card that waits for the owner. */
const waiting = async (n: string) => {
  const m = (await replies()).find(
    (r) => r.authorPersonaId === ctx.personas[n],
  )!;
  await ctx.db
    .update(messages)
    .set({
      parts: [
        {
          type: "dynamic-tool",
          toolName: "t",
          toolCallId: "c",
          state: "approval-requested",
          input: {},
          approval: { id: "a" },
        },
      ],
    })
    .where(eq(messages.id, m.id));
};
const over = ROUND_OVERDUE_MS + 1000;
const gone = ROUND_ABANDONED_MS + 1000;

beforeEach(async () => {
  process.env.RATE_LIMIT_CHAT_PER_10_MIN = "1000";
  ctx = await setupRoom(N);
  room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, roomModel(N).model);
});

describe("what ends", () => {
  it("the limit is past anything a live turn can take", () => {
    expect(ROUND_OVERDUE_MS).toBeGreaterThan(300_000); // the route's maxDuration
    expect(ROUND_OVERDUE_MS).toBeGreaterThan(ROOM_TURN_LIMIT_MS);
    expect(ROUND_ABANDONED_MS).toBeGreaterThan(ROUND_OVERDUE_MS);
  });

  it("independent: one cut off, the others done: closed, and it says who", async () => {
    await start("message");
    await cutOff(1);
    for (const n of ["A", "C", "D"]) await speak(n);
    await age(over);
    await sweep();
    expect((await round()).status).toBe("complete");
    expect(await held()).toBeNull();
    expect(await unanswered()).toEqual(["B"]);
    expect((await replies()).length).toBe(4);
  });

  it("the reply of one who didn't answer is empty and failed", async () => {
    await start("message");
    await cutOff(1);
    for (const n of ["A", "C", "D"]) await speak(n);
    await age(over);
    await sweep();
    const m = (await replies()).find((r) => r.metadata?.notAnswered)!;
    expect(m.parts).toEqual([{ type: "text", text: "" }]);
    expect(m.metadata).toMatchObject({ status: "failed", grounded: false });
  });

  it("discuss: one cut off: the next may speak, and the round ends normally", async () => {
    await start("message");
    for (const n of N) await speak(n);
    await start("discuss");
    await speak("A");
    await cutOff(1);
    expect((await room.turn(roundId, ctx.personas.C)).ok).toBe(false);
    await age(over);
    await sweep();
    expect((await round()).status).toBe("running");
    expect(await unanswered()).toEqual(["B"]);
    await speak("C");
    await speak("D");
    expect((await round()).status).toBe("complete");
    expect(await held()).toBeNull();
  });

  it("moving on gives the next speakers a whole limit", async () => {
    await start("message");
    for (const n of N) await speak(n);
    await start("discuss");
    await cutOff(0);
    await age(over);
    await sweep();
    expect(Date.now() - (await round()).turnAt.getTime()).toBeLessThan(60_000);
    await sweep();
    expect(await unanswered()).toEqual(["A"]);
  });

  it("the page was closed: nobody starts, and the round ends with all of them named", async () => {
    await start("message");
    await speak("A");
    await age(over);
    await sweep();
    expect((await round()).status).toBe("complete");
    expect(await unanswered()).toEqual(["B", "C", "D"]);
  });

  it("long abandoned with one cut off: it ends at once, and nobody is started", async () => {
    await start("message");
    for (const n of N) await speak(n);
    await start("discuss");
    await speak("A");
    await cutOff(1);
    await age(gone);
    await sweep();
    expect((await round()).status).toBe("complete");
    expect(await unanswered()).toEqual(["B", "C", "D"]);
  });

  it("every reply saved but the round never closed", async () => {
    await start("message");
    for (const n of N) await speak(n);
    await ctx.db
      .update(roomRounds)
      .set({ status: "running", finishedAt: null })
      .where(eq(roomRounds.id, roundId));
    await ctx.db
      .update(rooms)
      .set({ activeRoundId: roundId })
      .where(eq(rooms.id, ctx.roomId));
    await age(over);
    await sweep();
    expect((await round()).status).toBe("complete");
    expect(await held()).toBeNull();
    expect(await unanswered()).toEqual([]);
  });

  it("a room held by a round that already ended is freed", async () => {
    await start("message");
    await ctx.db
      .update(roomRounds)
      .set({ status: "complete" })
      .where(eq(roomRounds.id, roundId));
    await sweep();
    expect(await held()).toBeNull();
  });

  it("a speaker whose persona was deleted doesn't hold it", async () => {
    await start("message");
    for (const n of ["A", "C", "D"]) await speak(n);
    await ctx.db.delete(personas).where(eq(personas.id, ctx.personas.B));
    await age(over);
    await sweep();
    expect((await round()).status).toBe("complete");
  });
});

describe("what doesn't", () => {
  const unchanged = async () => {
    const before = [await round(), (await replies()).length] as const;
    await sweep();
    expect([await round(), (await replies()).length]).toEqual(before);
    expect(await held()).toBe(roundId);
  };

  it("a turn still within the limit", async () => {
    await start("message");
    await cutOff(1);
    await age(ROUND_OVERDUE_MS - 5000);
    await unchanged();
  });

  it("an old round whose latest turn just started", async () => {
    await start("message");
    await age(gone);
    await cutOff(3);
    await unchanged();
  });

  it("a resume just started", async () => {
    await start("message");
    await speak("A");
    await age(gone);
    expect(await touchRound(ctx.db, ctx.ownerId, roundId)).toBe(true);
    await unchanged();
  });

  it("a run's round, however old", async () => {
    await start("message");
    await cutOff(1);
    const { runs } = await import("@/lib/server/db/schema");
    await ctx.db.insert(runs).values({
      id: "run-deadline",
      ownerId: ctx.ownerId,
      kind: "room",
      status: "running",
    } as never);
    await ctx.db
      .update(roomRounds)
      .set({ runId: "run-deadline", runPosition: 0 })
      .where(eq(roomRounds.id, roundId));
    await age(gone);
    await unchanged();
  });

  it("another owner's room", async () => {
    await start("message");
    await cutOff(1);
    await age(gone);
    await endOverdueRound(ctx.db, "someone-else", ctx.roomId);
    expect((await round()).status).toBe("running");
  });

  it("a reply waiting for a card: it keeps its card, and the round stays open", async () => {
    await start("message");
    for (const n of ["A", "C", "D"]) await speak(n);
    await waiting("A");
    const card = (await replies()).find(
      (r) => r.authorPersonaId === ctx.personas.A,
    )!;
    await age(gone);
    await sweep();
    expect((await round()).status).toBe("running");
    expect(await held()).toBe(roundId);
    expect(
      (await replies()).find((r) => r.authorPersonaId === ctx.personas.A)!
        .parts,
    ).toEqual(card.parts);
    // B wasn't waiting for A (independent), so it is marked, and can't start any more.
    expect(await unanswered()).toEqual(["B"]);
    expect(await cutOff(1)).toBe(false);
  });

  it("discuss behind a card: the speakers waiting for it aren't marked", async () => {
    await start("message");
    for (const n of N) await speak(n);
    await start("discuss");
    await speak("A");
    await waiting("A");
    await age(gone);
    await sweep();
    expect((await round()).status).toBe("running");
    expect(await unanswered()).toEqual([]);
  });

  it("the card of a deleted persona can't be decided, so it doesn't hold the round", async () => {
    await start("message");
    for (const n of N) await speak(n);
    // As a reply that stopped at a card leaves it: saved, and the round still running.
    await waiting("A");
    await ctx.db
      .update(roomRounds)
      .set({ status: "running", finishedAt: null })
      .where(eq(roomRounds.id, roundId));
    await ctx.db
      .update(rooms)
      .set({ activeRoundId: roundId })
      .where(eq(rooms.id, ctx.roomId));
    await age(over);
    await unchanged();
    await ctx.db.delete(personas).where(eq(personas.id, ctx.personas.A));
    await sweep();
    expect((await round()).status).toBe("complete");
  });

  it("a resume restarts the clock before it decides anything", async () => {
    await start("message");
    for (const n of ["A", "B", "C"]) await speak(n);
    await waiting("A");
    // D has its turn, so the turn's own look at the round has nothing to restart.
    await cutOff(3);
    await age(0);
    await sweep();
    await ctx.db
      .update(roomRounds)
      .set({ turnAt: new Date(Date.now() - ROUND_OVERDUE_MS + 30_000) })
      .where(eq(roomRounds.id, roundId));
    await room.turn(roundId, ctx.personas.A, "reply", [
      { approvalId: "a", approved: true },
    ]);
    expect(Date.now() - (await round()).turnAt.getTime()).toBeLessThan(60_000);
  });

  it("a stopped round stays stopped", async () => {
    await start("message");
    await stopRound(ctx.db, ctx.ownerId, { roomId: ctx.roomId, roundId });
    await age(gone);
    await sweep();
    expect((await round()).status).toBe("stopped");
    expect(await unanswered()).toEqual([]);
  });
});

describe("afterwards", () => {
  it("a slot that was marked can't be claimed, and sweeping again adds nothing", async () => {
    await start("message");
    await speak("A");
    await age(over);
    await sweep();
    expect(await cutOff(1)).toBe(false);
    expect((await room.turn(roundId, ctx.personas.B)).ok).toBe(false);
    await sweep();
    expect((await replies()).length).toBe(4);
  });

  it("a resume is refused once the round ended", async () => {
    await start("message");
    await age(over);
    await sweep();
    expect(await touchRound(ctx.db, ctx.ownerId, roundId)).toBe(false);
  });

  it("claiming a turn restarts the clock", async () => {
    await start("message");
    await age(gone);
    await cutOff(0);
    expect(Date.now() - (await round()).turnAt.getTime()).toBeLessThan(60_000);
  });
});

describe("where it is noticed", () => {
  beforeEach(async () => {
    await start("message");
    for (const n of ["A", "C", "D"]) await speak(n);
    await cutOff(1);
    await age(over);
  });

  it("opening the room", async () => {
    const r = await getRoom(ctx.db, ctx.ownerId, { roomId: ctx.roomId });
    expect(r.ok && r.data.activeRound).toBeNull();
    expect(r.ok && r.data.activeRoundId).toBeNull();
  });
  it("starting a round", async () => {
    const r = await startRound(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      kind: "discuss",
    });
    expect(r.ok).toBe(true);
  });
  it("drafting an outcome", async () => {
    const r = await draftOutcome(
      {
        db: ctx.db,
        ownerId: ctx.ownerId,
        model: roomModel(N).model,
        embed: async () => null,
      } as never,
      { roomId: ctx.roomId, drafterPersonaId: ctx.personas.A },
    );
    expect(!r.ok && r.error.message).not.toContain("current round");
  });
  it("changing the members", async () => {
    const r = await setRoomMembers(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      personaIds: [ctx.personas.A, ctx.personas.B],
    });
    expect(r.ok).toBe(true);
  });
});

it("a turn notices: in discuss the next speaker isn't refused", async () => {
  await start("message");
  for (const n of N) await speak(n);
  await start("discuss");
  await speak("A");
  await cutOff(1);
  await age(over);
  await speak("C");
  expect(await unanswered()).toEqual(["B"]);
});
