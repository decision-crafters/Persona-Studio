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
import { toolSources } from "@/lib/server/db/schema";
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
