import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import {
  conversations,
  grantSessions,
  personas,
  roomRuns,
  runs,
  sessionReadGrants,
  toolCalls,
  tools,
  toolSources,
} from "@/lib/server/db/schema";
import { getRoomConversation } from "@/lib/server/repos/rooms";
import { setupRoom } from "./rooms-helpers";

/**
 * 027 T006 (data-model.md): sessions and grants are owner-scoped rows whose limits the
 * database itself holds, and they go with the conversation, run, persona or tool they name.
 */
type Db = Awaited<ReturnType<typeof setupRoom>>["db"];

async function addTool(db: Db, ownerId: string, personaId: string) {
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
  return toolId;
}

describe("session read grant tables (027 T006)", () => {
  let db: Db;
  let ownerId: string;
  let roomId: string;
  let personaId: string;
  let otherPersonaId: string;
  let toolId: string;
  let conversationId: string;

  const session = (over: Partial<typeof grantSessions.$inferInsert> = {}) => {
    const now = new Date();
    return {
      id: randomUUID(),
      ownerId,
      conversationId,
      startedAt: now,
      lastActivityAt: now,
      ...over,
    };
  };
  const grant = (
    sessionId: string,
    over: Partial<typeof sessionReadGrants.$inferInsert> = {},
  ) => ({
    id: randomUUID(),
    ownerId,
    sessionId,
    personaId,
    toolId,
    fingerprint: "fp1",
    serverUrl: "https://mcp.example/notes",
    grantsMade: 1,
    allowance: 25,
    callsUsed: 1,
    ...over,
  });

  beforeEach(async () => {
    const room = await setupRoom(["Ada", "Bo"]);
    db = room.db;
    ownerId = room.ownerId;
    roomId = room.roomId;
    personaId = room.personas.Ada;
    otherPersonaId = room.personas.Bo;
    toolId = await addTool(db, ownerId, personaId);
    conversationId = (await getRoomConversation(db, ownerId, roomId))!.id;
  });

  it("stores a session, a grant and a granted call", async () => {
    const s = session();
    await db.insert(grantSessions).values(s);
    const g = grant(s.id);
    await db.insert(sessionReadGrants).values(g);
    await db.insert(toolCalls).values({
      id: `${conversationId}:${randomUUID()}`,
      ownerId,
      conversationId,
      messageId: "m1",
      personaId,
      toolId,
      args: {},
      argsHash: "x",
      status: "approved",
      decidedBy: "session",
      sessionGrantId: g.id,
    });
    const [row] = await db
      .select()
      .from(toolCalls)
      .where(eq(toolCalls.sessionGrantId, g.id));
    expect(row.decidedBy).toBe("session");
  });

  it("holds the allowance's limits in the database", async () => {
    const s = session();
    await db.insert(grantSessions).values(s);
    for (const bad of [
      { callsUsed: 26 },
      { allowance: 101, callsUsed: 1 },
      { allowance: 30 },
      // Each step has its own allowance (CodeRabbit, #132).
      { grantsMade: 1, allowance: 100, callsUsed: 100 },
      { grantsMade: 2, allowance: 25 },
      { grantsMade: 3, allowance: 75 },
      { grantsMade: 0 },
      { grantsMade: 4 },
      { callsUsed: -1 },
    ])
      await expect(
        db.insert(sessionReadGrants).values(grant(s.id, bad)),
      ).rejects.toThrow();
    await db
      .insert(sessionReadGrants)
      .values(grant(s.id, { grantsMade: 3, allowance: 100, callsUsed: 100 }));
  });

  it("accepts each step with its own allowance", async () => {
    const s = session();
    await db.insert(grantSessions).values(s);
    await db
      .insert(sessionReadGrants)
      .values(grant(s.id, { grantsMade: 1, allowance: 25, callsUsed: 25 }));
    const bo = await addTool(db, ownerId, personaId);
    await db.insert(sessionReadGrants).values(
      grant(s.id, {
        toolId: bo,
        grantsMade: 2,
        allowance: 75,
        callsUsed: 26,
      }),
    );
  });

  it("stores each stop reason, and only with a stop time", async () => {
    const s = session();
    await db.insert(grantSessions).values(s);
    for (const stopReason of ["owner", "left"] as const) {
      const g = grant(s.id, {
        toolId: await addTool(db, ownerId, personaId),
        stoppedAt: new Date(),
        stopReason,
      });
      await db.insert(sessionReadGrants).values(g);
      const [row] = await db
        .select()
        .from(sessionReadGrants)
        .where(eq(sessionReadGrants.id, g.id));
      expect(row.stopReason).toBe(stopReason);
    }
    await expect(
      db.insert(sessionReadGrants).values(
        grant(s.id, {
          toolId: await addTool(db, ownerId, personaId),
          stopReason: "owner",
        }),
      ),
    ).rejects.toThrow();
  });

  it("one grant per session, persona and tool", async () => {
    const s = session();
    await db.insert(grantSessions).values(s);
    await db.insert(sessionReadGrants).values(grant(s.id));
    await expect(
      db.insert(sessionReadGrants).values(grant(s.id)),
    ).rejects.toThrow();
  });

  it("one open own session per conversation; a new one once it has ended", async () => {
    const first = session();
    await db.insert(grantSessions).values(first);
    await expect(db.insert(grantSessions).values(session())).rejects.toThrow();
    await db
      .update(grantSessions)
      .set({ endedAt: new Date(), endReason: "idle" })
      .where(eq(grantSessions.id, first.id));
    await db.insert(grantSessions).values(session());
  });

  it("a run's session sits beside the room's own; one session per run, even after it ends; goes with the run", async () => {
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
    await db.insert(grantSessions).values(session());
    const runSession = session({ roomRunId: runId });
    await db.insert(grantSessions).values(runSession);
    await expect(
      db.insert(grantSessions).values(session({ roomRunId: runId })),
    ).rejects.toThrow();
    // Owner, 2026-12-06: End session during a run ends grants for the rest of the run.
    await db
      .update(grantSessions)
      .set({ endedAt: new Date(), endReason: "owner" })
      .where(eq(grantSessions.id, runSession.id));
    await expect(
      db.insert(grantSessions).values(session({ roomRunId: runId })),
    ).rejects.toThrow();
    await db.delete(runs).where(eq(runs.id, runId));
    expect(
      await db
        .select()
        .from(grantSessions)
        .where(eq(grantSessions.id, runSession.id)),
    ).toEqual([]);
  });

  it("a grant goes with its tool, leaving its calls with no grant", async () => {
    const s = session();
    await db.insert(grantSessions).values(s);
    const g = grant(s.id);
    await db.insert(sessionReadGrants).values(g);
    const callId = `${conversationId}:${randomUUID()}`;
    await db.insert(toolCalls).values({
      id: callId,
      ownerId,
      conversationId,
      messageId: "m1",
      personaId,
      toolId,
      args: {},
      argsHash: "x",
      status: "completed",
      decidedBy: "session",
      sessionGrantId: g.id,
    });
    await db.delete(tools).where(eq(tools.id, toolId));
    expect(await db.select().from(sessionReadGrants)).toEqual(
      expect.not.arrayContaining([expect.objectContaining({ id: g.id })]),
    );
    const [call] = await db
      .select()
      .from(toolCalls)
      .where(eq(toolCalls.id, callId));
    expect(call.sessionGrantId).toBeNull();
  });

  it("goes with its persona, whoever owns the tool", async () => {
    // The tool belongs to another member, so only the grant's own persona key can remove it.
    const s = session();
    await db.insert(grantSessions).values(s);
    const g = grant(s.id, {
      toolId: await addTool(db, ownerId, otherPersonaId),
    });
    await db.insert(sessionReadGrants).values(g);
    await db.delete(personas).where(eq(personas.id, personaId));
    expect(
      await db
        .select()
        .from(sessionReadGrants)
        .where(eq(sessionReadGrants.id, g.id)),
    ).toEqual([]);
  });

  it("goes with its conversation, grants included", async () => {
    const s = session();
    await db.insert(grantSessions).values(s);
    const g = grant(s.id);
    await db.insert(sessionReadGrants).values(g);
    await db.delete(conversations).where(eq(conversations.id, conversationId));
    expect(
      await db.select().from(grantSessions).where(eq(grantSessions.id, s.id)),
    ).toEqual([]);
    expect(
      await db
        .select()
        .from(sessionReadGrants)
        .where(eq(sessionReadGrants.id, g.id)),
    ).toEqual([]);
  });
});
