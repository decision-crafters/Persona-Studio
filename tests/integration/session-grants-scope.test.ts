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
import { createObedientMockModel } from "@/lib/server/ai/mock-model";
import { loadChatTools } from "@/lib/server/chat/tools";
import { sessionReadGrants, toolSources } from "@/lib/server/db/schema";
import {
  cardsOf,
  lookupModel,
  setupGrantChat,
  turnLookupModel,
} from "./session-grants-helpers";

/**
 * 027 T015 (SC-003; FR-002, FR-003): a grant covers one persona's tool, on one server, in one
 * chat's session. Anything else gets what applies today: another conversation (and so another
 * persona), a changed server, a write or unknown tool, and a turn that didn't ask for session grants (a
 * schedule's run). Research runs never load chat tools, so no grant can reach them.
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

describe("what a grant covers (SC-003)", () => {
  let ctx: Awaited<ReturnType<typeof setupGrantChat>>;
  let granted: string;
  beforeAll(async () => {
    ctx = await setupGrantChat(["Wren", "Ash"]);
  });
  afterAll(() => ctx.fake.close());
  beforeEach(async () => {
    flag.on = true;
    // A fresh grant for Wren's lookup tool in a new chat.
    const model = lookupModel({ Wren: 1 });
    const first = await ctx.ask("Wren", model);
    const [card] = cardsOf(first.cs);
    await ctx.answer(
      "Wren",
      first.conversationId,
      [{ approvalId: card.approvalId, approved: true, grant: true }],
      model,
    );
    granted = first.conversationId;
  });

  it("covers the granted chat", async () => {
    const before = ctx.lookups();
    const r = await ctx.ask("Wren", turnLookupModel(1), granted);
    expect(cardsOf(r.cs)).toEqual([]);
    expect(ctx.lookups() - before).toBe(1);
  });

  it("another chat with the same persona gets a card: a new session", async () => {
    const r = await ctx.ask("Wren", lookupModel({ Wren: 1 }));
    expect(cardsOf(r.cs)).toHaveLength(1);
  });

  it("another persona gets a card", async () => {
    const r = await ctx.ask("Ash", lookupModel({ Ash: 1 }));
    expect(cardsOf(r.cs)).toHaveLength(1);
  });

  it("the server's address changed since the grant: a card (FR-006)", async () => {
    const [src] = await ctx.db
      .select({ url: toolSources.url })
      .from(toolSources)
      .where(eq(toolSources.id, ctx.sources.Wren));
    await ctx.db
      .update(toolSources)
      .set({ url: `${src.url}?moved=1` })
      .where(eq(toolSources.id, ctx.sources.Wren));
    try {
      const r = await ctx.ask("Wren", turnLookupModel(1), granted);
      expect(cardsOf(r.cs)).toHaveLength(1);
    } finally {
      await ctx.db
        .update(toolSources)
        .set({ url: src.url })
        .where(eq(toolSources.id, ctx.sources.Wren));
    }
  });

  it("the server's address changed during the turn, after its client opened: a card, even when the grant was re-recorded on the new address (#141)", async () => {
    const [src] = await ctx.db
      .select({ url: toolSources.url })
      .from(toolSources)
      .where(eq(toolSources.id, ctx.sources.Wren));
    const moved = `${src.url}?moved=1`;
    const model = turnLookupModel(1);
    const stream = model.doStream.bind(model);
    let changed = false;
    // The turn's MCP client is open by the time the model is first called: change the
    // address then, and record the grant on the new one, as a card decided after the change
    // would. Both now say `moved`; the turn's client still talks to the old address.
    model.doStream = async (options) => {
      if (!changed) {
        changed = true;
        await ctx.db
          .update(toolSources)
          .set({ url: moved })
          .where(eq(toolSources.id, ctx.sources.Wren));
        await ctx.db
          .update(sessionReadGrants)
          .set({ serverUrl: moved })
          .where(eq(sessionReadGrants.personaId, ctx.personas.Wren));
      }
      return stream(options);
    };
    const before = ctx.lookups();
    try {
      const r = await ctx.ask("Wren", model, granted);
      expect(changed).toBe(true);
      expect(cardsOf(r.cs)).toHaveLength(1);
      expect(ctx.lookups() - before).toBe(0);
    } finally {
      await ctx.db
        .update(toolSources)
        .set({ url: src.url })
        .where(eq(toolSources.id, ctx.sources.Wren));
    }
  });

  it("the turn's client opened on another address and the source moved back mid-turn: a card (CodeRabbit's A, B, A on #141)", async () => {
    const [src] = await ctx.db
      .select({ url: toolSources.url })
      .from(toolSources)
      .where(eq(toolSources.id, ctx.sources.Wren));
    // B: the same fake server under another address, so the turn's client opens fine.
    await ctx.db
      .update(toolSources)
      .set({ url: `${src.url}?b=1` })
      .where(eq(toolSources.id, ctx.sources.Wren));
    const model = turnLookupModel(1);
    const stream = model.doStream.bind(model);
    let back = false;
    // The client is open on B by the time the model is called: move the source back to A,
    // where the grant and the tool's address agree again.
    model.doStream = async (options) => {
      if (!back) {
        back = true;
        await ctx.db
          .update(toolSources)
          .set({ url: src.url })
          .where(eq(toolSources.id, ctx.sources.Wren));
      }
      return stream(options);
    };
    const before = ctx.lookups();
    try {
      const r = await ctx.ask("Wren", model, granted);
      expect(back).toBe(true);
      expect(cardsOf(r.cs)).toHaveLength(1);
      expect(ctx.lookups() - before).toBe(0);
    } finally {
      await ctx.db
        .update(toolSources)
        .set({ url: src.url })
        .where(eq(toolSources.id, ctx.sources.Wren));
    }
  });

  it("a tool that isn't read-only (the fake's unannotated create_note is unknown) offers no grant, and a grant on it is refused", async () => {
    const model = createObedientMockModel();
    const r = await ctx.ask(
      "Wren",
      model,
      granted,
      "Call the create_note tool",
    );
    const [card] = cardsOf(r.cs);
    expect(card).toBeDefined();
    expect(
      (card as { approvalDescriptor?: Record<string, unknown> })
        .approvalDescriptor,
    ).toMatchObject({ kind: "unknown", grantOffer: null });
    const before = (await ctx.grants()).length;
    await ctx.answer(
      "Wren",
      granted,
      [{ approvalId: card.approvalId, approved: true, grant: true }],
      model,
    );
    const after = await ctx.grants();
    expect(after).toHaveLength(before);
    expect(after.some((g) => g.toolId === ctx.create.Wren)).toBe(false);
  });

  it("a turn that didn't ask for session grants (a schedule's run) gets a card", async () => {
    const base = {
      personaId: ctx.personas.Wren,
      personaName: "Wren",
      conversationId: granted,
      messageId: "m-schedule",
    };
    const without = await loadChatTools(ctx.db, ctx.ownerId, base);
    const name = [...without.entries.keys()].find((k) =>
      k.endsWith("__lookup_note"),
    )!;
    try {
      expect(
        await without.toolApproval({
          toolCall: {
            toolName: name,
            toolCallId: "c-schedule",
            input: { title: "Note" },
          },
        }),
      ).toEqual({ type: "user-approval" });
    } finally {
      await without.close();
    }
  });
});
