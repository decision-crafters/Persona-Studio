import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import {
  grantSessions,
  messages,
  roomRounds,
  roomRuns,
  runs,
  sessionReadGrants,
  toolCalls,
  tools,
  toolSources,
} from "@/lib/server/db/schema";
import { GRANT_IDLE_MS } from "@/lib/server/mcp/policy";
import { getRoomConversation } from "@/lib/server/repos/rooms";
import {
  currentSession,
  getGrant,
  listGrantsForSession,
  sessionText,
} from "@/lib/server/repos/session-grants";
import { seedUser } from "./helpers";
import { setupRoom } from "./rooms-helpers";

/** 027 T011: the repo's reads, owner-scoped, closing sessions the rules find closed. */
type Db = Awaited<ReturnType<typeof setupRoom>>["db"];
const NOW = new Date("2026-12-06T12:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);

describe("session grant reads (027 T011)", () => {
  let db: Db;
  let ownerId: string;
  let roomId: string;
  let ada: string;
  let bo: string;
  let conversationId: string;
  let toolId: string;

  const addSession = async (
    over: Partial<typeof grantSessions.$inferInsert> = {},
  ) => {
    const id = randomUUID();
    await db.insert(grantSessions).values({
      id,
      ownerId,
      conversationId,
      startedAt: ago(GRANT_IDLE_MS),
      lastActivityAt: ago(60_000),
      ...over,
    });
    return id;
  };
  const endOf = async (id: string) =>
    (await db.select().from(grantSessions).where(eq(grantSessions.id, id)))[0];

  beforeEach(async () => {
    const room = await setupRoom(["Ada", "Bo"]);
    db = room.db;
    ownerId = room.ownerId;
    roomId = room.roomId;
    ada = room.personas.Ada;
    bo = room.personas.Bo;
    conversationId = (await getRoomConversation(db, ownerId, roomId))!.id;
    const sourceId = randomUUID();
    await db.insert(toolSources).values({
      id: sourceId,
      ownerId,
      personaId: ada,
      name: "Notes",
      url: "https://mcp.example/notes",
    });
    toolId = randomUUID();
    await db.insert(tools).values({
      id: toolId,
      ownerId,
      toolSourceId: sourceId,
      name: "search",
      kind: "read",
      permission: "approval",
      fingerprint: "fp1",
    });
  });

  it("returns an own session active in the last 30 minutes", async () => {
    const id = await addSession();
    expect(
      (
        await currentSession(
          db,
          ownerId,
          { conversationId, roomRunId: null },
          NOW,
        )
      )?.id,
    ).toBe(id);
  });

  it("records an idle own session as ended, and returns none", async () => {
    const id = await addSession({ lastActivityAt: ago(GRANT_IDLE_MS) });
    expect(
      await currentSession(
        db,
        ownerId,
        { conversationId, roomRunId: null },
        NOW,
      ),
    ).toBeNull();
    expect(await endOf(id)).toMatchObject({ endedAt: NOW, endReason: "idle" });
  });

  it("keeps an own session open while a round is running, however long ago its activity", async () => {
    const id = await addSession({ lastActivityAt: ago(3 * GRANT_IDLE_MS) });
    await db.insert(roomRounds).values({
      id: randomUUID(),
      ownerId,
      roomId,
      kind: "message",
      style: "independent",
      speakers: [{ personaId: ada, turn: "reply" }],
    });
    expect(
      (
        await currentSession(
          db,
          ownerId,
          { conversationId, roomRunId: null },
          NOW,
        )
      )?.id,
    ).toBe(id);
  });

  it("a run's session is open while its run is, and ends with it however recent its activity", async () => {
    const runId = randomUUID();
    await db
      .insert(runs)
      .values({ id: runId, ownerId, kind: "room", status: "running" } as never);
    await db.insert(roomRuns).values({
      runId,
      ownerId,
      roomId,
      goal: "g",
      limits: { rounds: 5, minutes: 30, tokens: 100000 },
    } as never);
    const id = await addSession({ roomRunId: runId, lastActivityAt: NOW });
    const where = { conversationId, roomRunId: runId };
    expect((await currentSession(db, ownerId, where, NOW))?.id).toBe(id);
    expect(
      await currentSession(
        db,
        ownerId,
        { conversationId, roomRunId: null },
        NOW,
      ),
    ).toBeNull();
    await db
      .update(roomRuns)
      .set({ endedAt: NOW, endReason: "goal_met" } as never)
      .where(eq(roomRuns.runId, runId));
    expect(await currentSession(db, ownerId, where, NOW)).toBeNull();
    expect(await endOf(id)).toMatchObject({ endReason: "run_ended" });
  });

  it("reads grants, owner-scoped", async () => {
    const sessionId = await addSession();
    const grantId = randomUUID();
    await db.insert(sessionReadGrants).values({
      id: grantId,
      ownerId,
      sessionId,
      personaId: ada,
      toolId,
      fingerprint: "fp1",
      serverUrl: "https://mcp.example/notes",
      grantsMade: 1,
      allowance: 25,
      callsUsed: 1,
    });
    const where = { sessionId, personaId: ada, toolId };
    expect((await getGrant(db, ownerId, where))?.id).toBe(grantId);
    expect(await getGrant(db, ownerId, { ...where, personaId: bo })).toBeNull();
    expect(
      (await listGrantsForSession(db, ownerId, sessionId)).map((g) => g.id),
    ).toEqual([grantId]);
    const other = await seedUser("Someone Else");
    expect(await getGrant(db, other, where)).toBeNull();
    expect(await listGrantsForSession(db, other, sessionId)).toEqual([]);
    expect(
      await currentSession(db, other, { conversationId, roomRunId: null }, NOW),
    ).toBeNull();
  });

  it("session text: other members' replies and every tool result since the window's start; never the persona's own replies or the owner's", async () => {
    const msg = async (
      role: "user" | "assistant",
      text: string,
      author: string | null,
      createdAt: Date,
    ) =>
      db.insert(messages).values({
        id: randomUUID(),
        ownerId,
        conversationId,
        role,
        authorPersonaId: author,
        parts: [{ type: "text", text }],
        createdAt,
      });
    await msg("assistant", "before the window", bo, ago(2 * GRANT_IDLE_MS));
    await msg("assistant", "Bo planted words", bo, ago(1000));
    await msg("assistant", "Ada's own words", ada, ago(1000));
    await msg("user", "the owner's words", null, ago(1000));
    await db.insert(toolCalls).values({
      id: `${conversationId}:${randomUUID()}`,
      ownerId,
      conversationId,
      messageId: "m1",
      personaId: ada,
      toolId,
      args: {},
      argsHash: "x",
      status: "completed",
      decidedBy: "owner",
      finishedAt: ago(500),
      result: { content: [{ type: "text", text: "a result's words" }] },
    });
    const text = await sessionText(db, ownerId, {
      conversationId,
      from: ago(GRANT_IDLE_MS),
      excludePersonaId: ada,
    });
    expect(text).toContain("Bo planted words");
    expect(text).toContain("a result's words");
    expect(text).not.toContain("Ada's own words");
    expect(text).not.toContain("the owner's words");
    expect(text).not.toContain("before the window");
    const other = await seedUser("Someone Else");
    expect(
      await sessionText(db, other, {
        conversationId,
        from: ago(GRANT_IDLE_MS),
        excludePersonaId: ada,
      }),
    ).toEqual([]);
  });
});
