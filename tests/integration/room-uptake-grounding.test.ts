import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { citations } from "@/lib/server/db/schema";
import {
  addToolSource,
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import { runRoomTurn } from "@/lib/server/rooms/turn";
import { stopRound } from "@/lib/server/rooms/rounds";
import { upsertMessage } from "@/lib/server/repos/conversations";
import { getRoomConversation } from "@/lib/server/repos/rooms";
import { turnId } from "@/lib/server/rooms/uptake";
import { startFakeMcpServer } from "../fake-mcp/server";
import type { PersonaMessageMetadata } from "@/lib/chat/types";
import { ingestText } from "./helpers";
import { chunksOfStream, roomCtx, setupRoom } from "./rooms-helpers";
import {
  header,
  savedReply,
  setUptake,
  stepModel,
  type Step,
} from "./uptake-helpers";

/**
 * 021 T009, T010 (quickstart V4, V14, V15, V17, V18; FR-003, FR-005–FR-008; UP1): a header
 * never becomes a citation and is never saved as text; a reply's own words and citations
 * are never lost.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.RATE_LIMIT_CHAT_PER_10_MIN = "1000";

const H = header();

describe("uptake and grounding", () => {
  let ctx: Awaited<ReturnType<typeof setupRoom>>;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  let toolId: string;

  beforeAll(async () => {
    ctx = await setupRoom(["Keeper", "Gardener"]);
    for (const n of ["Keeper", "Gardener"])
      await ingestText(
        ctx.db,
        ctx.ownerId,
        ctx.personas[n],
        `${n}'s log`,
        "The lamp was relit on 3 May 1923 after the storm.",
      );
    fake = await startFakeMcpServer({ requireAuth: "Bearer room-test" });
    const added = await addToolSource(ctx.db, ctx.ownerId, {
      personaId: ctx.personas.Gardener,
      name: "Fake notes",
      url: fake.url,
      transport: "http",
      authHeaderName: "Authorization",
      authHeaderValue: "Bearer room-test",
    });
    if (!added.ok) throw new Error(added.error.message);
    await testToolSource(ctx.db, ctx.ownerId, { id: added.data.id });
    const [source] = await listToolSourcesWithTools(
      ctx.db,
      ctx.ownerId,
      ctx.personas.Gardener,
    );
    toolId = source.tools.find((t) => t.name === "lookup_note")!.id;
  });
  afterAll(() => fake.close());
  beforeEach(() => setUptake(ctx, true));

  const permit = async (permission: "approval" | "off") => {
    const r = await setToolPermission(ctx.db, ctx.ownerId, {
      toolId,
      permission,
    });
    if (!r.ok) throw new Error(r.error.message);
  };
  const open: string[] = [];
  const begin = async (steps: Step[], text = "When was the lamp relit?") => {
    for (const roundId of open.splice(0))
      await stopRound(ctx.db, ctx.ownerId, { roomId: ctx.roomId, roundId });
    const m = stepModel(steps);
    const room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, m.model);
    const r = await room.start({ text });
    if (!r.ok) throw new Error(r.error.message);
    open.push(r.data.roundId);
    return { ...m, room, roundId: r.data.roundId };
  };
  const reply = async (steps: Step[], text?: string) => {
    const b = await begin(steps, text);
    const cs = await chunksOfStream(
      await b.room.turn(b.roundId, ctx.personas.Gardener),
    );
    const saved = await savedReply(ctx, b.roundId, "Gardener");
    const stored = await ctx.db
      .select()
      .from(citations)
      .where(eq(citations.messageId, saved.id));
    return { ...b, cs, saved, stored: stored.map((c) => c.n).sort() };
  };

  it.each<[string, Step[], string[], string[]]>([
    [
      "well formed",
      [`${H}\n\nIt was relit in 1923 [1].`],
      ["1"],
      ["It was relit in 1923 [1]."],
    ],
    [
      "a mark in the quote only",
      [`${header(undefined, { quote: "relit [1]" })}\n\nI can't say.`],
      [],
      ["I can't say."],
    ],
    [
      "a mark in the restatement only",
      [
        `${header(undefined, { restatement: "Keeper says 1923 [1]." })}\nI can't say.`,
      ],
      [],
      ["I can't say."],
    ],
    [
      "a mark in a correction only",
      [`correction: ${turnId("x")} "I meant [1]"\n\nI can't say.`],
      [],
      ["I can't say."],
    ],
    [
      "full-width marks in the quote",
      [`${header(undefined, { quote: "relit 【1†L1】" })}\n\nI can't say.`],
      [],
      ["I can't say."],
    ],
    [
      "a stray exact line",
      [`I can't say.\nresponds_to: ${turnId("x")} "relit [1]"\nStill can't.`],
      [],
      [`I can't say.\nresponds_to: ${turnId("x")} "relit [1]"\nStill can't.`],
    ],
    // V17: ordinary prose.
    [
      "Correction prose",
      ["Correction: it was 1923 [1]."],
      ["1"],
      ["Correction: it was 1923 [1]."],
    ],
    [
      "Restatement prose",
      ["Restatement: 1923 [1]."],
      ["1"],
      ["Restatement: 1923 [1]."],
    ],
    ["Move prose", ["Move: on to 1923 [1]."], ["1"], ["Move: on to 1923 [1]."]],
    ["no header", ["It was 1923 [1]."], ["1"], ["It was 1923 [1]."]],
    ["two-line restatement", [`${H}\nand more [1].`], ["1"], ["and more [1]."]],
  ])("%s", async (_n, steps, cited, texts) => {
    const r = await reply(steps);
    expect(r.saved.texts).toEqual(texts);
    expect(r.saved.cited).toEqual(cited);
    expect(r.stored).toEqual(cited);
    expect(r.saved.meta.grounded).toBe(cited.length > 0);
    expect(r.saved.meta.invalidMarkers).toEqual([]);
  });

  it("keeps what was removed in metadata, once", async () => {
    const { saved } = await reply([`${H}\n\nIt was 1923 [1].`]);
    expect(saved.meta.uptakeRaw).toBe(H);
  });

  it.each<[string, Step[], string[]]>([
    [
      "header, tool, answer (V14)",
      [{ text: H, call: "memory" }, "It was 1923 [1]."],
      ["", "It was 1923 [1]."],
    ],
    [
      "tool, header, answer",
      [{ call: "memory" }, `${H}\n\nIt was 1923 [1].`],
      ["It was 1923 [1]."],
    ],
    [
      "preface, tool, header",
      [{ text: "Let me check.", call: "memory" }, `${H}\n\nIt was 1923 [1].`],
      ["Let me check.", "It was 1923 [1]."],
    ],
    [
      "header, tool, header again",
      [{ text: H, call: "memory" }, `${H}\n\nIt was 1923 [1].`],
      ["", "It was 1923 [1]."],
    ],
  ])("automatic tool: %s", async (_n, steps, texts) => {
    const r = await reply(steps);
    expect(r.saved.texts).toEqual(texts);
    expect(r.stored).toEqual(["1"]);
    expect(r.saved.meta.uptakeRaw).toBe(H);
    expect(!!r.saved.meta.uptakeNotes?.includes("repeated-header")).toBe(
      _n.endsWith("again"),
    );
  });

  it.each<[string, Step[], string[]]>([
    [
      "header before",
      [{ text: H, call: "lookup" }, "It was 1923 [1]."],
      ["", "It was 1923 [1]."],
    ],
    [
      "header after (H1)",
      [{ call: "lookup" }, `${H}\n\nIt was 1923 [1].`],
      ["It was 1923 [1]."],
    ],
    [
      "header on both sides",
      [{ text: H, call: "lookup" }, `${H}\n\nIt was 1923 [1].`],
      ["", "It was 1923 [1]."],
    ],
    [
      "cited before the approval",
      [{ text: `${H}\n\nIt was 1923 [1].`, call: "lookup" }, "Done."],
      ["It was 1923 [1].", "Done."],
    ],
  ])("approval: %s (V18, V15)", async (name, steps, texts) => {
    await permit("approval");
    const b = await begin(steps);
    const card = (
      await chunksOfStream(await b.room.turn(b.roundId, ctx.personas.Gardener))
    ).find((c) => c.type === "tool-approval-request") as unknown as {
      approvalId: string;
    };
    const waiting = await savedReply(ctx, b.roundId, "Gardener");
    expect(waiting.text).not.toContain("responds_to");
    expect(waiting.meta.uptakeNotes ?? []).toEqual([]);
    // V15: the round keeps its setting.
    await setUptake(ctx, false);
    await chunksOfStream(
      await b.room.turn(b.roundId, ctx.personas.Gardener, "reply", [
        { approvalId: card.approvalId, approved: true },
      ]),
    );
    const saved = await savedReply(ctx, b.roundId, "Gardener");
    expect(saved.texts).toEqual(texts);
    expect(saved.meta.uptakeRaw).toBe(H);
    expect(saved.meta.grounded).toBe(true);
    expect(saved.cited).toEqual(["1"]);
    expect(!!saved.meta.uptakeNotes?.includes("repeated-header")).toBe(
      name === "header on both sides",
    );
  });

  it("a header before an approval and nothing after it is noted once finished", async () => {
    await permit("approval");
    const b = await begin([{ text: H, call: "lookup" }, ""]);
    const card = (
      await chunksOfStream(await b.room.turn(b.roundId, ctx.personas.Gardener))
    ).find((c) => c.type === "tool-approval-request") as unknown as {
      approvalId: string;
    };
    await chunksOfStream(
      await b.room.turn(b.roundId, ctx.personas.Gardener, "reply", [
        { approvalId: card.approvalId, approved: true },
      ]),
    );
    const saved = await savedReply(ctx, b.roundId, "Gardener");
    expect(saved.meta.uptakeNotes).toEqual([
      "unknown-turn", // the header names no real reply
      "no-reply-text",
    ]);
  });

  it("a stray line is noted", async () => {
    const { saved } = await reply([
      `It was 1923 [1].\ncorrection: ${turnId("x")} "no"`,
    ]);
    expect(saved.meta.uptakeNotes).toEqual(["stray-header"]);
  });

  it("a header with nothing after it completes its slot, with a note", async () => {
    const { saved } = await reply([H]);
    expect(saved.texts).toEqual([""]);
    expect(saved.meta.status).toBe("complete");
    expect(saved.meta.uptakeNotes).toEqual([
      "unknown-turn", // the header names no real reply
      "no-reply-text",
    ]);
  });

  it.each([
    ["whole", `${H}\n\nIt was`, ["It was"]],
    ["cut off", `responds_to: ${turnId("x")} "the la`, [""]],
    ["cut off early", "responds_to: t-4f", [""]],
    ["prose", "Correction: it w", ["Correction: it w"]],
  ])(
    "failed, header %s: saves no header and records nothing",
    async (_n, text, texts) => {
      const { saved } = await reply([{ text, fail: true }]);
      expect(saved.meta.status).toBe("failed");
      expect(saved.texts).toEqual(texts);
      expect(saved.meta.uptakeRaw).toBeUndefined();
      expect(saved.meta.uptakeNotes).toBeUndefined();
    },
  );

  it("stopped part way: the same", async () => {
    const b = await begin([]);
    const stop = new AbortController();
    const { MockLanguageModelV4 } = await import("ai/test");
    const model = new MockLanguageModelV4({
      provider: "mock",
      modelId: "hang",
      doStream: async (o) => ({
        stream: new ReadableStream({
          start(c) {
            c.enqueue({ type: "text-start", id: "t" });
            c.enqueue({
              type: "text-delta",
              id: "t",
              delta: `${H}\ncorrection: t-4`,
            });
            o.abortSignal?.addEventListener("abort", () =>
              c.error(new DOMException("stopped", "AbortError")),
            );
            setTimeout(() => stop.abort(), 100);
          },
        }),
      }),
    });
    await chunksOfStream(
      await runRoomTurn(
        { db: ctx.db, ownerId: ctx.ownerId, model, embed: async () => null },
        {
          roomId: ctx.roomId,
          roundId: b.roundId,
          personaId: ctx.personas.Gardener,
          turn: "reply",
        },
        { signal: stop.signal },
      ),
    );
    const saved = await savedReply(ctx, b.roundId, "Gardener");
    expect(saved.meta.status).toBe("stopped");
    expect(saved.text.trim()).toBe("");
    expect(saved.meta.uptakeRaw).toBeUndefined();
  });

  describe("the #18 notice judges the prose (FR-007)", () => {
    const q = "Who painted the harbour wall zzqx?";
    it("a refusal under a header is still a refusal", async () => {
      const solo = await setupRoom(["Solo", "Other"]);
      await setUptake(solo, true);
      const run = async (text: string) => {
        const room = roomCtx(
          solo.db,
          solo.ownerId,
          solo.roomId,
          stepModel([text, text]).model,
        );
        const r = await room.start({ text: q });
        if (!r.ok) throw new Error(r.error.message);
        for (const n of ["Solo", "Other"])
          await chunksOfStream(
            await room.turn(r.data.roundId, solo.personas[n]),
          );
        return (
          (await savedReply(solo, r.data.roundId, "Solo"))
            .meta as PersonaMessageMetadata
        ).refusal;
      };
      const no = "My knowledge doesn't cover that.";
      expect(await run(`${H}\n\n${no}`)).toBe(true);
      // The header's words don't make an answer look like a refusal.
      expect(
        await run(
          `${header(undefined, { restatement: no })}\n\nA local artist painted it.`,
        ),
      ).toBe(false);
    });
  });

  it("peers' marks are never shown with uptake on, and unchanged with it off (D7, UP6)", async () => {
    const conversation = await getRoomConversation(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
    );
    const peer =
      "Relit in 1923 [1], noted [T1], see 【1†L1-L3】, [1, 2] and [[1]1].";
    const see = async (midRound?: boolean) => {
      const b = await begin(["It was 1923 [1].", "x"]);
      await upsertMessage(ctx.db, ctx.ownerId, conversation!.id, {
        id: crypto.randomUUID(),
        role: "assistant",
        parts: [{ type: "text", text: peer }],
        metadata: {
          grounded: false,
          invalidMarkers: [],
          model: "mock",
          status: "complete",
          createdAt: new Date().toISOString(),
          roomRoundId: "earlier",
          roomTurn: "reply",
        },
        authorPersonaId: ctx.personas.Keeper,
      });
      if (midRound !== undefined) await setUptake(ctx, midRound);
      await chunksOfStream(await b.room.turn(b.roundId, ctx.personas.Gardener));
      return b.prompts[0]
        .match(/<room_reply (?:id|from)=.*?<\/room_reply>/g)!
        .at(-1)!;
    };
    const on = await see();
    expect(on).toContain("Relit in 1923");
    expect(on).not.toMatch(/[[【]\s*T?\d/);
    // V15: turning it off mid-round changes nothing for this round's view.
    expect(await see(false)).not.toMatch(/[[【]\s*T?\d/);
    await setUptake(ctx, false);
    expect(await see()).toContain("Relit in 1923 [1], noted [T1]");
  });

  it("with uptake off a header is ordinary text, as today (UP6)", async () => {
    await setUptake(ctx, false);
    const r = await reply([`${H}\n\nIt was 1923 [1].`]);
    expect(r.saved.texts).toEqual([`${H}\n\nIt was 1923 [1].`]);
    expect(r.saved.meta.uptakeRaw).toBeUndefined();
    expect(r.stored).toEqual(["1"]);
  });
});
