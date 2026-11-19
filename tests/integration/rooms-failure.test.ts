import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { messages, rooms } from "@/lib/server/db/schema";
import { setRoundStyle } from "@/lib/server/rooms/service";
import { chunksOfStream, roomCtx, roomModel, setupRoom } from "./rooms-helpers";

/**
 * 002 quickstart V11 (edge cases): when one member's model fails, the failure stays on
 * that member's turn. The other members still reply, in turn order too, and the round
 * ends so the room can carry on.
 */
process.env.RATE_LIMIT_CHAT_PER_10_MIN = "200";
const NAMES = ["Keeper", "Gardener", "Host"];

describe("a member's model fails", () => {
  let ctx: Awaited<ReturnType<typeof setupRoom>>;
  let room: ReturnType<typeof roomCtx>;
  const id = (n: string) => ctx.personas[n];

  beforeAll(async () => {
    ctx = await setupRoom(NAMES);
    const m = roomModel(NAMES, (name) => {
      if (name === "Gardener") throw new Error("model unavailable");
      return `${name} answers.`;
    });
    room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, m.model);
  });

  it("shows the failure on that turn only; the others reply and the round ends", async () => {
    await setRoundStyle(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      style: "in_turn",
    });
    const r = await room.start({ text: "Status report, please." });
    if (!r.ok) throw new Error(r.error.message);
    for (const n of NAMES)
      await chunksOfStream(await room.turn(r.data.roundId, id(n)));

    const replies = await ctx.db
      .select({
        author: messages.authorPersonaId,
        metadata: messages.metadata,
        parts: messages.parts,
      })
      .from(messages)
      .where(
        and(eq(messages.ownerId, ctx.ownerId), eq(messages.role, "assistant")),
      );
    const byAuthor = (n: string) => replies.find((x) => x.author === id(n));
    const status = (n: string) =>
      (byAuthor(n)?.metadata as { status?: string } | null)?.status;
    expect(status("Keeper")).toBe("complete");
    expect(status("Gardener")).toBe("failed");
    expect(status("Host")).toBe("complete");
    expect(JSON.stringify(byAuthor("Host")?.parts)).toContain("Host answers.");

    const [row] = await ctx.db
      .select()
      .from(rooms)
      .where(eq(rooms.id, ctx.roomId));
    expect(row.activeRoundId).toBeNull();
    const next = await room.start({ text: "And now?" });
    expect(next.ok).toBe(true);
  });
});
