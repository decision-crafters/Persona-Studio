import { createUIMessageStreamResponse, simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listMessages } from "@/lib/server/repos/conversations";
import { getRoomConversation } from "@/lib/server/repos/rooms";
import { runRoomTurn } from "@/lib/server/rooms/turn";
import { roomCtx, roomModel, setupRoom } from "./rooms-helpers";

/**
 * #83: a room reply that stops says why, keeps what it wrote, and the server logs the
 * reason without the reply's text. The owner's Stop in a room doesn't stop a reply, so a
 * stopped one is a time limit or a request that went away.
 */
const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};
/**
 * Writes "Partial words" 400 ms after it is called, then takes a long time over the rest.
 * `onStart` runs when the model is called, so a test can time its limit from there.
 */
const slow = (first = "Partial words", onStart?: () => void) =>
  new MockLanguageModelV4({
    provider: "mock",
    modelId: "slow",
    doStream: async ({ abortSignal }) => {
      onStart?.();
      return {
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start" as const, id: "t" },
            ...(first
              ? [{ type: "text-delta" as const, id: "t", delta: first }]
              : []),
            { type: "text-delta" as const, id: "t", delta: " and the rest." },
            { type: "text-end" as const, id: "t" },
            {
              type: "finish" as const,
              usage,
              finishReason: { unified: "stop" as const, raw: "stop" },
            },
          ],
          initialDelayInMs: 0,
          chunkDelayInMs: 400,
          _internal: {
            delay: (ms?: number) =>
              new Promise((r, j) => {
                const t = setTimeout(r, ms);
                abortSignal?.addEventListener("abort", () => {
                  clearTimeout(t);
                  j(abortSignal.reason);
                });
              }),
          },
        } as never),
      };
    },
  });

describe("a stopped room reply", () => {
  let ctx: Awaited<ReturnType<typeof setupRoom>>;
  let warn: { mock: { calls: unknown[][] } };
  beforeEach(async () => {
    process.env.RATE_LIMIT_CHAT_PER_10_MIN = "1000";
    ctx = await setupRoom(["A", "B"]);
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  const turn = async (signal: AbortSignal, model = slow()) => {
    const r = roomCtx(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
      roomModel(["A", "B"]).model,
    );
    const s = await r.start({ text: "Tell me." });
    if (!s.ok) throw new Error(s.error.message);
    const t = await runRoomTurn(
      { db: ctx.db, ownerId: ctx.ownerId, model, embed: async () => null },
      {
        roomId: ctx.roomId,
        roundId: s.data.roundId,
        personaId: ctx.personas.A,
        turn: "reply",
      },
      { signal },
    );
    if (!t.ok) throw new Error(t.code);
    await createUIMessageStreamResponse({ stream: t.stream })
      .text()
      .catch(() => "");
    await t.done;
    const c = (await getRoomConversation(ctx.db, ctx.ownerId, ctx.roomId))!;
    return (await listMessages(ctx.db, ctx.ownerId, c.id)).find(
      (m) => m.role === "assistant" && m.authorPersonaId === ctx.personas.A,
    )!;
  };
  const logged = () =>
    warn.mock.calls
      .map((c) => String(c[0]))
      .filter((l) => l.includes("[turn.stopped]"));

  it("by the time limit: says so, keeps its words, and is logged without them", async () => {
    // The limit is timed from the model's call, not from before the turn's setup: on a slow
    // runner the setup alone could use up 600 ms before "Partial words" was written (CI on
    // main at 9ff4461). The reason is a TimeoutError, as `AbortSignal.timeout` gives.
    const own = new AbortController();
    const m = await turn(
      own.signal,
      slow(undefined, () =>
        setTimeout(
          () => own.abort(new DOMException("limit", "TimeoutError")),
          600,
        ),
      ),
    );
    expect(m.metadata).toMatchObject({
      status: "stopped",
      stopReason: "time_limit",
    });
    expect(JSON.stringify(m.parts)).toContain("Partial words");
    expect(logged()).toHaveLength(1);
    expect(logged()[0]).toContain("reason=time_limit");
    expect(logged()[0]).toMatch(/model=\S+/);
    expect(logged()[0]).toMatch(/ms=\d+/);
    expect(logged()[0]).not.toContain("Partial");
  });

  it("by a request that went away", async () => {
    const own = new AbortController();
    setTimeout(() => own.abort(), 600);
    const m = await turn(
      AbortSignal.any([own.signal, AbortSignal.timeout(60_000)]),
    );
    expect(m.metadata).toMatchObject({
      status: "stopped",
      stopReason: "disconnected",
    });
    expect(logged()[0]).toContain("reason=disconnected");
  });

  it("one that wrote nothing before the limit is saved with no text, and says so", async () => {
    const m = await turn(AbortSignal.timeout(200), slow(""));
    expect(m.metadata?.stopReason).toBe("time_limit");
    expect(JSON.stringify(m.parts)).not.toContain("the rest");
  });

  it("a reply that finishes says nothing of the kind", async () => {
    const m = await turn(AbortSignal.timeout(60_000));
    expect(m.metadata?.status).toBe("complete");
    expect(m.metadata?.stopReason).toBeUndefined();
    expect(logged()).toEqual([]);
  });
});
