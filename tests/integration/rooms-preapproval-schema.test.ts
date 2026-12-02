import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import {
  personas,
  roomMembers,
  roomReadPreapprovalTools,
  roomRounds,
  rooms,
  toolCalls,
  tools,
  toolSources,
} from "@/lib/server/db/schema";
import {
  getRoomPreapproval,
  listRoomToolRows,
  listRoundAutoCalls,
  replaceRoomPreapproval,
  turnOffRoomPreapproval,
  removeRoomPreapprovalEntry,
} from "@/lib/server/repos/room-preapprovals";
import { getRoomConversation } from "@/lib/server/repos/rooms";
import { setupRoom } from "./rooms-helpers";

/**
 * 022 T007 (FR-014, data-model.md): a room's confirmed list goes with the member, tool,
 * persona or room it names, and never comes back by itself; a round's automatic calls keep
 * their row when the round is deleted.
 */
type Db = Awaited<ReturnType<typeof setupRoom>>["db"];

async function addTool(
  db: Db,
  ownerId: string,
  personaId: string,
  name = "search",
) {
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
    name,
    kind: "read",
    permission: "approval",
    fingerprint: "fp1",
  });
  return toolId;
}

describe("room read pre-approval tables (022 T007)", () => {
  let db: Db;
  let ownerId: string;
  let roomId: string;
  let ellis: string;
  let ruth: string;
  let ellisTool: string;
  let ruthTool: string;

  const entryCount = async () =>
    (
      await db
        .select()
        .from(roomReadPreapprovalTools)
        .where(eq(roomReadPreapprovalTools.roomId, roomId))
    ).length;

  beforeEach(async () => {
    const r = await setupRoom(["Ellis", "Ruth"]);
    ({ db, ownerId, roomId } = r);
    ellis = r.personas.Ellis;
    ruth = r.personas.Ruth;
    ellisTool = await addTool(db, ownerId, ellis);
    ruthTool = await addTool(db, ownerId, ruth);
    await replaceRoomPreapproval(db, ownerId, roomId, [
      {
        personaId: ellis,
        toolId: ellisTool,
        fingerprint: "fp1",
        serverUrl: "https://mcp.example/notes",
      },
      {
        personaId: ruth,
        toolId: ruthTool,
        fingerprint: "fp1",
        serverUrl: "https://mcp.example/notes",
      },
    ]);
  });

  it("stores the switch and the list; off keeps the list; one entry can go", async () => {
    let got = await getRoomPreapproval(db, ownerId, roomId);
    expect(got.enabled).toBe(true);
    expect(got.confirmedAt).toBeInstanceOf(Date);
    expect(got.entries).toHaveLength(2);
    await turnOffRoomPreapproval(db, ownerId, roomId);
    got = await getRoomPreapproval(db, ownerId, roomId);
    expect(got.enabled).toBe(false);
    expect(got.entries).toHaveLength(2);
    await removeRoomPreapprovalEntry(db, ownerId, roomId, ruth, ruthTool);
    expect(await entryCount()).toBe(1);
  });

  it("lists every member's tools as the server has them, in member order", async () => {
    const rows = await listRoomToolRows(db, ownerId, roomId);
    expect(rows.map((r) => [r.personaName, r.toolName])).toEqual([
      ["Ellis", "search"],
      ["Ruth", "search"],
    ]);
    expect(rows[0]).toMatchObject({
      toolId: ellisTool,
      serverName: "Notes",
      serverUrl: "https://mcp.example/notes",
      kind: "read",
      permission: "approval",
      fingerprint: "fp1",
      sourceEnabled: true,
      drifted: false,
    });
    expect(await listRoomToolRows(db, randomUUID(), roomId)).toEqual([]);
  });

  it("another owner sees nothing and changes nothing", async () => {
    const other = randomUUID();
    const got = await getRoomPreapproval(db, other, roomId);
    expect(got).toEqual({ enabled: false, confirmedAt: null, entries: [] });
    await turnOffRoomPreapproval(db, other, roomId);
    expect((await getRoomPreapproval(db, ownerId, roomId)).enabled).toBe(true);
  });

  it("a member who leaves takes their entries, and has none on return", async () => {
    await db
      .delete(roomMembers)
      .where(
        and(eq(roomMembers.roomId, roomId), eq(roomMembers.personaId, ruth)),
      );
    expect(await entryCount()).toBe(1);
    await db
      .insert(roomMembers)
      .values({ roomId, personaId: ruth, ownerId, position: 1 });
    expect(await entryCount()).toBe(1);
  });

  it("a deleted tool, persona or room takes its entries", async () => {
    await db.delete(tools).where(eq(tools.id, ellisTool));
    expect(await entryCount()).toBe(1);
    await db.delete(personas).where(eq(personas.id, ruth));
    expect(await entryCount()).toBe(0);
    await replaceRoomPreapproval(db, ownerId, roomId, []);
    await db.delete(rooms).where(eq(rooms.id, roomId));
    expect(await getRoomPreapproval(db, ownerId, roomId)).toEqual({
      enabled: false,
      confirmedAt: null,
      entries: [],
    });
  });

  it("an empty fingerprint can't be stored", async () => {
    await expect(
      replaceRoomPreapproval(db, ownerId, roomId, [
        {
          personaId: ellis,
          toolId: ellisTool,
          fingerprint: "",
          serverUrl: "https://mcp.example/notes",
        },
      ]),
    ).rejects.toThrow();
  });

  it("a deleted round leaves its calls, with no round", async () => {
    const conversation = await getRoomConversation(db, ownerId, roomId);
    const roundId = randomUUID();
    await db.insert(roomRounds).values({
      id: roundId,
      ownerId,
      roomId,
      kind: "message",
      style: "independent",
      speakers: [{ personaId: ellis, turn: "reply" }],
    });
    const id = randomUUID();
    await db.insert(toolCalls).values({
      id,
      ownerId,
      conversationId: conversation!.id,
      messageId: "m1",
      personaId: ellis,
      toolId: ellisTool,
      argsHash: "h",
      status: "approved",
      decidedBy: "room",
      roomRoundId: roundId,
    });
    expect(
      (await listRoundAutoCalls(db, ownerId, roundId)).map((c) => c.id),
    ).toEqual([id]);
    expect(await listRoundAutoCalls(db, randomUUID(), roundId)).toEqual([]);
    await db.delete(roomRounds).where(eq(roomRounds.id, roundId));
    const [row] = await db.select().from(toolCalls).where(eq(toolCalls.id, id));
    expect(row.decidedBy).toBe("room");
    expect(row.roomRoundId).toBeNull();
  });
});
