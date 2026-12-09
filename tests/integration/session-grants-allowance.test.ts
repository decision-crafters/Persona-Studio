import { randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  grantSessions,
  sessionReadGrants,
  toolCalls,
  tools,
} from "@/lib/server/db/schema";
import { createConversation } from "@/lib/server/repos/conversations";
import {
  cardGrantOffer,
  endOpenSessions,
  grantOnDecision,
  reserveGrantedCall,
} from "@/lib/server/repos/session-grants";
import { hashArgs, toolCallRowId } from "@/lib/server/repos/tool-calls";
import {
  cardsOf,
  setupGrantChat,
  turnLookupModel,
} from "./session-grants-helpers";

/**
 * 027 T029 (US3; SC-002; FR-007, FR-008, FR-009): the allowance and its escalation. The first
 * grant allows 25 calls, the second 75, the third 100, counting each card's own call; past
 * 100 every card offers nothing until the session ends. An approval without a grant leaves
 * the allowance as it was. A re-grant after the tool changed re-records it without raising
 * the allowance. Driven through the repo: a chat turn runs at most five model steps.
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

describe("the allowance and its escalation (SC-002)", () => {
  let ctx: Awaited<ReturnType<typeof setupGrantChat>>;
  let conversationId: string;
  beforeAll(async () => {
    ctx = await setupGrantChat(["Wren"]);
  });
  afterAll(() => ctx.fake.close());
  beforeEach(async () => {
    flag.on = true;
    conversationId = (
      await createConversation(ctx.db, ctx.ownerId, ctx.personas.Wren)
    ).id;
  });

  const scope = () => ({ conversationId, roomRunId: null });
  let n = 0;
  const args = () => ({ title: `Note ${++n}` });

  /** A card's call, pending, as the chat records it before the owner decides. */
  const pendingCard = async (a: Record<string, unknown>) => {
    const id = toolCallRowId(conversationId, `card-${randomUUID()}`);
    await ctx.db.insert(toolCalls).values({
      id,
      ownerId: ctx.ownerId,
      conversationId,
      messageId: `m-${randomUUID()}`,
      personaId: ctx.personas.Wren,
      toolId: ctx.lookup.Wren,
      args: a,
      argsHash: hashArgs(a),
      status: "pending",
    });
    return id;
  };
  const offer = (a: Record<string, unknown>) =>
    cardGrantOffer(ctx.db, ctx.ownerId, {
      ...scope(),
      reviewed: true,
      personaId: ctx.personas.Wren,
      toolId: ctx.lookup.Wren,
      args: a,
    });
  /** The owner's grant on a card that offered `offered` calls (by default, what it offers now). */
  const decide = async (a = args(), offered?: number | null) => {
    const shown =
      offered === undefined
        ? ((await offer(a)).grantOffer?.allowance ?? null)
        : offered;
    return grantOnDecision(ctx.db, ctx.ownerId, {
      ...scope(),
      reviewed: true,
      personaId: ctx.personas.Wren,
      toolId: ctx.lookup.Wren,
      callRowId: await pendingCard(a),
      args: a,
      offered: shown,
    });
  };
  const reserve = (a = args()) =>
    reserveGrantedCall(ctx.db, ctx.ownerId, {
      ...scope(),
      messageId: `m-${randomUUID()}`,
      personaId: ctx.personas.Wren,
      toolId: ctx.lookup.Wren,
      clientUrl: ctx.fake.url,
      toolCallId: `c-${randomUUID()}`,
      args: a,
    });
  /** This chat's live grant (not stopped), in its latest session. */
  const grant = async () => {
    const rows = await ctx.db
      .select({ g: sessionReadGrants })
      .from(sessionReadGrants)
      .innerJoin(
        grantSessions,
        eq(grantSessions.id, sessionReadGrants.sessionId),
      )
      .where(
        and(
          eq(grantSessions.conversationId, conversationId),
          isNull(sessionReadGrants.stoppedAt),
        ),
      )
      .orderBy(desc(grantSessions.startedAt));
    return rows[0]?.g;
  };
  const reserveAll = async (count: number) => {
    for (let i = 0; i < count; i++) expect(await reserve()).toBe("reserved");
  };

  it("101 calls: 25, then 75, then 100, and the 101st gets a card that offers nothing", async () => {
    expect(await offer(args())).toEqual({ grantOffer: { allowance: 25 } });
    expect(await decide()).toBe(true);
    await reserveAll(24);
    expect(await grant()).toMatchObject({
      grantsMade: 1,
      allowance: 25,
      callsUsed: 25,
    });
    expect(await reserve()).toBe("allowance_used");

    // The second grant: 50 more, counting its card's call.
    expect(await offer(args())).toEqual({ grantOffer: { allowance: 50 } });
    expect(await decide()).toBe(true);
    await reserveAll(49);
    expect(await grant()).toMatchObject({
      grantsMade: 2,
      allowance: 75,
      callsUsed: 75,
    });
    expect(await reserve()).toBe("allowance_used");

    // The third: 25 more.
    expect(await offer(args())).toEqual({ grantOffer: { allowance: 25 } });
    expect(await decide()).toBe(true);
    await reserveAll(24);
    const done = await grant();
    expect(done).toMatchObject({
      grantsMade: 3,
      allowance: 100,
      callsUsed: 100,
    });

    // The 101st: a card with nothing to offer, and a grant on it is refused.
    expect(await reserve()).toBe("allowance_used");
    expect(await offer(args())).toEqual({
      grantOffer: null,
      earlyReason: "allowance_used",
    });
    expect(await decide()).toBe(false);
    expect(await grant()).toMatchObject({ grantsMade: 3, callsUsed: 100 });
    const granted = (
      await ctx.db
        .select()
        .from(toolCalls)
        .where(
          and(
            eq(toolCalls.conversationId, conversationId),
            eq(toolCalls.sessionGrantId, done.id),
          ),
        )
    ).length;
    expect(granted).toBe(100);

    // Until the session ends: then a new session starts with a new first grant.
    expect(await endOpenSessions(ctx.db, ctx.ownerId, { conversationId })).toBe(
      1,
    );
    expect(await offer(args())).toEqual({ grantOffer: { allowance: 25 } });
  });

  it("a grant is made only for the figure its card showed (CodeRabbit, #138)", async () => {
    /** Grants in this chat's open sessions. */
    const openGrants = async () =>
      (
        await ctx.db
          .select({ g: sessionReadGrants })
          .from(sessionReadGrants)
          .innerJoin(
            grantSessions,
            eq(grantSessions.id, sessionReadGrants.sessionId),
          )
          .where(
            and(
              eq(grantSessions.conversationId, conversationId),
              isNull(grantSessions.endedAt),
            ),
          )
      ).map((r) => r.g);
    // A card shown while the first grant's 25 were used offers 50 more.
    expect(await decide()).toBe(true);
    await reserveAll(24);
    const a = args();
    expect(await offer(a)).toEqual({ grantOffer: { allowance: 50 } });
    // The owner ends the session before answering it: the grant would now be a first 25.
    await endOpenSessions(ctx.db, ctx.ownerId, { conversationId });
    expect(await decide(a, 50)).toBe(false);
    expect(await openGrants()).toEqual([]);

    // A card that showed no offer, or another figure, makes nothing either.
    expect(await decide(args(), null)).toBe(false);
    expect(await decide(args(), 24)).toBe(false);
    expect(await openGrants()).toEqual([]);
    // The figure it shows now still grants.
    expect(await decide(args(), 25)).toBe(true);
    expect(await openGrants()).toMatchObject([{ allowance: 25, callsUsed: 1 }]);
  });

  it("an approval without a grant leaves the allowance unchanged", async () => {
    const model = turnLookupModel(1);
    const first = await ctx.ask("Wren", model, conversationId);
    const [card] = cardsOf(first.cs);
    await ctx.answer(
      "Wren",
      conversationId,
      [{ approvalId: card.approvalId, approved: true, grant: true }],
      model,
    );
    await reserveAll(24);
    const before = await grant();
    expect(before).toMatchObject({
      grantsMade: 1,
      allowance: 25,
      callsUsed: 25,
    });

    // The allowance is used: the next card offers 50 more. Approved without the grant, the
    // call runs once and the allowance stays as it was.
    const next = await ctx.ask("Wren", model, conversationId);
    const [again] = cardsOf(next.cs) as {
      approvalId: string;
      approvalDescriptor?: unknown;
    }[];
    expect(again.approvalDescriptor).toMatchObject({
      grantOffer: { allowance: 50 },
    });
    const sent = ctx.lookups();
    await ctx.answer(
      "Wren",
      conversationId,
      [{ approvalId: again.approvalId, approved: true }],
      model,
    );
    expect(ctx.lookups() - sent).toBe(1);
    expect(await grant()).toEqual(before);
  });

  it("a re-grant after the tool changed re-records its fingerprint and server; the allowance stays", async () => {
    expect(await decide()).toBe(true);
    await reserveAll(9);
    const before = await grant();
    expect(before).toMatchObject({
      grantsMade: 1,
      allowance: 25,
      callsUsed: 10,
    });

    await ctx.db
      .update(tools)
      .set({ fingerprint: "changed-definition" })
      .where(eq(tools.id, ctx.lookup.Wren));
    try {
      expect(await reserve()).toBe("tool_changed");
      // The card offers what remains, without a new step.
      expect(await offer(args())).toEqual({ grantOffer: { allowance: 15 } });
      expect(await decide()).toBe(true);
      const after = await grant();
      expect(after).toMatchObject({
        id: before.id,
        grantsMade: 1,
        allowance: 25,
        callsUsed: 11,
        fingerprint: "changed-definition",
      });
      expect(await reserve()).toBe("reserved");
    } finally {
      await ctx.db
        .update(tools)
        .set({ fingerprint: before.fingerprint })
        .where(eq(tools.id, ctx.lookup.Wren));
    }
  });
});
