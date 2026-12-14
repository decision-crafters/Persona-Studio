import { defineConfig, devices } from "@playwright/test";

/**
 * 019 T056: password reset by email, on a test server of its own. Email reset needs an
 * https site address and an email key, and the main suite's server has neither, so this
 * one gets its own database, a fake key and an https `BETTER_AUTH_URL` on a reserved
 * `.test` name. The app keeps its https-only rule: no http exception is added for tests.
 *
 * The browser still reaches the server on http://localhost (Chromium treats localhost as
 * secure, so the `__Secure-` session cookie works). The spec intercepts every request the
 * owner's address could send email from, so the server never contacts the provider.
 */
const port = Number(process.env.E2E_RECOVERY_PORT ?? 3101);
const site = "https://studio.recovery.test";
// The spec reads both (workers inherit the environment set here).
process.env.E2E_RECOVERY_PORT = String(port);
process.env.E2E_RECOVERY_SITE = site;

export default defineConfig({
  testDir: "tests/e2e-recovery",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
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
    // `pnpm test:e2e` runs the main suite first, which builds; this reuses that build.
    command: `rm -rf .pglite-e2e-recovery .blob-e2e-recovery && { test -f .next/BUILD_ID || pnpm build; } && pnpm start -p ${port}`,
    port,
    timeout: 240_000,
    reuseExistingServer: false,
    env: {
      AI_PROVIDER: "mock",
      INGESTION_MODE: "inline",
      EMBEDDING_MODEL: "none",
      PGLITE_DIR: ".pglite-e2e-recovery",
      BLOB_LOCAL_DIR: ".blob-e2e-recovery",
      DATABASE_URL: "",
      POSTGRES_URL: "",
      BLOB_STORE_ID: "",
      BLOB_READ_WRITE_TOKEN: "",
      VERCEL: "",
      VERCEL_ENV: "",
      BETTER_AUTH_URL: site,
      // Set, so an OWNER_EMAIL in the shell can't refuse the spec's synthetic owner.
      OWNER_EMAIL: "owner@recovery.test",
      BETTER_AUTH_SECRET:
        process.env.BETTER_AUTH_SECRET ??
        "e2e-only-secret-not-for-production-0000",
      // Not a key: the spec never lets a request that could send email reach the server.
      RESEND_API_KEY: "re_e2e_fake_not_a_key",
      ACCOUNT_EMAIL_FROM: "",
      APP_ENCRYPTION_KEY:
        process.env.APP_ENCRYPTION_KEY ??
        "MDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDA=",
    },
  },
});
