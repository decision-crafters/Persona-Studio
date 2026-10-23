import { defineConfig } from "drizzle-kit";

// Generates SQL into drizzle/. Migrations are applied to Neon only as an explicit
// release step (`pnpm exec drizzle-kit migrate` with DATABASE_URL_UNPOOLED).
export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/server/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL_UNPOOLED ?? "" },
  strict: true,
});
