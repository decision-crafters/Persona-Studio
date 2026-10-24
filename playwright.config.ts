import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.E2E_PORT ?? 3100);

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  // Every spec shares one embedded database, and a deployment has a single owner.
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: `http://localhost:${port}`, trace: "retain-on-failure" },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 800 },
      },
    },
    {
      name: "mobile",
      use: { ...devices["Pixel 7"], viewport: { width: 360, height: 780 } },
    },
  ],
  webServer: {
    command: `rm -rf .pglite-e2e .blob-e2e && pnpm build && pnpm start -p ${port}`,
    port,
    timeout: 240_000,
    reuseExistingServer: !process.env.CI,
    env: {
      AI_PROVIDER: "mock",
      INGESTION_MODE: "inline",
      EMBEDDING_MODEL: "none",
      // A fresh embedded database and file store per run, so first-run setup works.
      PGLITE_DIR: ".pglite-e2e",
      BLOB_LOCAL_DIR: ".blob-e2e",
      DATABASE_URL: "",
      POSTGRES_URL: "",
      BLOB_STORE_ID: "",
      BLOB_READ_WRITE_TOKEN: "",
      BETTER_AUTH_URL: `http://localhost:${port}`,
      BETTER_AUTH_SECRET:
        process.env.BETTER_AUTH_SECRET ??
        "e2e-only-secret-not-for-production-0000",
    },
  },
});
