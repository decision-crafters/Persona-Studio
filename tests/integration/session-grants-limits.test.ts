import { randomBytes, randomUUID } from "node:crypto";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { and, eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { grantSessions, toolCalls } from "@/lib/server/db/schema";
import { stopRound } from "@/lib/server/rooms/rounds";
import { chunksOfStream, roomCtx, type Chunk } from "./rooms-helpers";
import { setupLookupRoom } from "./rooms-preapproval-helpers";
import { automaticOf, cardsOf, setupGrantChat } from "./session-grants-helpers";

/**
 * 027 T032 (US4; FR-010, FR-011; research R6): the argument limit and the copied-passage
 * check bring the card back under a grant. Over 200 characters gets a card, never a cut
 * request. Eight words copied from a tool result or another member's reply get a card with
 * `earlyReason: 'copied_passage'`, whatever is left of the allowance, and a grant on that
 * card is refused. The owner's own words don't count.
 */
const flag = vi.hoisted(() => ({ on: true }));
vi.mock("@/lib/server/mcp/policy", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/server/mcp/policy")>();
  return {
    ...real,
    get SESSION_READ_GRANT_REVIEWED() {
      return flag.on;
    },
  };
});
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.RATE_LIMIT_CHAT_PER_10_MIN = "500";

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

type Plan = Record<
  string,
  { calls?: Record<string, unknown>[]; reply?: string }
>;

/**
 * For each persona in `plan`, calls `lookup_note` with `calls[i]` as the i-th call since the
 * owner's last message, then replies with `reply`.
 */
function scriptModel(plan: Plan) {
  return new MockLanguageModelV4({
    provider: "mock",
    modelId: "lookup-script",
    doStream: async (options) => {
      const prompt = options.prompt as { role: string; content: unknown }[];
      const system = prompt
        .filter((m) => m.role === "system")
        .map((m) => String(m.content))
        .join("\n");
      const name =
        Object.keys(plan).find((n) => system.includes(`You are ${n}`)) ?? "?";
      const step = plan[name] ?? {};
      const lastUser = prompt.findLastIndex((m) => m.role === "user");
      const done = prompt
        .slice(lastUser + 1)
        .filter((m) => m.role === "tool" && Array.isArray(m.content))
        .flatMap((m) => m.content as { type: string; toolName?: string }[])
        .filter(
          (c) =>
            c.type === "tool-result" && /__lookup_note$/.test(c.toolName ?? ""),
        ).length;
      const lookup = ((options.tools ?? []) as { name: string }[]).find((t) =>
        /__lookup_note$/.test(t.name),
      );
      const next = step.calls?.[done];
      if (lookup && next)
        return {
          stream: simulateReadableStream({
            chunks: [
              {
                type: "tool-call" as const,
                toolCallId: `call-${randomUUID()}`,
                toolName: lookup.name,
                input: JSON.stringify(next),
              },
              {
                type: "finish" as const,
                usage,
                finishReason: {
                  unified: "tool-calls" as const,
                  raw: "tool_calls",
                },
              },
            ],
          }),
        };
      return {
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start" as const, id: "t" },
            {
              type: "text-delta" as const,
              id: "t",
              delta: step.reply ?? "Done.",
            },
            { type: "text-end" as const, id: "t" },
            {
              type: "finish" as const,
              usage,
              finishReason: { unified: "stop" as const, raw: "stop" },
            },
          ],
        }),
      };
    },
  });
}

type Card = Chunk & {
  approvalId: string;
  approvalDescriptor?: Record<string, unknown>;
};
type Auto = Chunk & { approvalDescriptor?: Record<string, unknown> };

// Ten words; the fake server's "No note titled …" result repeats them.
const LONG_TITLE = { title: "the lamp in the hall is broken again today" };

describe("limits and copied passages under a grant, in a chat (US4)", () => {
  let ctx: Awaited<ReturnType<typeof setupGrantChat>>;
  beforeAll(async () => {
    ctx = await setupGrantChat(["Wren"]);
  });
  afterAll(() => ctx.fake.close());

  /** A chat with a grant made on its first card (a short lookup). */
  const granted = async (plan: Plan["Wren"], text?: string) => {
    const model = scriptModel({ Wren: plan });
    const first = await ctx.ask("Wren", model, undefined, text);
    const [card] = cardsOf(first.cs) as Card[];
    expect(card.approvalDescriptor).toMatchObject({
      grantOffer: { allowance: 25 },
    });
    const next = await ctx.answer(
      "Wren",
      first.conversationId,
      [{ approvalId: card.approvalId, approved: true, grant: true }],
      model,
    );
    return { model, conversationId: first.conversationId, cs: next.cs };
  };

  it("8 words copied from a tool result get an early card with allowance left; a grant on it is refused", async () => {
    const before = (await ctx.grants()).length;
    const { model, conversationId, cs } = await granted({
      calls: [LONG_TITLE, LONG_TITLE],
    });
    const [early] = cardsOf(cs) as Card[];
    expect(automaticOf(cs)).toEqual([]);
    expect(early.approvalDescriptor).toMatchObject({
      grantOffer: null,
      earlyReason: "copied_passage",
    });
    const grants = await ctx.grants();
    expect(grants).toHaveLength(before + 1);
    const grant = grants.at(-1)!;
    expect(grant).toMatchObject({ grantsMade: 1, allowance: 25, callsUsed: 1 });

    // Granting on the early card: a plain approval, no grant made or raised.
    const lookups = ctx.lookups();
    const after = await ctx.answer(
      "Wren",
      conversationId,
      [{ approvalId: early.approvalId, approved: true, grant: true }],
      model,
    );
    expect(after.res.ok).toBe(true);
    expect(ctx.lookups()).toBe(lookups + 1);
    const [same] = (await ctx.grants()).filter((g) => g.id === grant.id);
    expect(same).toMatchObject({ grantsMade: 1, allowance: 25, callsUsed: 1 });
    const rows = await ctx.calls(conversationId);
    expect(rows.filter((r) => r.decidedBy === "session")).toEqual([]);
  });

  it("an early card stays early after its session goes idle: a grant on it is refused", async () => {
    const { model, conversationId, cs } = await granted({
      calls: [LONG_TITLE, LONG_TITLE],
    });
    const [early] = cardsOf(cs) as Card[];
    expect(early.approvalDescriptor).toMatchObject({
      earlyReason: "copied_passage",
    });
    // The owner comes back later: the copied result was read 35 minutes ago, the session's
    // last activity was 31 minutes ago, so the session is idle and a new one would start its
    // window after the copied result.
    const ago = (m: number) => new Date(Date.now() - m * 60_000);
    await ctx.db
      .update(toolCalls)
      .set({ decidedAt: ago(36), startedAt: ago(35), finishedAt: ago(35) })
      .where(eq(toolCalls.conversationId, conversationId));
    await ctx.db
      .update(grantSessions)
      .set({ startedAt: ago(40), lastActivityAt: ago(31) })
      .where(eq(grantSessions.conversationId, conversationId));
    const before = await ctx.grants();
    const after = await ctx.answer(
      "Wren",
      conversationId,
      [{ approvalId: early.approvalId, approved: true, grant: true }],
      model,
    );
    expect(after.res.ok).toBe(true);
    expect(await ctx.grants()).toEqual(before);
    const open = await ctx.db
      .select()
      .from(grantSessions)
      .where(
        and(
          eq(grantSessions.conversationId, conversationId),
          isNull(grantSessions.endedAt),
        ),
      );
    expect(open).toEqual([]);
  });

  it("a tool result read before the first grant is in the window", async () => {
    const model = scriptModel({
      Wren: { calls: [LONG_TITLE, { title: "Short" }, LONG_TITLE] },
    });
    const first = await ctx.ask("Wren", model);
    const [plain] = cardsOf(first.cs) as Card[];
    // Approved without a grant: its result is read before any session starts.
    const second = await ctx.answer(
      "Wren",
      first.conversationId,
      [{ approvalId: plain.approvalId, approved: true }],
      model,
    );
    const [card] = cardsOf(second.cs) as Card[];
    expect(card.approvalDescriptor).toMatchObject({
      grantOffer: { allowance: 25 },
    });
    const third = await ctx.answer(
      "Wren",
      first.conversationId,
      [{ approvalId: card.approvalId, approved: true, grant: true }],
      model,
    );
    expect(automaticOf(third.cs)).toEqual([]);
    const [early] = cardsOf(third.cs) as Card[];
    expect(early.approvalDescriptor).toMatchObject({
      earlyReason: "copied_passage",
    });
  });

  it("the owner's own words don't count", async () => {
    const owner = "Look up the blue kettle that sat on the old stove all night";
    const { cs } = await granted(
      {
        calls: [
          { title: "Kettle" },
          { title: "the blue kettle that sat on the old stove" },
        ],
      },
      owner,
    );
    const auto = automaticOf(cs) as Auto[];
    expect(auto).toHaveLength(1);
    expect(auto[0].approvalDescriptor).toMatchObject({ decidedBy: "session" });
    expect(cardsOf(cs)).toEqual([]);
  });

  it("over 200 characters gets an early card, and the approved request is sent whole", async () => {
    const long = "x".repeat(201);
    const { model, conversationId, cs } = await granted({
      calls: [{ title: "Short" }, { title: long }],
    });
    const [early] = cardsOf(cs) as Card[];
    expect(automaticOf(cs)).toEqual([]);
    expect(early.approvalDescriptor).toMatchObject({
      grantOffer: null,
      earlyReason: "too_long",
    });
    await ctx.answer(
      "Wren",
      conversationId,
      [{ approvalId: early.approvalId, approved: true }],
      model,
    );
    const sent = ctx.fake.calls.filter((c) => c.name === "lookup_note").at(-1);
    expect((sent?.arguments as { title?: string }).title).toBe(long);
  });

  it("over 200 characters across all values together gets a card too", async () => {
    const { cs } = await granted({
      calls: [
        { title: "Short" },
        { title: "a".repeat(120), note: "b".repeat(120) },
      ],
    });
    const [early] = cardsOf(cs) as Card[];
    expect(automaticOf(cs)).toEqual([]);
    expect(early.approvalDescriptor).toMatchObject({ earlyReason: "too_long" });
  });

  it("with the gate off, nothing reads the session's text and cards are as before", async () => {
    flag.on = false;
    try {
      const model = scriptModel({ Wren: { calls: [LONG_TITLE] } });
      const first = await ctx.ask("Wren", model);
      const [card] = cardsOf(first.cs) as Card[];
      expect(card.approvalDescriptor?.grantOffer).toBeUndefined();
      expect(card.approvalDescriptor?.earlyReason).toBeUndefined();
    } finally {
      flag.on = true;
    }
  });
});

describe("copied passages in a room (US4)", () => {
  let ctx: Awaited<ReturnType<typeof setupLookupRoom>>;
  beforeAll(async () => {
    ctx = await setupLookupRoom(["Ada", "Bea"]);
  });
  afterAll(() => ctx.fake.close());

  it("8 words from another member's reply get an early card; the member's own reply doesn't count", async () => {
    const plan: Plan = {
      Ada: {
        calls: [{ title: "Key" }],
        reply: "I think the spare torch is kept in the kitchen drawer.",
      },
      Bea: {
        reply: "The archive key hangs behind the third blue door upstairs.",
      },
    };
    const room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, scriptModel(plan));
    const one = await room.start({
      text: "Where are things?",
      addressed: [ctx.personas.Ada, ctx.personas.Bea],
    });
    if (!one.ok) throw new Error(one.error.message);
    const first = await chunksOfStream(
      await room.turn(one.data.roundId, ctx.personas.Ada),
    );
    const [card] = cardsOf(first) as Card[];
    await chunksOfStream(
      await room.turn(one.data.roundId, ctx.personas.Ada, "reply", [
        { approvalId: card.approvalId, approved: true, grant: true },
      ]),
    );
    await chunksOfStream(await room.turn(one.data.roundId, ctx.personas.Bea));
    await stopRound(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      roundId: one.data.roundId,
    });

    const copying = scriptModel({
      Ada: {
        calls: [
          // From Ada's own reply: not a passage.
          { title: "the spare torch is kept in the kitchen drawer" },
          // From Bea's reply: a passage.
          { title: "archive key hangs behind the third blue door upstairs" },
        ],
      },
    });
    const room2 = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, copying);
    const two = await room2.start({
      text: "Check again",
      addressed: [ctx.personas.Ada],
    });
    if (!two.ok) throw new Error(two.error.message);
    const cs = await chunksOfStream(
      await room2.turn(two.data.roundId, ctx.personas.Ada),
    );
    const auto = automaticOf(cs) as Auto[];
    expect(auto).toHaveLength(1);
    expect(auto[0].approvalDescriptor).toMatchObject({ decidedBy: "session" });
    const [early] = cardsOf(cs) as Card[];
    expect(early.approvalDescriptor).toMatchObject({
      grantOffer: null,
      earlyReason: "copied_passage",
    });
    await stopRound(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      roundId: two.data.roundId,
    });
  });
});
