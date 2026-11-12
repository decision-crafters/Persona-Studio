import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

/**
 * R12: README screenshots, regenerated with `pnpm screenshots`. Same servers as e2e
 * (mock model, fake MCP server), always freshly started so the database holds only the
 * synthetic example personas (C-13). Not part of CI. Run it on a free port, for example
 * `E2E_PORT=3198 pnpm screenshots`.
 */
process.env.E2E_OWNER_NAME ??= "Alex Morgan";

const servers = Array.isArray(base.webServer)
  ? base.webServer
  : base.webServer
    ? [base.webServer]
    : [];

export default defineConfig({
  ...base,
  testDir: "tests/screenshots",
  retries: 0,
  reporter: "list",
  projects: [base.projects![0]],
  // A placeholder CRON_SECRET (screenshots only, never a real value) so the Schedules tab
  // shows a configured scheduler instead of its setup notice. The fake MCP servers ignore it.
  webServer: servers.map((s) => ({
    ...s,
    reuseExistingServer: false,
    env: { ...s.env, CRON_SECRET: "readme-screenshots-placeholder" },
  })),
});
