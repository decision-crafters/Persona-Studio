import "server-only";
import { neonConfig, Pool } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";
import { databaseUrl } from "./env";

/** Any Postgres-backed Drizzle database with our schema (Neon in production, PGlite locally and in tests). */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Kept on globalThis so every route bundle in one server process shares one connection
// (two PGlite instances on the same data directory would corrupt it).
const store = globalThis as unknown as {
  __personaDb?: { current: Db | null; pending: Promise<Db> | null };
};
const state = (store.__personaDb ??= { current: null, pending: null });

/**
 * Production: the pooled Neon URL over WebSockets (supports transactions).
 * Development without DATABASE_URL or POSTGRES_URL: an embedded PGlite database with pgvector in PGLITE_DIR,
 * migrated from drizzle/ on first use. Remote databases are never migrated here.
 */
export async function getDb(): Promise<Db> {
  if (state.current) return state.current;
  state.pending ??= open();
  state.current = await state.pending;
  return state.current;
}

async function open(): Promise<Db> {
  const url = databaseUrl();
  if (url) {
    neonConfig.poolQueryViaFetch = true;
    return drizzleNeon({
      client: new Pool({ connectionString: url }),
      schema,
    }) as unknown as Db;
  }
  if (process.env.VERCEL_ENV === "production") {
    throw new Error("DATABASE_URL (or POSTGRES_URL) is required in production");
  }
  const { openPglite } = await import("./pglite");
  return openPglite(process.env.PGLITE_DIR ?? ".pglite");
}

/**
 * Closes the shared connection (PGlite or the Neon pool). For one-off scripts such as
 * `pnpm secrets:rotate`: an embedded PGlite directory left open by an exiting process
 * can't be reopened cleanly.
 */
export async function closeDb(): Promise<void> {
  const db = state.current;
  state.current = null;
  state.pending = null;
  const client = (
    db as unknown as {
      $client?: { close?: () => Promise<void>; end?: () => Promise<void> };
    } | null
  )?.$client;
  if (client?.close) await client.close();
  else if (client?.end) await client.end();
}

/** Tests inject an isolated database. */
export function setDbForTests(db: Db | null) {
  state.current = db;
  state.pending = null;
}
