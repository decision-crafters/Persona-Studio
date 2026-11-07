import { randomUUID } from "node:crypto";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, describe, expect, it } from "vitest";
import * as schema from "@/lib/server/db/schema";
import type { Db } from "@/lib/server/db/client";
import { createPersona } from "@/lib/server/repos/personas";

/**
 * 010 T007: migration 0004 applies to a database that already has tool sources.
 * Sources with a header token become `header`, the rest `none`, before the
 * one-auth-method check is added.
 */
const dirs: string[] = [];
afterAll(() =>
  dirs.forEach((d) => rmSync(d, { recursive: true, force: true })),
);

function migrationsUpTo(lastTag: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), "ps-migrations-"));
  dirs.push(dir);
  const src = path.join(process.cwd(), "drizzle");
  cpSync(src, dir, { recursive: true });
  const journalPath = path.join(dir, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
    entries: { tag: string }[];
  };
  const keep = journal.entries.findIndex((e) => e.tag === lastTag);
  journal.entries = journal.entries.slice(0, keep + 1);
  writeFileSync(journalPath, JSON.stringify(journal));
  return dir;
}

describe("migration 0004 (010 FR-001a)", () => {
  it("backfills auth_method from existing header tokens", async () => {
    const client = await PGlite.create({ extensions: { vector } });
    const db = drizzle({ client, schema });
    await migrate(db, {
      migrationsFolder: migrationsUpTo("0003_auth_limits_file_deletions"),
    });
    const ownerId = randomUUID();
    await db.execute(
      sql`insert into "user" (id, name, email) values (${ownerId}, 'Owner', ${`${ownerId}@example.test`})`,
    );
    const persona = await createPersona(db as unknown as Db, ownerId, {
      name: "Wren",
    });
    const withHeader = randomUUID();
    const without = randomUUID();
    await db.execute(sql`
      insert into tool_sources (id, owner_id, persona_id, name, url, auth_header_name, auth_header_ciphertext)
      values
        (${withHeader}, ${ownerId}, ${persona.id}, 'A', 'https://a.example.com/mcp', 'Authorization', ${Buffer.from("ct")}),
        (${without}, ${ownerId}, ${persona.id}, 'B', 'https://b.example.com/mcp', null, null)
    `);

    await migrate(db, {
      migrationsFolder: path.join(process.cwd(), "drizzle"),
    });
    const rows = await db.execute<{ id: string; auth_method: string }>(
      sql`select id, auth_method from tool_sources order by name`,
    );
    expect(
      Object.fromEntries(rows.rows.map((r) => [r.id, r.auth_method])),
    ).toEqual({ [withHeader]: "header", [without]: "none" });
    await client.close();
  });
});
