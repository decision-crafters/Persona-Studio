import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

/**
 * 016 US1 (FR-001, FR-004, SC-007; contracts/video.md): the landing page's demo video,
 * regenerated with `pnpm demo:record`. Same servers as e2e (mock model, fake MCP servers),
 * always freshly started, so everything shown is synthetic (C-13). The `setup` project
 * prepares the example persona, its document, a tool and a finished room run off camera;
 * `record` films only the six moments. Not part of CI. Run it on a free port, for example
 * `E2E_PORT=3197 pnpm demo:record`.
 */
process.env.E2E_OWNER_NAME ??= "Example Owner";

const servers = Array.isArray(base.webServer)
  ? base.webServer
  : base.webServer
    ? [base.webServer]
    : [];
const size = { width: 1280, height: 720 };

export default defineConfig({
  ...base,
  testDir: "tests/demo",
  outputDir: "test-results/demo",
  retries: 0,
  reporter: "list",
  projects: [
    {
      name: "setup",
      testMatch: /setup\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], viewport: size },
    },
    {
      name: "record",
      testMatch: /record\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        viewport: size,
        video: { mode: "on", size },
      },
    },
  ],
  // A placeholder CRON_SECRET (never a real value), so the room's Schedules section shows
  // no setup notice, as in the README screenshots.
  webServer: servers.map((s) => ({
    ...s,
    reuseExistingServer: false,
    env: { ...s.env, CRON_SECRET: "demo-recording-placeholder" },
  })),
});
