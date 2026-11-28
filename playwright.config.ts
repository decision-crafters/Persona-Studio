import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.E2E_PORT ?? 3100);
// The fake MCP server for tool specs (tests/fake-mcp/server.ts). helpers.ts reads the same var.
const fakeMcpPort = Number(process.env.E2E_FAKE_MCP_PORT ?? 4110);
process.env.E2E_FAKE_MCP_PORT = String(fakeMcpPort);
// 010: a second fake MCP server that requires an OAuth sign-in (tools-oauth.spec.ts).
const fakeOAuthPort = Number(process.env.E2E_FAKE_OAUTH_PORT ?? 4111);
process.env.E2E_FAKE_OAUTH_PORT = String(fakeOAuthPort);
// 010 US4: a third one whose provider doesn't allow app registration.
const fakeManualPort = Number(process.env.E2E_FAKE_MANUAL_PORT ?? 4112);
process.env.E2E_FAKE_MANUAL_PORT = String(fakeManualPort);
// 006: a fourth one that acts as a Google Drive server with synthetic files.
const fakeDrivePort = Number(process.env.E2E_FAKE_DRIVE_PORT ?? 4113);
process.env.E2E_FAKE_DRIVE_PORT = String(fakeDrivePort);
// 007: a fake search server with research tools (its own port, so tool specs are unchanged).
const fakeResearchPort = Number(process.env.E2E_FAKE_RESEARCH_PORT ?? 4114);
process.env.E2E_FAKE_RESEARCH_PORT = String(fakeResearchPort);
// 016: Microsoft Learn's MCP server for the demo sandbox (its own port; no auth, as the real one).
const fakeLearnPort = Number(process.env.E2E_FAKE_LEARN_PORT ?? 4115);
process.env.E2E_FAKE_LEARN_PORT = String(fakeLearnPort);

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  // Every spec shares one embedded database, and a deployment has a single owner.
  workers: 1,
  // Specs sign in back to back, and Better Auth's sign-in limit can make signIn wait
  // out a 10 s window more than once; give each test room for that.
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
  webServer: [
    {
      command: `pnpm mcp:fake ${fakeMcpPort}`,
      port: fakeMcpPort,
      timeout: 30_000,
      reuseExistingServer: false,
      env: { FAKE_MCP_AUTH: "Bearer e2e-tool-token" },
    },
    {
      command: `pnpm mcp:fake ${fakeOAuthPort}`,
      port: fakeOAuthPort,
      timeout: 30_000,
      reuseExistingServer: false,
      env: { FAKE_MCP_OAUTH: "1" },
    },
    {
      command: `pnpm mcp:fake ${fakeManualPort}`,
      port: fakeManualPort,
      timeout: 30_000,
      reuseExistingServer: false,
      env: {
        FAKE_MCP_OAUTH: "1",
        FAKE_MCP_OAUTH_NO_REGISTRATION: "1",
        // More than one scope, so the owner chooses before signing in (006 live check).
        FAKE_MCP_OAUTH_SCOPES: "notes notes:read notes:write",
        FAKE_MCP_OAUTH_CLIENT: `e2e-manual-client|e2e-manual-secret|http://localhost:${port}/api/tools/oauth/callback`,
      },
    },
    {
      command: `pnpm mcp:fake ${fakeDrivePort}`,
      port: fakeDrivePort,
      timeout: 30_000,
      reuseExistingServer: false,
      env: { FAKE_MCP_DRIVE: "1", FAKE_MCP_AUTH: "Bearer e2e-drive-token" },
    },
    {
      command: `pnpm mcp:fake ${fakeResearchPort}`,
      port: fakeResearchPort,
      timeout: 30_000,
      reuseExistingServer: false,
      env: {
        FAKE_MCP_RESEARCH: "1",
        FAKE_MCP_AUTH: "Bearer e2e-research-token",
      },
    },
    {
      command: `pnpm mcp:fake ${fakeLearnPort}`,
      port: fakeLearnPort,
      timeout: 30_000,
      reuseExistingServer: false,
      env: { FAKE_MCP_LEARN: "1" },
    },
    {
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
        // The fake MCP server is plain http on 127.0.0.1; `next start` is NODE_ENV=production.
        ALLOW_LOOPBACK_TOOL_SOURCES: "1",
        // 007: research runs refuse to start on self-host until the flow route is
        // protected (lib/server/runs/guard.ts). This test server is local and short-lived.
        WORKFLOW_FLOW_ROUTE_PROTECTED: "1",
        // Every spec signs in as the same owner, and 003's room runs take many turns, so
        // the whole suite would use up the production 60 replies per 10 minutes. The
        // integration tests raise it the same way; no spec tests the reply limit.
        RATE_LIMIT_CHAT_PER_10_MIN: "300",
        // 017: the benchmark spec runs a few benchmarks as the shared owner (retries too).
        RATE_LIMIT_BENCHMARK_RUNS_PER_HOUR: "50",
        // 016: the demo sandbox's tool points at the fake Microsoft Learn server, and
        // every e2e visitor shares one key (no forwarded address), so allow a few more.
        DEMO_LEARN_URL: `http://127.0.0.1:${fakeLearnPort}/mcp`,
        DEMO_RATE_MESSAGES_PER_HOUR: "200",
        DEMO_RATE_LOOKUPS_PER_HOUR: "50",
        // e2e-only key (32 zero-ish bytes); CI sets its own test key.
        APP_ENCRYPTION_KEY:
          process.env.APP_ENCRYPTION_KEY ??
          "MDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDA=",
      },
    },
  ],
});
