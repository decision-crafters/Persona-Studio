// Applies drizzle/ migrations to Neon. No-op when no database URL is configured,
// so local and preview builds without a database still succeed.
import { neonConfig, Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { migrate } from "drizzle-orm/neon-serverless/migrator";

const env = process.env;
const url =
  env.DATABASE_URL_UNPOOLED ||
  env.POSTGRES_URL_NON_POOLING ||
  env.DATABASE_URL ||
  env.POSTGRES_URL;

if (!url) {
  console.log("[migrate] no database URL set; skipping migrations");
  process.exit(0);
}
if (
  env.VERCEL &&
  env.VERCEL_ENV !== "production" &&
  env.MIGRATE_ON_PREVIEW !== "1"
) {
  console.log(
    `[migrate] VERCEL_ENV=${env.VERCEL_ENV}; skipping (set MIGRATE_ON_PREVIEW=1 to run)`,
  );
  process.exit(0);
}
neonConfig.webSocketConstructor = globalThis.WebSocket; // Node 24 built-in
const pool = new Pool({ connectionString: url });
try {
  await migrate(drizzle({ client: pool }), { migrationsFolder: "./drizzle" });
  console.log("[migrate] migrations applied");
} finally {
  await pool.end();
}
