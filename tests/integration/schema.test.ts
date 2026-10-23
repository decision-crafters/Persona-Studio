import { sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { getDb } from "@/lib/server/db/client";

test("migrations apply on PGlite with pgvector and create every phase 1 table", async () => {
  const db = await getDb();
  const { rows } = (await db.execute(
    sql`select table_name from information_schema.tables where table_schema = 'public' order by 1`,
  )) as unknown as { rows: { table_name: string }[] };
  const names = rows.map((r) => r.table_name);
  for (const t of [
    "user",
    "session",
    "account",
    "verification",
    "deployment",
    "workspace_settings",
    "personas",
    "persona_versions",
    "knowledge_sources",
    "knowledge_source_versions",
    "knowledge_chunks",
    "tool_sources",
    "tools",
    "conversations",
    "messages",
    "citations",
    "tool_calls",
    "memory_items",
  ])
    expect(names).toContain(t);
  const ext = (await db.execute(
    sql`select extname from pg_extension where extname = 'vector'`,
  )) as unknown as { rows: unknown[] };
  expect(ext.rows).toHaveLength(1);
});
