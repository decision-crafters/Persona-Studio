import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb, type Db } from "@/lib/server/db/client";
import { conversations, toolCalls } from "@/lib/server/db/schema";
import { createPersona } from "@/lib/server/repos/personas";
import { createConversation } from "@/lib/server/repos/conversations";
import { getRoomConversation } from "@/lib/server/repos/rooms";
import { insertToolSource, syncTools } from "@/lib/server/repos/tools";
import { decideCall, insertPendingCall } from "@/lib/server/repos/tool-calls";
import { getApprovalSummary } from "@/lib/server/approvals/service";
import { seedUser } from "./helpers";
import { setupRoom } from "./rooms-helpers";

/**
 * Settings → Tool approvals, from the database: the owner's own calls only, from
 * conversations active in the last 30 days, with each tool's name, server and kind.
 */
const NOW = new Date("2026-12-06T12:00:00Z");

async function readTool(db: Db, ownerId: string, personaId: string) {
  const source = await insertToolSource(db, ownerId, {
    personaId,
    name: "Notion",
    url: "https://notion.example.test/mcp",
    transport: "http",
  });
  await syncTools(db, ownerId, source.id, [
    { name: "notion-search", annotations: { readOnlyHint: true } },
  ]);
  const result = (await db.execute(
    sql`select id from tools where tool_source_id = ${source.id}`,
  )) as unknown as { rows: { id: string }[] };
  return result.rows[0].id;
}

async function card(
  db: Db,
  ownerId: string,
  c: { conversationId: string; personaId: string; toolId: string },
  approved: boolean | null,
) {
  const approvalId = `appr-${randomUUID()}`;
  await insertPendingCall(db, ownerId, {
    ...c,
    messageId: `m-${randomUUID()}`,
    toolCallId: `call-${randomUUID()}`,
    approvalId,
    args: { query: "harbor schedule" },
  });
  if (approved !== null)
    await decideCall(db, ownerId, {
      conversationId: c.conversationId,
      approvalId,
      approved,
    });
}

describe("approval summary", () => {
  let db: Db;
  let ownerId: string;
  let personaId: string;
  let toolId: string;
  let conversationId: string;

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
    toolId = await readTool(db, ownerId, personaId);
    const conv = await createConversation(db, ownerId, personaId);
    conversationId = conv.id;
    await db
      .update(conversations)
      .set({ title: "Harbor notes", lastMessageAt: NOW })
      .where(eq(conversations.id, conversationId));
    const c = { conversationId, personaId, toolId };
    await card(db, ownerId, c, true);
    await card(db, ownerId, c, true);
    await card(db, ownerId, c, true);
    await card(db, ownerId, c, false);
    await card(db, ownerId, c, null);
  });

  it("counts the owner's cards with the tool's name, server and kind", async () => {
    const s = await getApprovalSummary(db, ownerId, NOW);
    expect(s.days).toBe(30);
    expect(s.totals).toMatchObject({
      cards: 5,
      approved: 3,
      declined: 1,
      waiting: 1,
      repeatReads: 2,
      withoutCard: 0,
    });
    expect(s.byTool).toEqual([
      expect.objectContaining({
        tool: "notion-search",
        server: "Notion",
        kind: "read",
        cards: 5,
      }),
    ]);
    expect(s.byConversation).toEqual([
      expect.objectContaining({
        title: "Harbor notes",
        kind: "direct",
        href: `/personas/${personaId}/chat/${conversationId}`,
        cards: 5,
        repeatReads: 2,
      }),
    ]);
  });

  it("never returns a call's arguments or results", async () => {
    const s = await getApprovalSummary(db, ownerId, NOW);
    expect(JSON.stringify(s)).not.toContain("harbor schedule");
  });

  it("counts a room's calls without a card, and names the room", async () => {
    const room = await setupRoom(["Ada", "Bo"]);
    const conv = (await getRoomConversation(
      room.db,
      room.ownerId,
      room.roomId,
    ))!;
    await room.db
      .update(conversations)
      .set({ lastMessageAt: NOW })
      .where(eq(conversations.id, conv.id));
    const roomTool = await readTool(room.db, room.ownerId, room.personas.Ada);
    for (const status of ["approved", "completed"] as const)
      await room.db.insert(toolCalls).values({
        id: `${conv.id}:${randomUUID()}`,
        ownerId: room.ownerId,
        conversationId: conv.id,
        messageId: `m-${randomUUID()}`,
        personaId: room.personas.Ada,
        toolId: roomTool,
        args: {},
        argsHash: "x",
        status,
        decidedBy: "room",
        decidedAt: NOW,
      });
    const s = await getApprovalSummary(room.db, room.ownerId, NOW);
    expect(s.totals).toMatchObject({ cards: 0, withoutCard: 2 });
    expect(s.withoutCardBy).toEqual({ room: 2, schedule: 0, session: 0 });
    expect(s.byConversation).toEqual([
      expect.objectContaining({
        title: "Test room",
        kind: "room",
        href: `/rooms/${room.roomId}`,
        withoutCard: 2,
      }),
    ]);
  });

  it("leaves out conversations not active in the last 30 days", async () => {
    const old = await createConversation(db, ownerId, personaId);
    await db
      .update(conversations)
      .set({ lastMessageAt: new Date("2026-10-01T00:00:00Z") })
      .where(eq(conversations.id, old.id));
    await card(
      db,
      ownerId,
      { conversationId: old.id, personaId, toolId },
      true,
    );
    const s = await getApprovalSummary(db, ownerId, NOW);
    expect(s.totals.cards).toBe(5);
    expect(s.byConversation.map((c) => c.id)).toEqual([conversationId]);
  });

  it("shows another owner nothing", async () => {
    const other = await seedUser("Someone Else");
    const s = await getApprovalSummary(db, other, NOW);
    expect(s.totals.cards).toBe(0);
    expect(s.byConversation).toEqual([]);
    expect(s.byTool).toEqual([]);
  });
});
