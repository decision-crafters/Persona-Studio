import { randomBytes, randomUUID } from "node:crypto";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { and, eq } from "drizzle-orm";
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
  roomMembers,
  sessionReadGrants,
  toolSources,
  tools,
} from "@/lib/server/db/schema";
import { endGrantSession, stopSessionGrant } from "@/lib/server/grants/service";
import { getRoomConversation } from "@/lib/server/repos/rooms";
import { deleteToolSource } from "@/lib/server/repos/tools";
import { deleteRoom, setRoomMembers } from "@/lib/server/rooms/service";
import { seedUser } from "./helpers";
import { setupRoom } from "./rooms-helpers";
import {
  automaticOf,
  cardsOf,
  setupGrantChat,
  turnLookupModel,
} from "./session-grants-helpers";

/**
 * 027 T035 (US5; FR-016, FR-017): Stop allowing and End session take effect for the next
 * call, including in a running turn. Thirty minutes idle ends the session, and the next
 * message starts a new one with no grants. A member who leaves a room loses their grants
 * (`stop_reason = 'left'`). Deleting what a grant hangs on removes it. Nothing comes back by
 * itself.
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
// A switch to make the leave-room stop fail (CodeRabbit, #137).
const leave = vi.hoisted(() => ({ fails: false }));
vi.mock("@/lib/server/repos/session-grants", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/lib/server/repos/session-grants")>();
  return {
    ...real,
    stopLeftMembers: async (...a: Parameters<typeof real.stopLeftMembers>) => {
      if (leave.fails) throw new Error("stop failed");
      return real.stopLeftMembers(...a);
    },
  };
});
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.RATE_LIMIT_CHAT_PER_10_MIN = "500";

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

/**
 * `n` lookups this turn; before the lookup numbered `at` (counting from 0), runs `before`,
 * as the owner would press a button while the turn runs.
 */
function midTurnModel(n: number, at: number, before: () => Promise<void>) {
  let fired = false;
  return new MockLanguageModelV4({
    provider: "mock",
    modelId: "mid-turn",
    doStream: async (options) => {
      const prompt = options.prompt as { role: string; content: unknown }[];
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
      if (done === at && !fired) {
        fired = true;
        await before();
      }
      if (lookup && done < n)
        return {
          stream: simulateReadableStream({
            chunks: [
              {
                type: "tool-call" as const,
                toolCallId: `call-${randomUUID()}`,
                toolName: lookup.name,
                input: JSON.stringify({ title: `Note ${done}` }),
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
            { type: "text-delta" as const, id: "t", delta: "Done." },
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

type Card = { approvalId: string; approvalDescriptor?: unknown };

describe("stopping a grant and ending a session, in a chat (US5)", () => {
  let ctx: Awaited<ReturnType<typeof setupGrantChat>>;
  beforeAll(async () => {
    ctx = await setupGrantChat(["Wren"]);
  });
  afterAll(() => ctx.fake.close());
  beforeEach(() => {
    flag.on = true;
  });

  /** A chat whose first lookup was granted. */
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
    const [grant] = await ctx.db
      .select({ g: sessionReadGrants })
      .from(sessionReadGrants)
      .innerJoin(
        grantSessions,
        eq(grantSessions.id, sessionReadGrants.sessionId),
      )
      .where(eq(grantSessions.conversationId, first.conversationId));
    expect(grant.g).toMatchObject({ callsUsed: 1, allowance: 25 });
    return { conversationId: first.conversationId, grant: grant.g };
  };
  const sessionsOf = (conversationId: string) =>
    ctx.db
      .select()
      .from(grantSessions)
      .where(eq(grantSessions.conversationId, conversationId));
  const grantRow = async (id: string) =>
    (
      await ctx.db
        .select()
        .from(sessionReadGrants)
        .where(eq(sessionReadGrants.id, id))
    )[0];

  it("Stop allowing: the next call gets a card that offers nothing, and nothing restarts it", async () => {
    const { conversationId, grant } = await grantedChat();
    expect(
      await stopSessionGrant(ctx.db, ctx.ownerId, { grantId: grant.id }),
    ).toEqual({ ok: true, data: { grantId: grant.id } });
    expect(await grantRow(grant.id)).toMatchObject({ stopReason: "owner" });

    const model = turnLookupModel(1);
    const next = await ctx.ask("Wren", model, conversationId);
    const [card] = cardsOf(next.cs) as Card[];
    expect(card.approvalDescriptor).toMatchObject({ grantOffer: null });
    // A grant on it is refused; the grant stays stopped.
    await ctx.answer(
      "Wren",
      conversationId,
      [{ approvalId: card.approvalId, approved: true, grant: true }],
      model,
    );
    const after = await grantRow(grant.id);
    expect(after.stoppedAt).not.toBeNull();
    expect(after.callsUsed).toBe(1);
    // Stopping it again changes nothing.
    expect(
      (await stopSessionGrant(ctx.db, ctx.ownerId, { grantId: grant.id })).ok,
    ).toBe(false);
  });

  it("Stop allowing mid-turn: the turn's next call gets a card", async () => {
    const { conversationId, grant } = await grantedChat();
    const model = midTurnModel(3, 1, async () => {
      expect(
        (await stopSessionGrant(ctx.db, ctx.ownerId, { grantId: grant.id })).ok,
      ).toBe(true);
    });
    const turn = await ctx.ask("Wren", model, conversationId);
    expect(automaticOf(turn.cs)).toHaveLength(1);
    expect(cardsOf(turn.cs)).toHaveLength(1);
    expect((await grantRow(grant.id)).callsUsed).toBe(2);
  });

  it("End session: the next call gets a card offering a new first grant; the old grants stay behind", async () => {
    const { conversationId, grant } = await grantedChat();
    expect(
      await endGrantSession(ctx.db, ctx.ownerId, { conversationId }),
    ).toEqual({ ok: true, data: { ended: 1 } });
    const [ended] = await sessionsOf(conversationId);
    expect(ended).toMatchObject({ endReason: "owner" });
    expect(ended.endedAt).not.toBeNull();

    const next = await ctx.ask("Wren", turnLookupModel(1), conversationId);
    const [card] = cardsOf(next.cs) as Card[];
    expect(card.approvalDescriptor).toMatchObject({
      grantOffer: { allowance: 25 },
    });
    expect((await grantRow(grant.id)).callsUsed).toBe(1);
  });

  it("End session mid-turn: the turn's next call gets a card", async () => {
    const { conversationId, grant } = await grantedChat();
    const model = midTurnModel(3, 1, async () => {
      expect(
        (await endGrantSession(ctx.db, ctx.ownerId, { conversationId })).ok,
      ).toBe(true);
    });
    const turn = await ctx.ask("Wren", model, conversationId);
    expect(automaticOf(turn.cs)).toHaveLength(1);
    expect(cardsOf(turn.cs)).toHaveLength(1);
    expect((await grantRow(grant.id)).callsUsed).toBe(2);
  });

  it("30 minutes idle ends the session; the next message starts a new one with no grants", async () => {
    const { conversationId, grant } = await grantedChat();
    await ctx.db
      .update(grantSessions)
      .set({ lastActivityAt: new Date(Date.now() - 31 * 60_000) })
      .where(eq(grantSessions.conversationId, conversationId));
    const next = await ctx.ask("Wren", turnLookupModel(1), conversationId);
    const [card] = cardsOf(next.cs) as Card[];
    expect(card.approvalDescriptor).toMatchObject({
      grantOffer: { allowance: 25 },
    });
    const [ended] = await sessionsOf(conversationId);
    expect(ended).toMatchObject({ endReason: "idle" });
    expect((await grantRow(grant.id)).callsUsed).toBe(1);
  });

  it("the owner's message is activity: a session 20 minutes quiet stays open", async () => {
    const { conversationId } = await grantedChat();
    const quiet = new Date(Date.now() - 20 * 60_000);
    await ctx.db
      .update(grantSessions)
      .set({ lastActivityAt: quiet })
      .where(eq(grantSessions.conversationId, conversationId));
    await ctx.ask("Wren", turnLookupModel(0), conversationId);
    const [open] = await sessionsOf(conversationId);
    expect(open.endedAt).toBeNull();
    expect(open.lastActivityAt.getTime()).toBeGreaterThan(quiet.getTime());
  });

  it("another owner stops and ends nothing", async () => {
    const { conversationId, grant } = await grantedChat();
    const other = await seedUser();
    expect(
      (await stopSessionGrant(ctx.db, other, { grantId: grant.id })).ok,
    ).toBe(false);
    expect(await endGrantSession(ctx.db, other, { conversationId })).toEqual({
      ok: true,
      data: { ended: 0 },
    });
    expect((await grantRow(grant.id)).stoppedAt).toBeNull();
    expect((await sessionsOf(conversationId))[0].endedAt).toBeNull();
  });

  it("with the gate off, neither action touches anything", async () => {
    const { conversationId, grant } = await grantedChat();
    flag.on = false;
    expect(
      (await stopSessionGrant(ctx.db, ctx.ownerId, { grantId: grant.id })).ok,
    ).toBe(false);
    expect(
      (await endGrantSession(ctx.db, ctx.ownerId, { conversationId })).ok,
    ).toBe(false);
    expect((await grantRow(grant.id)).stoppedAt).toBeNull();
    expect((await sessionsOf(conversationId))[0].endedAt).toBeNull();
  });

  it("deleting the tool's server removes its grants", async () => {
    const { grant } = await grantedChat();
    // A second source for the same persona, so the shared one stays for other tests.
    const sourceId = randomUUID();
    await ctx.db.insert(toolSources).values({
      id: sourceId,
      ownerId: ctx.ownerId,
      personaId: ctx.personas.Wren,
      name: "Other notes",
      url: "https://mcp.example/other",
    });
    const toolId = randomUUID();
    await ctx.db.insert(tools).values({
      id: toolId,
      ownerId: ctx.ownerId,
      toolSourceId: sourceId,
      name: "search",
      kind: "read",
      permission: "approval",
      fingerprint: "fp",
    });
    await ctx.db
      .update(sessionReadGrants)
      .set({ toolId })
      .where(eq(sessionReadGrants.id, grant.id));
    await deleteToolSource(ctx.db, ctx.ownerId, sourceId);
    expect(await grantRow(grant.id)).toBeUndefined();
  });
});

describe("a member who leaves a room (FR-017)", () => {
  it("loses their grants with stop_reason 'left'; the others keep theirs; rejoining brings nothing back", async () => {
    const room = await setupRoom(["Ada", "Bo", "Cy"]);
    const { db, ownerId, roomId, personas } = room;
    const conversationId = (await getRoomConversation(db, ownerId, roomId))!.id;
    const sessionId = randomUUID();
    await db.insert(grantSessions).values({
      id: sessionId,
      ownerId,
      conversationId,
      startedAt: new Date(Date.now() - 60_000),
      lastActivityAt: new Date(),
    });
    const grantFor = async (personaId: string) => {
      const sourceId = randomUUID();
      await db.insert(toolSources).values({
        id: sourceId,
        ownerId,
        personaId,
        name: "Notes",
        url: "https://mcp.example/notes",
      });
      const toolId = randomUUID();
      await db.insert(tools).values({
        id: toolId,
        ownerId,
        toolSourceId: sourceId,
        name: "search",
        kind: "read",
        permission: "approval",
        fingerprint: "fp1",
      });
      const id = randomUUID();
      await db.insert(sessionReadGrants).values({
        id,
        ownerId,
        sessionId,
        personaId,
        toolId,
        fingerprint: "fp1",
        serverUrl: "https://mcp.example/notes",
        grantsMade: 1,
        allowance: 25,
        callsUsed: 1,
      });
      return id;
    };
    const ada = await grantFor(personas.Ada);
    const cy = await grantFor(personas.Cy);
    const row = async (id: string) =>
      (
        await db
          .select()
          .from(sessionReadGrants)
          .where(eq(sessionReadGrants.id, id))
      )[0];

    expect(
      (
        await setRoomMembers(db, ownerId, {
          roomId,
          personaIds: [personas.Ada, personas.Bo],
        })
      ).ok,
    ).toBe(true);
    expect(await row(cy)).toMatchObject({ stopReason: "left" });
    expect((await row(ada)).stoppedAt).toBeNull();

    // If stopping Ada's grant fails, Ada stays a member: the two go together.
    leave.fails = true;
    try {
      await expect(
        setRoomMembers(db, ownerId, {
          roomId,
          personaIds: [personas.Bo, personas.Cy],
        }),
      ).rejects.toThrow("stop failed");
    } finally {
      leave.fails = false;
    }
    expect((await row(ada)).stoppedAt).toBeNull();
    const members = await db
      .select({ personaId: roomMembers.personaId })
      .from(roomMembers)
      .where(eq(roomMembers.roomId, roomId));
    expect(members.map((m) => m.personaId).sort()).toEqual(
      [personas.Ada, personas.Bo].sort(),
    );

    // Cy rejoins: the grant stays stopped.
    await setRoomMembers(db, ownerId, {
      roomId,
      personaIds: [personas.Ada, personas.Bo, personas.Cy],
    });
    expect(await row(cy)).toMatchObject({ stopReason: "left" });

    // Deleting the room removes the session and its grants.
    expect((await deleteRoom(db, ownerId, { roomId, confirm: true })).ok).toBe(
      true,
    );
    expect(await row(ada)).toBeUndefined();
    expect(
      await db
        .select()
        .from(grantSessions)
        .where(
          and(
            eq(grantSessions.ownerId, ownerId),
            eq(grantSessions.id, sessionId),
          ),
        ),
    ).toEqual([]);
  });
});
