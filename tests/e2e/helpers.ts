import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { expect, type Dialog, type Page } from "@playwright/test";

/**
 * The owner's session, shared between specs in one run. Better Auth allows 10 sign-ins
 * per 5 minutes per address (009 S3), and the suite has more specs than that, so specs
 * reuse the session instead of signing in each time. Playwright clears `test-results/`
 * at the start of every run, so a session never outlives its run's database.
 */
const SESSION_FILE = "test-results/.e2e-owner-session.json";

/** Shared e2e helpers. Every spec shares one database and one owner (playwright.config.ts). */
export const owner = {
  // The README screenshots set a neutral display name (playwright.screenshots.config.ts).
  name: process.env.E2E_OWNER_NAME ?? "E2E Owner",
  email: "owner@example.test",
  password: "correct-horse-battery-staple",
};

/** The fake MCP server Playwright starts next to the app (tests/fake-mcp/server.ts). */
export const fakeMcp = {
  url: `http://127.0.0.1:${process.env.E2E_FAKE_MCP_PORT ?? 4110}/mcp`,
  auth: "Bearer e2e-tool-token",
};

/** 007: the fake search server with research tools (playwright.config.ts, port 4114). */
export const fakeResearch = {
  url: `http://127.0.0.1:${process.env.E2E_FAKE_RESEARCH_PORT ?? 4114}/mcp`,
  auth: "Bearer e2e-research-token",
};

/** 006: the fake Google Drive server (playwright.config.ts, port 4113). */
export const fakeDrive = {
  url: `http://127.0.0.1:${process.env.E2E_FAKE_DRIVE_PORT ?? 4113}/mcp`,
  auth: "Bearer e2e-drive-token",
};

/** Works whether or not another spec already created the owner on this database. */
export async function signIn(page: Page) {
  if (existsSync(SESSION_FILE)) {
    try {
      const { cookies } = JSON.parse(readFileSync(SESSION_FILE, "utf8"));
      await page.context().addCookies(cookies);
    } catch {
      // A stale or broken file just means signing in again below.
    }
  }
  await page.goto("/studio");
  await page.waitForURL(/\/(setup|sign-in|studio)/);
  if (page.url().endsWith("/setup")) {
    await page.getByLabel("Your name").fill(owner.name);
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel("Password").fill(owner.password);
    await page.getByRole("button", { name: "Create owner account" }).click();
  } else if (/\/sign-in/.test(page.url())) {
    // Better Auth rate-limits sign-in (a few per 10 s); specs sign in back to back,
    // so wait out the window and retry instead of weakening the limit.
    for (let attempt = 0; ; attempt++) {
      await page.getByLabel("Email").fill(owner.email);
      await page.getByLabel("Password").fill(owner.password);
      await page.getByRole("button", { name: "Sign in" }).click();
      const limited = page.getByText("Too many requests");
      const outcome = await Promise.race([
        page.waitForURL(/\/studio$/).then(() => "in" as const),
        limited.waitFor().then(() => "limited" as const),
      ]);
      if (outcome === "in" || attempt >= 3) break;
      await page.waitForTimeout(10_500);
      await page.reload();
    }
  }
  await expect(page).toHaveURL(/\/studio$/);
  mkdirSync("test-results", { recursive: true });
  writeFileSync(
    SESSION_FILE,
    JSON.stringify({ cookies: await page.context().cookies() }),
  );
}

/** Creates a saved persona and returns its editor URL (ending in `?tab=knowledge`). */
export async function createPersona(page: Page, name: string) {
  await page.goto("/personas/new");
  await page.getByLabel("Name", { exact: true }).fill(name);
  // On a CI retry, the failed attempt's persona already has this name, and the editor
  // asks "Another persona is already named …. Save anyway?". Playwright dismisses dialogs
  // by default, which cancelled the save and failed every retry. Accept only that prompt.
  const sameName = async (dialog: Dialog) => {
    if (dialog.message().startsWith("Another persona is already named"))
      await dialog.accept();
    else await dialog.dismiss();
  };
  page.on("dialog", sameName);
  try {
    await page.getByRole("button", { name: "Save persona" }).click();
    await expect(page).toHaveURL(/\/edit\?tab=knowledge$/);
  } finally {
    page.off("dialog", sameName);
  }
  return page.url();
}

/** 006: adds the fake Drive server to the open persona's Tools tab. */
export async function addFakeDriveSource(page: Page) {
  await page.getByRole("button", { name: "Add a tool server" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Fake Drive");
  await page.getByLabel("Server URL").fill(fakeDrive.url);
  await page.getByLabel("Auth header value (optional)").fill(fakeDrive.auth);
  await page.getByRole("button", { name: "Add and test" }).click();
  await expect(
    page.getByText("Server added. Its tools are off until you enable them."),
  ).toBeVisible({ timeout: 20_000 });
}

/** Opens the room side panel on the Room settings tab. */
export async function openRoomSettings(page: Page) {
  const panel = page.getByRole("complementary", { name: "Room panels" });
  if (!(await panel.isVisible().catch(() => false)))
    await page
      .getByRole("button", { name: "Room panels", exact: true })
      .click();
  await expect(panel).toBeVisible();
  await panel.getByRole("tab", { name: "Room settings" }).click();
}

/** Opens the room side panel on the named tab. */
export async function openRoomPanel(
  page: Page,
  tab: "Room run" | "Room settings" | "Schedules" | "Outcome",
) {
  const panel = page.getByRole("complementary", { name: "Room panels" });
  if (!(await panel.isVisible().catch(() => false)))
    await page
      .getByRole("button", { name: "Room panels", exact: true })
      .click();
  await expect(panel).toBeVisible();
  await panel.getByRole("tab", { name: tab }).click();
}

/** Adds the fake MCP server as a tool source on the open editor's Tools tab. */
export async function addFakeToolSource(page: Page) {
  await page.getByRole("button", { name: "Add a tool server" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Fake notes");
  await page.getByLabel("Server URL").fill(fakeMcp.url);
  await page.getByLabel("Auth header value (optional)").fill(fakeMcp.auth);
  await page.getByRole("button", { name: "Add and test" }).click();
  await expect(
    page.getByText("Server added. Its tools are off until you enable them."),
  ).toBeVisible({ timeout: 20_000 });
}
