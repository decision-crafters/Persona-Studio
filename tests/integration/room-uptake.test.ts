import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { roomRounds, rooms } from "@/lib/server/db/schema";
import {
  addToolSource,
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import {
  getRoom,
  setFacilitator,
  setRoundStyle,
} from "@/lib/server/rooms/service";
import { deletePersonaRow } from "@/lib/server/repos/personas";
import { turnId } from "@/lib/server/rooms/uptake";
import { startRun } from "@/lib/server/rooms/runs/service";
import {
  beginRoomRun,
  beginRunRound,
  finishRunRound,
  loadRunState,
  memberTurn,
} from "@/lib/server/rooms/runs/steps";
import { nextStep } from "@/lib/server/rooms/runs/plan";
import { startFakeMcpServer } from "../fake-mcp/server";
import { ingestText } from "./helpers";
import { chunksOfStream, roomCtx, setupRoom } from "./rooms-helpers";
import {
  header,
  savedReply,
  setUptake,
  stepModel,
  type Step,
} from "./uptake-helpers";

/** 021 T015, T016 (quickstart V2, V3, V6; FR-004–FR-006, FR-009; UP2, UP5). */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.RATE_LIMIT_CHAT_PER_10_MIN = "1000";
process.env.AI_PROVIDER = "mock";
vi.mock("@/lib/server/mcp/policy", async (orig) => ({
  ...(await orig<typeof import("@/lib/server/mcp/policy")>()),
  ROOM_RUN_CONTROLS_REVIEWED: false,
}));

describe("uptake in a discuss round", () => {
  let ctx: Awaited<ReturnType<typeof setupRoom>>;
  let first: { id: string };
  const SAID = "I think the lamp was relit in spring & not before.";
  beforeEach(async () => {
    ctx = await setupRoom(["Keeper", "Gardener", "Host"]);
    await setUptake(ctx, true);
    const room = roomCtx(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
      stepModel([SAID, "I say autumn."]).model,
    );
    const r = await room.start({
      text: "When was the lamp relit?",
      addressed: [ctx.personas.Keeper, ctx.personas.Gardener],
    });
    if (!r.ok) throw new Error(r.error.message);
    for (const n of ["Keeper", "Gardener"])
      await chunksOfStream(await room.turn(r.data.roundId, ctx.personas[n]));
    first = await savedReply(ctx, r.data.roundId, "Keeper");
  });
  const roundRow = async (id: string) =>
    (await ctx.db.select().from(roomRounds).where(eq(roomRounds.id, id)))[0];

  /** A discuss round: Keeper says something plain, then Gardener answers with `steps`. */
  const discuss = async (steps: Step[], host: Step = "Fine.") => {
    const m = stepModel(["Still spring.", ...steps, host]);
    const room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, m.model);
    const r = await room.start({ kind: "discuss" });
    if (!r.ok) throw new Error(r.error.message);
    for (const n of ["Keeper", "Gardener", "Host"])
      await chunksOfStream(await room.turn(r.data.roundId, ctx.personas[n]));
    return {
      ...m,
      roundId: r.data.roundId,
      saved: await savedReply(ctx, r.data.roundId, "Gardener"),
    };
  };
  const H = (o = {}) => header(first.id, { quote: "relit in spring", ...o });

  it("records a valid uptake, with the text clean and nothing noted", async () => {
    const { saved, prompts, roundId } = await discuss([
      `${H()}\n\nAre you sure?`,
    ]);
    expect(saved.text).toBe("Are you sure?");
    expect(saved.meta.uptake).toEqual({
      turn: turnId(first.id),
      messageId: first.id,
      quote: "relit in spring",
      move: "challenge",
      restatement: "Keeper dates the lamp.",
      supported: true,
    });
    expect(saved.meta.uptakeRaw).toBeUndefined();
    expect(saved.meta.uptakeNotes).toBeUndefined();
    // The member was asked, and could see the id it named.
    expect(prompts[1]).toContain("responds_to:");
    expect(prompts[1]).toContain(turnId(first.id));
    // The next speaker sees the move, as an attribute.
    expect(prompts[2]).toContain(
      `responds_to=\\\\\\"${turnId(first.id)}`.replaceAll("\\\\\\", "\\"),
    );
    expect((await roundRow(roundId)).status).toBe("complete");
  });

  it("the quote may be as the member saw it, escaped", async () => {
    const { saved } = await discuss([
      `${H({ quote: "spring &amp; not before" })}\n\nWhy?`,
    ]);
    expect(saved.meta.uptake?.messageId).toBe(first.id);
  });

  it.each<[string, () => string]>([
    ["missing", () => "No header here."],
    [
      "incomplete",
      () => `responds_to: ${turnId(first.id)} "relit in spring"\n\nBody.`,
    ],
    [
      "unknown-turn",
      () => `${header("nope", { quote: "relit in spring" })}\n\nBody.`,
    ],
    ["quote-not-found", () => `${H({ quote: "never said this" })}\n\nBody.`],
    ["unknown-move", () => `${H({ move: "rebut" })}\n\nBody.`],
    [
      "restatement-repeats-quote",
      () => `${H({ restatement: "Relit in spring" })}\n\nBody.`,
    ],
    ["too-long", () => `${H({ restatement: "x".repeat(801) })}\n\nBody.`],
  ])(
    "%s: saved, noted, no uptake, and the round completes (SC-002)",
    async (note, text) => {
      const { saved, roundId } = await discuss([text()]);
      expect(saved.meta.status).toBe("complete");
      expect(saved.meta.uptake).toBeUndefined();
      expect(saved.meta.uptakeNotes).toEqual([note]);
      expect(saved.text).toBe(note === "missing" ? "No header here." : "Body.");
      expect(!!saved.meta.uptakeRaw).toBe(note !== "missing");
      const row = await roundRow(roundId);
      expect(row.status).toBe("complete");
      const [room] = await ctx.db
        .select()
        .from(rooms)
        .where(eq(rooms.id, ctx.roomId));
      expect(room.activeRoundId).toBeNull();
    },
  );

  it.each([
    ["clarify", "It was spring.", true],
    ["concede", "It was spring.", true],
    ["challenge", "Was it spring?", true],
    ["challenge", "It wasn't spring.", false],
    ["agree-and-extend", "It was spring?", false],
    ["answer", "It was spring?", false],
  ])("V6, no passages: %s %j supported=%s", async (move, body, want) => {
    const { saved } = await discuss([`${H({ move })}\n\n${body}`]);
    expect(saved.meta.uptake?.supported).toBe(want);
    expect(saved.meta.uptakeNotes).toEqual(
      want ? undefined : ["unsupported-move"],
    );
  });

  it("with covering passages any move is supported", async () => {
    await ingestText(
      ctx.db,
      ctx.ownerId,
      ctx.personas.Gardener,
      "Log",
      "The lamp was relit in spring 1923.",
    );
    const { saved } = await discuss([
      `${H({ move: "answer" })}\n\nThe lamp was relit in spring [1].`,
    ]);
    expect(saved.meta.uptake?.supported).toBe(true);
    expect(saved.meta.grounded).toBe(true);
  });

  it("with covering passages, also when it cites none of them", async () => {
    await ingestText(
      ctx.db,
      ctx.ownerId,
      ctx.personas.Gardener,
      "Log",
      "The lamp was relit in spring 1923.",
    );
    const { saved } = await discuss([
      `${H({ move: "answer" })}\n\nSpring, yes.`,
    ]);
    expect(saved.meta.grounded).toBe(false);
    expect(saved.meta.uptake?.supported).toBe(true);
  });

  it("an empty reply records no uptake, keeps what it wrote, and says so (the trial)", async () => {
    const { saved, roundId } = await discuss([H()]);
    expect(saved.text).toBe("");
    expect(saved.meta.uptake).toBeUndefined();
    expect(saved.meta.uptakeNotes).toEqual(["no-reply-text"]);
    expect(saved.meta.uptakeRaw).toBe(H());
    expect((await roundRow(roundId)).status).toBe("complete");
  });

  describe("only a member with nothing covering it is told to ask or concede", () => {
    const TOLD = "recorded as unsupported";
    it("told when no passage covers it", async () => {
      const { prompts } = await discuss([`${H({ move: "clarify" })}\n\nWhy?`]);
      expect(prompts[1]).toContain(TOLD);
      // Last, after the lines it is asked for.
      expect(prompts[1].lastIndexOf(TOLD)).toBeGreaterThan(
        prompts[1].lastIndexOf("responds_to:"),
      );
    });
    it("not told when one does", async () => {
      await ingestText(
        ctx.db,
        ctx.ownerId,
        ctx.personas.Gardener,
        "Log",
        "The lamp was relit in spring 1923.",
      );
      const { prompts } = await discuss([
        `${H({ move: "answer" })}\n\nIn spring [1].`,
      ]);
      expect(prompts[1]).toContain("responds_to: <the id");
      expect(prompts[1]).not.toContain(TOLD);
    });
    it("not told when nothing is due, or with uptake off", async () => {
      const plain = stepModel(["K.", "G."]);
      const room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, plain.model);
      const r = await room.start({
        text: "Again?",
        addressed: [ctx.personas.Keeper, ctx.personas.Gardener],
      });
      if (!r.ok) throw new Error(r.error.message);
      for (const n of ["Keeper", "Gardener"])
        await chunksOfStream(await room.turn(r.data.roundId, ctx.personas[n]));
      await setUptake(ctx, false);
      const { prompts } = await discuss(["x"]);
      for (const p of [...plain.prompts, ...prompts])
        expect(p).not.toContain(TOLD);
    });
  });

  it("own-turn: a member can't take up its own reply", async () => {
    const own = await discuss(["Plain."]);
    const { saved } = await discuss([
      `${header(own.saved.id, { quote: "Plain." })}\n\nBody.`,
    ]);
    expect(saved.meta.uptakeNotes).toEqual(["own-turn"]);
  });

  it("a deleted author's reply can't be taken up from then on, and an old uptake stays", async () => {
    const { saved } = await discuss([`${H()}\n\nSure?`]);
    await deletePersonaRow(ctx.db, ctx.ownerId, ctx.personas.Keeper);
    const r = await getRoom(ctx.db, ctx.ownerId, { roomId: ctx.roomId });
    if (!r.ok) throw new Error(r.error.message);
    expect(
      r.data.messages.find((m) => m.id === saved.id)?.metadata?.uptake
        ?.messageId,
    ).toBe(first.id);
  });

  it("an in-turn owner round: due from the second speaker; an independent one asks nothing (V9)", async () => {
    for (const [style, want] of [
      ["independent", [false, false]],
      ["in_turn", [false, true]],
    ] as const) {
      await setRoundStyle(ctx.db, ctx.ownerId, { roomId: ctx.roomId, style });
      const m = stepModel(["One.", "Two."]);
      const room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, m.model);
      const r = await room.start({
        text: "Again?",
        addressed: [ctx.personas.Keeper, ctx.personas.Gardener],
      });
      if (!r.ok) throw new Error(r.error.message);
      for (const n of ["Keeper", "Gardener"])
        await chunksOfStream(await room.turn(r.data.roundId, ctx.personas[n]));
      expect(m.prompts.map((p) => p.includes("responds_to:"))).toEqual(want);
      const g = await savedReply(ctx, r.data.roundId, "Gardener");
      expect(g.meta.uptakeNotes).toEqual(
        style === "in_turn" ? ["missing"] : undefined,
      );
    }
  });

  it("the facilitator's opening is never asked; its closing is", async () => {
    await setFacilitator(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      personaId: ctx.personas.Host,
    });
    const m = stepModel(["Opening.", "K.", "G.", "Closing."]);
    const room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, m.model);
    const r = await room.start({ kind: "discuss" });
    if (!r.ok) throw new Error(r.error.message);
    for (const s of r.data.speakers)
      await chunksOfStream(
        await room.turn(r.data.roundId, s.personaId, s.turn),
      );
    expect(m.prompts.map((p) => p.includes("responds_to:"))).toEqual([
      false,
      true,
      true,
      true,
    ]);
  });

  it("an earlier sequence's reply can't be taken up", async () => {
    await discuss(["x"]);
    const m = stepModel(["K.", "G.", "K2.", `${H()}\n\nBody.`, "H."]);
    const room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, m.model);
    const r = await room.start({
      text: "New topic",
      addressed: [ctx.personas.Keeper, ctx.personas.Gardener],
    });
    if (!r.ok) throw new Error(r.error.message);
    for (const n of ["Keeper", "Gardener"])
      await chunksOfStream(await room.turn(r.data.roundId, ctx.personas[n]));
    const d = await room.start({ kind: "discuss" });
    if (!d.ok) throw new Error(d.error.message);
    for (const n of ["Keeper", "Gardener"])
      await chunksOfStream(await room.turn(d.data.roundId, ctx.personas[n]));
    expect(
      (await savedReply(ctx, d.data.roundId, "Gardener")).meta.uptakeNotes,
    ).toEqual(["not-in-sequence"]);
  });

  it("suggests Discuss after an owner's independent round, and not after Discuss (FR-018)", async () => {
    const suggested = async () => {
      const r = await getRoom(ctx.db, ctx.ownerId, { roomId: ctx.roomId });
      if (!r.ok) throw new Error(r.error.message);
      return r.data.discussSuggested;
    };
    expect(await suggested()).toBe(true);
    await setUptake(ctx, false);
    expect(await suggested()).toBe(false);
    await setUptake(ctx, true);
    await discuss(["x"]);
    expect(await suggested()).toBe(false);
  });

  describe("across an approval", () => {
    let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
    beforeAll(async () => {
      fake = await startFakeMcpServer({ requireAuth: "Bearer room-test" });
    });
    afterAll(() => fake.close());
    const withTool = async () => {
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
      await setToolPermission(ctx.db, ctx.ownerId, {
        toolId: source.tools.find((t) => t.name === "lookup_note")!.id,
        permission: "approval",
      });
    };
    it("a resumed reply isn't told again, in its own message", async () => {
      await withTool();
      const m = stepModel([
        "Still spring.",
        { text: "Let me check.", call: "lookup" },
        "Was it?",
      ]);
      const room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, m.model);
      const r = await room.start({ kind: "discuss" });
      if (!r.ok) throw new Error(r.error.message);
      await chunksOfStream(
        await room.turn(r.data.roundId, ctx.personas.Keeper),
      );
      const card = (
        await chunksOfStream(
          await room.turn(r.data.roundId, ctx.personas.Gardener),
        )
      ).find((c) => c.type === "tool-approval-request") as unknown as {
        approvalId: string;
      };
      await chunksOfStream(
        await room.turn(r.data.roundId, ctx.personas.Gardener, "reply", [
          { approvalId: card.approvalId, approved: true },
        ]),
      );
      expect(m.prompts[1]).toContain("recorded as unsupported");
      expect(m.prompts).toHaveLength(3);
      expect(m.prompts[2]).toContain("Let me check.");
      expect(m.prompts[2]).not.toContain("recorded as unsupported");
    });
    it("a tool result from an earlier pass supports an answer (two approvals)", async () => {
      await withTool();
      const room = roomCtx(
        ctx.db,
        ctx.ownerId,
        ctx.roomId,
        stepModel([
          "Still spring.",
          { call: "lookup" },
          { call: "lookup" },
          `${H({ move: "answer" })}\n\nSpring, it says.`,
        ]).model,
      );
      const r = await room.start({ kind: "discuss" });
      if (!r.ok) throw new Error(r.error.message);
      await chunksOfStream(
        await room.turn(r.data.roundId, ctx.personas.Keeper),
      );
      let cs = await chunksOfStream(
        await room.turn(r.data.roundId, ctx.personas.Gardener),
      );
      for (const approved of [true, false]) {
        const card = cs.find(
          (c) => c.type === "tool-approval-request",
        ) as unknown as { approvalId: string };
        cs = await chunksOfStream(
          await room.turn(r.data.roundId, ctx.personas.Gardener, "reply", [
            { approvalId: card.approvalId, approved },
          ]),
        );
      }
      const saved = await savedReply(ctx, r.data.roundId, "Gardener");
      expect(saved.meta.grounded).toBe(false);
      expect(saved.meta.uptake?.supported).toBe(true);
    });
    it.each<[string, (h: string) => Step[], string[] | undefined, boolean]>([
      [
        "header before",
        (h) => [{ text: h, call: "lookup" }, "Was it?"],
        undefined,
        true,
      ],
      [
        "header after",
        (h) => [{ call: "lookup" }, `${h}\n\nWas it?`],
        undefined,
        true,
      ],
      ["none", () => [{ call: "lookup" }, "Was it?"], ["missing"], false],
      [
        "invalid before",
        (h) => [
          { text: h.replace("relit in", "nope"), call: "lookup" },
          "Was it?",
        ],
        ["quote-not-found"],
        false,
      ],
    ])("%s", async (_n, steps, notes, recorded) => {
      await withTool();
      const room = roomCtx(
        ctx.db,
        ctx.ownerId,
        ctx.roomId,
        stepModel(["Still spring.", ...steps(H())]).model,
      );
      const r = await room.start({ kind: "discuss" });
      if (!r.ok) throw new Error(r.error.message);
      await chunksOfStream(
        await room.turn(r.data.roundId, ctx.personas.Keeper),
      );
      const card = (
        await chunksOfStream(
          await room.turn(r.data.roundId, ctx.personas.Gardener),
        )
      ).find((c) => c.type === "tool-approval-request") as unknown as {
        approvalId: string;
      };
      const waiting = await savedReply(ctx, r.data.roundId, "Gardener");
      expect(waiting.meta.uptakeNotes).toBeUndefined();
      expect(waiting.meta.uptake).toBeUndefined();
      await chunksOfStream(
        await room.turn(r.data.roundId, ctx.personas.Gardener, "reply", [
          { approvalId: card.approvalId, approved: true },
        ]),
      );
      const saved = await savedReply(ctx, r.data.roundId, "Gardener");
      expect(!!saved.meta.uptake).toBe(recorded);
      expect(saved.meta.uptakeNotes).toEqual(notes);
      expect(saved.meta.uptakeRaw === undefined).toBe(
        recorded || notes?.[0] === "missing",
      );
    });
  });
});

describe("a run's rounds (UP5)", () => {
  it("later rounds ask; a run ends as it would have, whatever the headers say", async () => {
    const ends: unknown[] = [];
    for (const on of [false, true]) {
      const ctx = await setupRoom(["Keeper", "Gardener"]);
      await setUptake(ctx, on);
      const run = await startRun(
        ctx.db,
        ctx.ownerId,
        {
          roomId: ctx.roomId,
          goal: "Agree on a lamp schedule",
          limits: { rounds: 2 },
        },
        { start: async (id) => ({ runId: `w-${id}` }), cancel: async () => {} },
      );
      if (!run.ok) throw new Error(run.error.message);
      const runId = run.data.runId;
      await beginRoomRun(runId);
      const notes: unknown[] = [];
      for (const position of [1, 2]) {
        const round = await beginRunRound(runId, position);
        for (let k = 0; k < round.slots.length; k++)
          await memberTurn(runId, round.roundId, k);
        await finishRunRound(runId, round.roundId, position);
        for (const n of ["Keeper", "Gardener"])
          notes.push(
            (await savedReply(ctx, round.roundId, n)).meta.uptakeNotes,
          );
      }
      expect(notes).toEqual(
        on
          ? [undefined, undefined, ["missing"], ["missing"]]
          : [undefined, undefined, undefined, undefined],
      );
      ends.push(nextStep((await loadRunState(runId)).state));
    }
    expect(ends[1]).toEqual(ends[0]);
    expect(ends[0]).toEqual({ continue: false, reason: "round_limit" });
  });
});
