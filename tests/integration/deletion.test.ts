import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { setBlobStoreForTests, type BlobStore } from "@/lib/server/blob";
import {
  knowledgeSourceVersions,
  pendingFileDeletions,
  personas,
  toolSources,
  tools,
} from "@/lib/server/db/schema";
import {
  deletePersona,
  drainPendingFileDeletions,
} from "@/lib/server/persona-delete";
import { deleteConversation } from "@/lib/server/repos/conversations";
import { insertPendingCall } from "@/lib/server/repos/tool-calls";
import { seedCitedConversation } from "./helpers";

/**
 * 009 T047 / threat-model D3, D5 (FR-013): a persona hard delete removes every row that
 * belongs to it and every stored file (uploads, snapshots, avatar image). If storage
 * fails, the file is retried later and isn't forgotten. Deleting a conversation removes
 * its messages, citations and tool calls.
 */
type Db = Awaited<ReturnType<typeof seedCitedConversation>>["db"];

/** Row counts per table for a column value, discovered from the database itself. */
async function rowsReferencing(db: Db, column: string, value: string) {
  const tables = (await db.execute(
    sql`select table_name from information_schema.columns
        where table_schema = 'public' and column_name = ${column}`,
  )) as unknown as { rows: { table_name: string }[] };
  const counts: Record<string, number> = {};
  for (const { table_name } of tables.rows) {
    const r = (await db.execute(
      sql`select count(*)::int as n from ${sql.identifier(table_name)} where ${sql.identifier(column)} = ${value}`,
    )) as unknown as { rows: { n: number }[] };
    if (r.rows[0].n) counts[table_name] = r.rows[0].n;
  }
  return counts;
}

async function personaWithEverything() {
  const ctx = await seedCitedConversation();
  const { db, ownerId, personaId, conversationId } = ctx;
  const avatarPath = `avatars/${ownerId}/${personaId}/${randomUUID()}.png`;
  await ctx.blob.put(
    avatarPath,
    new Uint8Array([137, 80, 78, 71]),
    "image/png",
  );
  await db
    .update(personas)
    .set({ avatar: { kind: "image", blobPath: avatarPath } })
    .where(eq(personas.id, personaId));
  const [source] = await db
    .insert(toolSources)
    .values({
      id: randomUUID(),
      ownerId,
      personaId,
      name: "Notes",
      url: "https://mcp.example/mcp",
    })
    .returning();
  const [tool] = await db
    .insert(tools)
    .values({
      id: randomUUID(),
      ownerId,
      toolSourceId: source.id,
      name: "lookup_note",
      kind: "read",
    })
    .returning();
  await insertPendingCall(db, ownerId, {
    conversationId,
    messageId: `m-${randomUUID()}`,
    personaId,
    toolId: tool.id,
    toolCallId: `call-${randomUUID()}`,
    approvalId: `a-${randomUUID()}`,
    args: { title: "x" },
  });
  const versions = await db
    .select()
    .from(knowledgeSourceVersions)
    .where(eq(knowledgeSourceVersions.personaId, personaId));
  const files = [
    avatarPath,
    ...versions.flatMap((v) => [v.snapshotBlobPath, v.originalBlobPath ?? ""]),
  ].filter(Boolean);
  for (const f of [...ctx.blob.files.keys()])
    if (f.includes(personaId) && !files.includes(f)) files.push(f);
  return { ...ctx, files };
}

describe("deletion (D3, D5)", () => {
  it("a persona hard delete leaves no row and no stored file behind", async () => {
    const ctx = await personaWithEverything();
    expect(ctx.files.length).toBeGreaterThanOrEqual(3); // upload, snapshot, avatar
    expect(
      Object.keys(await rowsReferencing(ctx.db, "persona_id", ctx.personaId))
        .length,
    ).toBeGreaterThan(3);

    expect(await deletePersona(ctx.db, ctx.ownerId, ctx.personaId)).toBe(true);

    expect(await rowsReferencing(ctx.db, "persona_id", ctx.personaId)).toEqual(
      {},
    );
    expect(
      await ctx.db
        .select()
        .from(personas)
        .where(eq(personas.id, ctx.personaId)),
    ).toHaveLength(0);
    for (const f of ctx.files) expect(ctx.blob.files.has(f), f).toBe(false);
    expect(
      await ctx.db
        .select()
        .from(pendingFileDeletions)
        .where(eq(pendingFileDeletions.ownerId, ctx.ownerId)),
    ).toHaveLength(0);
  });

  it("retries files that storage failed to delete, and never forgets them", async () => {
    const ctx = await personaWithEverything();
    const failing: BlobStore = {
      ...ctx.blob,
      del: async () => {
        throw new Error("storage unavailable");
      },
    };
    setBlobStoreForTests(failing);
    expect(await deletePersona(ctx.db, ctx.ownerId, ctx.personaId)).toBe(true);
    // The rows are gone, the files are still there, and each one is queued.
    expect(await rowsReferencing(ctx.db, "persona_id", ctx.personaId)).toEqual(
      {},
    );
    const pending = await ctx.db
      .select()
      .from(pendingFileDeletions)
      .where(eq(pendingFileDeletions.ownerId, ctx.ownerId));
    expect(pending.map((p) => p.path).sort()).toEqual([...ctx.files].sort());
    expect(pending.every((p) => p.attempts === 1)).toBe(true);
    for (const f of ctx.files) expect(ctx.blob.files.has(f)).toBe(true);

    setBlobStoreForTests(ctx.blob);
    await drainPendingFileDeletions(ctx.db, ctx.ownerId);
    for (const f of ctx.files) expect(ctx.blob.files.has(f), f).toBe(false);
    expect(
      await ctx.db
        .select()
        .from(pendingFileDeletions)
        .where(eq(pendingFileDeletions.ownerId, ctx.ownerId)),
    ).toHaveLength(0);
  });

  it("deleting a conversation removes its messages, citations and tool calls", async () => {
    const ctx = await personaWithEverything();
    const before = await rowsReferencing(
      ctx.db,
      "conversation_id",
      ctx.conversationId,
    );
    expect(before).toMatchObject({
      messages: expect.any(Number),
      tool_calls: 1,
    });
    expect(
      await deleteConversation(ctx.db, ctx.ownerId, ctx.conversationId),
    ).toBe(true);
    expect(
      await rowsReferencing(ctx.db, "conversation_id", ctx.conversationId),
    ).toEqual({});
  });

  it("refuses to delete another owner's persona", async () => {
    const a = await personaWithEverything();
    const b = await personaWithEverything();
    expect(await deletePersona(a.db, b.ownerId, a.personaId)).toBe(false);
    expect(
      Object.keys(await rowsReferencing(a.db, "persona_id", a.personaId))
        .length,
    ).toBeGreaterThan(3);
    for (const f of a.files) expect(a.blob.files.has(f)).toBe(true);
  });
});
