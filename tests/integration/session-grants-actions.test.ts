import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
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
import { grantSessions, sessionReadGrants } from "@/lib/server/db/schema";
import {
  endGrantSession,
  listSessionGrants,
  stopSessionGrant,
} from "@/lib/server/grants/service";
import { GRANT_IDLE_MS } from "@/lib/server/mcp/policy";
import { seedUser } from "./helpers";
import {
  cardsOf,
  setupGrantChat,
  turnLookupModel,
} from "./session-grants-helpers";

/**
 * 027 T036 (US5; FR-015, FR-016; contracts/session-grants.md › Server Actions): "Allowed in
 * this session", Stop allowing and End session. Each is owner-scoped: another owner lists,
 * stops and ends nothing. The Server Actions in `lib/server/actions/session-grants.ts` are
 * thin `withOwner` wrappers; the owner-only sweep (route-sweep.test.ts) finds and refuses
 * them without the owner's session.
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

describe("session grant actions (US5)", () => {
  let ctx: Awaited<ReturnType<typeof setupGrantChat>>;
  let other: string;
  beforeAll(async () => {
    ctx = await setupGrantChat(["Wren"]);
    other = await seedUser("Other Owner");
  });
  afterAll(() => ctx.fake.close());
  beforeEach(() => {
    flag.on = true;
  });

  const grantedChat = async () => {
    const model = turnLookupModel(1);
    const first = await ctx.ask("Wren", model);
    const [card] = cardsOf(first.cs);
    await ctx.answer(
      "Wren",
      first.conversationId,
      [{ approvalId: card.approvalId, approved: true, grant: true }],
      model,
    );
    const [row] = await ctx.db
      .select({ g: sessionReadGrants, s: grantSessions })
      .from(sessionReadGrants)
      .innerJoin(
        grantSessions,
        eq(grantSessions.id, sessionReadGrants.sessionId),
      )
      .where(eq(grantSessions.conversationId, first.conversationId));
    return {
      conversationId: first.conversationId,
      grant: row.g,
      session: row.s,
    };
  };

  it("lists the open session: kind, when it ends if idle, and each grant's figures", async () => {
    const { conversationId, grant, session } = await grantedChat();
    const r = await listSessionGrants(ctx.db, ctx.ownerId, { conversationId });
    expect(r).toEqual({
      ok: true,
      data: {
        sessions: [
          {
            id: session.id,
            kind: "own",
            endsAt: new Date(
              session.lastActivityAt.getTime() + GRANT_IDLE_MS,
            ).toISOString(),
            grants: [
              {
                id: grant.id,
                personaName: "Wren",
                toolName: "lookup_note",
                serverName: "Fake notes",
                callsUsed: 1,
                allowance: 25,
                stopped: false,
              },
            ],
          },
        ],
      },
    });
    // No arguments, results or ids of other tables leave in the view.
    expect(JSON.stringify(r)).not.toMatch(/argsHash|toolId|personaId|title/);
  });

  it("a stopped grant shows as stopped; an ended or idle session isn't listed", async () => {
    const { conversationId, grant } = await grantedChat();
    expect(
      (await stopSessionGrant(ctx.db, ctx.ownerId, { grantId: grant.id })).ok,
    ).toBe(true);
    const listed = await listSessionGrants(ctx.db, ctx.ownerId, {
      conversationId,
    });
    if (!listed.ok) throw new Error(listed.error.message);
    expect(listed.data.sessions[0].grants[0].stopped).toBe(true);

    expect(
      await endGrantSession(ctx.db, ctx.ownerId, { conversationId }),
    ).toEqual({ ok: true, data: { ended: 1 } });
    expect(
      await listSessionGrants(ctx.db, ctx.ownerId, { conversationId }),
    ).toEqual({ ok: true, data: { sessions: [] } });

    const idle = await grantedChat();
    await ctx.db
      .update(grantSessions)
      .set({ lastActivityAt: new Date(Date.now() - GRANT_IDLE_MS - 1000) })
      .where(eq(grantSessions.id, idle.session.id));
    expect(
      await listSessionGrants(ctx.db, ctx.ownerId, {
        conversationId: idle.conversationId,
      }),
    ).toEqual({ ok: true, data: { sessions: [] } });
  });

  it("another owner lists, stops and ends nothing", async () => {
    const { conversationId, grant } = await grantedChat();
    expect(await listSessionGrants(ctx.db, other, { conversationId })).toEqual({
      ok: true,
      data: { sessions: [] },
    });
    expect(
      (await stopSessionGrant(ctx.db, other, { grantId: grant.id })).ok,
    ).toBe(false);
    expect(await endGrantSession(ctx.db, other, { conversationId })).toEqual({
      ok: true,
      data: { ended: 0 },
    });
    const [after] = await ctx.db
      .select()
      .from(sessionReadGrants)
      .where(eq(sessionReadGrants.id, grant.id));
    expect(after.stoppedAt).toBeNull();
    const listed = await listSessionGrants(ctx.db, ctx.ownerId, {
      conversationId,
    });
    if (!listed.ok) throw new Error(listed.error.message);
    expect(listed.data.sessions).toHaveLength(1);
  });

  it("with the gate off: an empty list, and Stop allowing and End session refuse", async () => {
    const { conversationId, grant } = await grantedChat();
    flag.on = false;
    expect(
      await listSessionGrants(ctx.db, ctx.ownerId, { conversationId }),
    ).toEqual({ ok: true, data: { sessions: [] } });
    expect(
      (await stopSessionGrant(ctx.db, ctx.ownerId, { grantId: grant.id })).ok,
    ).toBe(false);
    expect(
      (await endGrantSession(ctx.db, ctx.ownerId, { conversationId })).ok,
    ).toBe(false);
  });

  it("bad input is refused, not guessed at", async () => {
    for (const input of [{}, { conversationId: "" }, { roomId: 3 }, null]) {
      expect(await listSessionGrants(ctx.db, ctx.ownerId, input)).toMatchObject(
        {
          ok: false,
          error: { code: "invalid_input" },
        },
      );
      expect(await endGrantSession(ctx.db, ctx.ownerId, input)).toMatchObject({
        ok: false,
        error: { code: "invalid_input" },
      });
    }
  });

  it("the three Server Actions are thin withOwner wrappers the owner-only sweep finds", async () => {
    const src = await readFile("lib/server/actions/session-grants.ts", "utf8");
    expect(src).toMatch(/^"use server";/);
    for (const name of [
      "listSessionGrants",
      "stopSessionGrant",
      "endGrantSession",
    ])
      expect(src).toMatch(
        new RegExp(`export async function ${name}\\([^]*?withOwner\\(`),
      );
    const sweep = await readFile(
      "tests/integration/route-sweep.test.ts",
      "utf8",
    );
    expect(sweep).toContain('import.meta.glob("/lib/server/actions/*.ts")');
  });
});
