import { defineConfig } from "drizzle-kit";
import { databaseUrlUnpooled } from "./lib/server/db/env";

// Generates SQL into drizzle/. Migrations are applied to Neon by `pnpm db:migrate`
// (scripts/migrate.mjs), which runs in the Vercel build only when a DB URL exists.
export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/server/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: databaseUrlUnpooled() ?? "" },
  strict: true,
});
