import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import path from "node:path";
import type { Db } from "./client";
import * as schema from "./schema";

/** Opens (and migrates) a local PGlite database. `dataDir` undefined = in-memory. */
export async function openPglite(dataDir?: string): Promise<Db> {
  const client = await PGlite.create({ dataDir, extensions: { vector } });
  const db = drizzle({ client, schema });
  await migrate(db, {
    migrationsFolder: path.join(process.cwd(), "drizzle"),
  });
  return db as unknown as Db;
}
