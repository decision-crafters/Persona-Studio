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
import { tools } from "@/lib/server/db/schema";
import { listMessages } from "@/lib/server/repos/conversations";
import { cardsOf, lookupModel, setupGrantChat } from "./session-grants-helpers";

/**
 * 027 T016 (FR-001, FR-019; contract "Granting"): a grant is made only by the owner's
 * approval, re-checked when it is decided. Anything that fails a check is decided as a plain
 * approval, and the decided card says the grant wasn't made.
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

describe("granting at the decision (T016)", () => {
  let ctx: Awaited<ReturnType<typeof setupGrantChat>>;
  beforeAll(async () => {
    ctx = await setupGrantChat(["Wren"]);
  });
  afterAll(() => ctx.fake.close());
  beforeEach(() => {
    flag.on = true;
  });

  async function cardFor(model = lookupModel({ Wren: 1 })) {
    const first = await ctx.ask("Wren", model);
    const [card] = cardsOf(first.cs);
    return { conversationId: first.conversationId, card, model };
  }
  async function grantResult(conversationId: string) {
    const reply = (
      await listMessages(ctx.db, ctx.ownerId, conversationId)
    ).findLast((m) => m.role === "assistant")!;
    const part = (
      reply.parts as {
        type: string;
        approval?: { descriptor?: { grant?: string } };
      }[]
    ).find((p) => p.type === "dynamic-tool");
    return part?.approval?.descriptor?.grant;
  }
  const grantCount = async () => (await ctx.grants()).length;

  it("grant with a decline is refused (400), and nothing is decided", async () => {
    const { conversationId, card, model } = await cardFor();
    const r = await ctx.answer(
      "Wren",
      conversationId,
      [{ approvalId: card.approvalId, approved: false, grant: true }],
      model,
    );
    expect(r.res.status).toBe(400);
    const [row] = await ctx.calls(conversationId);
    expect(row.status).toBe("pending");
  });

  it("with the gate off, a grant is decided as a plain approval and says so", async () => {
    const { conversationId, card, model } = await cardFor();
    flag.on = false;
    const before = await grantCount();
    const r = await ctx.answer(
      "Wren",
      conversationId,
      [{ approvalId: card.approvalId, approved: true, grant: true }],
      model,
    );
    expect(r.res.status).toBe(200);
    expect(await grantCount()).toBe(before);
    expect(await grantResult(conversationId)).toBe("not_made");
    const [row] = await ctx.calls(conversationId);
    expect(row).toMatchObject({ decidedBy: "owner", sessionGrantId: null });
  });

  it("a tool changed since its card was shown gets no grant", async () => {
    const { conversationId, card, model } = await cardFor();
    const [orig] = await ctx.db
      .select({ fingerprint: tools.fingerprint })
      .from(tools)
      .where(eq(tools.id, ctx.lookup.Wren));
    // What a sync records when the server's definition no longer matches (FR-006).
    await ctx.db
      .update(tools)
      .set({ drifted: true })
      .where(eq(tools.id, ctx.lookup.Wren));
    try {
      const before = await grantCount();
      await ctx.answer(
        "Wren",
        conversationId,
        [{ approvalId: card.approvalId, approved: true, grant: true }],
        model,
      );
      expect(await grantCount()).toBe(before);
      expect(await grantResult(conversationId)).toBe("not_made");
    } finally {
      await ctx.db
        .update(tools)
        .set({ fingerprint: orig.fingerprint, drifted: false })
        .where(eq(tools.id, ctx.lookup.Wren));
    }
  });

  it("an early card (arguments over 200 characters) gets no grant", async () => {
    const long = lookupModel({ Wren: 1 }, () => ({ title: "x".repeat(250) }));
    const { conversationId, card } = await cardFor(long);
    expect(
      (card as { approvalDescriptor?: Record<string, unknown> })
        .approvalDescriptor,
    ).toMatchObject({ grantOffer: null, earlyReason: "too_long" });
    const before = await grantCount();
    await ctx.answer(
      "Wren",
      conversationId,
      [{ approvalId: card.approvalId, approved: true, grant: true }],
      long,
    );
    expect(await grantCount()).toBe(before);
    expect(await grantResult(conversationId)).toBe("not_made");
  });

  it("a replayed decision makes no second grant", async () => {
    const { conversationId, card, model } = await cardFor();
    const before = await grantCount();
    const decision = [
      { approvalId: card.approvalId, approved: true, grant: true },
    ];
    const first = await ctx.answer("Wren", conversationId, decision, model);
    expect(first.res.status).toBe(200);
    const again = await ctx.answer("Wren", conversationId, decision, model);
    expect(again.res.status).toBe(409);
    const after = await ctx.grants();
    expect(after).toHaveLength(before + 1);
    expect(after.at(-1)).toMatchObject({ grantsMade: 1, callsUsed: 1 });
  });
});
