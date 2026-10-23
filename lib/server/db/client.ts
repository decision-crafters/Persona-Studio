import "server-only";
import { neonConfig, Pool } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

/** Any Postgres-backed Drizzle database with our schema (Neon in production, PGlite locally and in tests). */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

let current: Db | null = null;
let pending: Promise<Db> | null = null;

/**
 * Production: the pooled Neon URL over WebSockets (supports transactions).
 * Development without DATABASE_URL: an embedded PGlite database with pgvector in PGLITE_DIR,
 * migrated from drizzle/ on first use. Remote databases are never migrated here.
 */
export async function getDb(): Promise<Db> {
  if (current) return current;
  pending ??= open();
  current = await pending;
  return current;
}

async function open(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    neonConfig.poolQueryViaFetch = true;
    return drizzleNeon({
      client: new Pool({ connectionString: url }),
      schema,
    }) as unknown as Db;
  }
  if (process.env.VERCEL_ENV === "production") {
    throw new Error("DATABASE_URL is required in production");
  }
  const { openPglite } = await import("./pglite");
  return openPglite(process.env.PGLITE_DIR ?? ".pglite");
}

/** Tests inject an isolated database. */
export function setDbForTests(db: Db | null) {
  current = db;
  pending = null;
}
