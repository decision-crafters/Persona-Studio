import { randomBytes } from "node:crypto";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { SESSION_GRANT_REASON } from "@/lib/chat/tool-view";
import { listMessages } from "@/lib/server/repos/conversations";
import {
  automaticOf,
  cardsOf,
  lookupModel,
  setupGrantChat,
} from "./session-grants-helpers";

/**
 * 027 T014 (SC-001; FR-001, FR-013, FR-014, FR-020): the owner grants a read tool on its
 * card; the persona's later lookups in the same chat run with no card, each recorded as
 * decided by the session grant before it ran. The gate is false until the owner's recorded
 * review passes, so the test turns it on through the module, never the environment.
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

describe("a read tool allowed for the rest of the session (SC-001)", () => {
  let ctx: Awaited<ReturnType<typeof setupGrantChat>>;
  beforeAll(async () => {
    ctx = await setupGrantChat(["Wren"]);
  });
  afterAll(() => ctx.fake.close());
  beforeEach(() => {
    flag.on = true;
  });

  it("the card offers a grant; granted, the next three lookups run with no card", async () => {
    const model = lookupModel({ Wren: 4 });
    const first = await ctx.ask("Wren", model);
    const [card] = cardsOf(first.cs);
    expect(card).toBeDefined();
    expect(
      (card as { approvalDescriptor?: { grantOffer?: unknown } })
        .approvalDescriptor?.grantOffer,
    ).toEqual({ allowance: 25 });

    const before = ctx.lookups();
    const second = await ctx.answer(
      "Wren",
      first.conversationId,
      [{ approvalId: card.approvalId, approved: true, grant: true }],
      model,
    );
    expect(second.res.status).toBe(200);
    expect(cardsOf(second.cs)).toEqual([]);
    const automatic = automaticOf(second.cs);
    expect(automatic).toHaveLength(3);
    // T021: the real descriptor, never the "write" fallback (#118).
    for (const a of automatic)
      expect(
        (a as { approvalDescriptor?: unknown }).approvalDescriptor,
      ).toMatchObject({
        kind: "read",
        toolName: "lookup_note",
        decidedBy: "session",
      });
    expect(ctx.lookups() - before).toBe(4);

    const [grant] = await ctx.grants();
    expect(grant).toMatchObject({
      personaId: ctx.personas.Wren,
      toolId: ctx.lookup.Wren,
      grantsMade: 1,
      allowance: 25,
      callsUsed: 4,
    });
    const rows = await ctx.calls(first.conversationId);
    expect(rows).toHaveLength(4);
    const byOwner = rows.filter((r) => r.decidedBy === "owner");
    const bySession = rows.filter((r) => r.decidedBy === "session");
    expect(byOwner).toHaveLength(1);
    expect(byOwner[0].sessionGrantId).toBe(grant.id);
    expect(bySession).toHaveLength(3);
    for (const row of bySession) {
      expect(row).toMatchObject({
        status: "completed",
        sessionGrantId: grant.id,
        personaId: ctx.personas.Wren,
        toolId: ctx.lookup.Wren,
      });
      expect(row.decidedAt!.getTime()).toBeLessThanOrEqual(
        row.startedAt!.getTime(),
      );
    }

    // Each granted call is shown with its arguments, result and the session's reason.
    const reply = (
      await listMessages(ctx.db, ctx.ownerId, first.conversationId)
    ).findLast((m) => m.role === "assistant")!;
    const parts = (
      reply.parts as {
        type: string;
        state?: string;
        approval?: { reason?: string; descriptor?: { grant?: string } };
      }[]
    ).filter((p) => p.type === "dynamic-tool");
    expect(parts).toHaveLength(4);
    expect(parts[0].approval?.descriptor?.grant).toBe("made");
    for (const p of parts.slice(1)) {
      expect(p.state).toBe("output-available");
      expect(p.approval?.reason).toBe(SESSION_GRANT_REASON);
    }
  });

  it("a plain approval makes no grant: the next lookup gets a card", async () => {
    const model = lookupModel({ Wren: 2 });
    const first = await ctx.ask("Wren", model);
    const [card] = cardsOf(first.cs);
    const second = await ctx.answer(
      "Wren",
      first.conversationId,
      [{ approvalId: card.approvalId, approved: true }],
      model,
    );
    expect(cardsOf(second.cs)).toHaveLength(1);
    const rows = await ctx.calls(first.conversationId);
    expect(rows.every((r) => r.sessionGrantId === null)).toBe(true);
  });

  it("with the gate off, the card offers nothing and the chat behaves as today", async () => {
    flag.on = false;
    const model = lookupModel({ Wren: 2 });
    const first = await ctx.ask("Wren", model);
    const [card] = cardsOf(first.cs);
    expect(
      (card as { approvalDescriptor?: Record<string, unknown> })
        .approvalDescriptor,
    ).not.toHaveProperty("grantOffer");
    const second = await ctx.answer(
      "Wren",
      first.conversationId,
      [{ approvalId: card.approvalId, approved: true, grant: true }],
      model,
    );
    expect(second.res.status).toBe(200);
    expect(cardsOf(second.cs)).toHaveLength(1);
    const rows = await ctx.calls(first.conversationId);
    expect(rows.every((r) => r.sessionGrantId === null)).toBe(true);
  });
});
