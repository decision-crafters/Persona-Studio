import { beforeAll, describe, expect, it } from "vitest";
import { createMockChatModel } from "@/lib/server/ai/mock-model";
import { ingestText } from "./helpers";
import { chunksOfStream, roomCtx, setupRoom } from "./rooms-helpers";

/**
 * 002 T019, threat row RM2 (FR-006, FR-007, SC-001, C-01): each member answers from its
 * own knowledge. A member's citations point only to its own sources; a member whose
 * knowledge doesn't cover the question says so instead of borrowing another's sources.
 */
process.env.RATE_LIMIT_CHAT_PER_10_MIN = "200";

describe("room replies are grounded per persona (RM2)", () => {
  let ctx: Awaited<ReturnType<typeof setupRoom>>;

  beforeAll(async () => {
    ctx = await setupRoom(["Keeper", "Gardener"]);
    await ingestText(
      ctx.db,
      ctx.ownerId,
      ctx.personas.Keeper,
      "Keeper's log",
      "The lamp was relit on 3 May 1923 after the storm.",
    );
    await ingestText(
      ctx.db,
      ctx.ownerId,
      ctx.personas.Gardener,
      "Orchard notes",
      "The apple trees were pruned in March.",
    );
  });

  it("cites only the replying persona's own sources", async () => {
    const room = roomCtx(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
      createMockChatModel(),
    );
    const r = await room.start({ text: "When was the lamp relit?" });
    if (!r.ok) throw new Error(r.error.message);
    const keeper = await chunksOfStream(
      await room.turn(r.data.roundId, ctx.personas.Keeper),
    );
    const gardener = await chunksOfStream(
      await room.turn(r.data.roundId, ctx.personas.Gardener),
    );
    const citationsOf = (cs: typeof keeper) =>
      cs
        .filter((c) => c.type === "data-citation")
        .map((c) => (c.data as { sourceTitle?: string }).sourceTitle);
    expect(citationsOf(keeper)).toEqual(["Keeper's log"]);
    expect(citationsOf(gardener)).not.toContain("Keeper's log");
    const sourcesOf = (cs: typeof keeper) =>
      cs.filter((c) => c.type === "source-document").map((c) => c.title);
    expect(sourcesOf(gardener)).not.toContain("Keeper's log");
  });
});
