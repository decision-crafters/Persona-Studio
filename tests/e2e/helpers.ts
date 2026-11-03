import { expect, type Page } from "@playwright/test";

/** Shared e2e helpers. Every spec shares one database and one owner (playwright.config.ts). */
export const owner = {
  name: "E2E Owner",
  email: "owner@example.test",
  password: "correct-horse-battery-staple",
};

/** The fake MCP server Playwright starts next to the app (tests/fake-mcp/server.ts). */
export const fakeMcp = {
  url: `http://127.0.0.1:${process.env.E2E_FAKE_MCP_PORT ?? 4110}/mcp`,
  auth: "Bearer e2e-tool-token",
};

/** Works whether or not another spec already created the owner on this database. */
export async function signIn(page: Page) {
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
}

/** Creates a saved persona and returns its editor URL (ending in `?tab=knowledge`). */
export async function createPersona(page: Page, name: string) {
  await page.goto("/personas/new");
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Save persona" }).click();
  await expect(page).toHaveURL(/\/edit\?tab=knowledge$/);
  return page.url();
}

/** Adds the fake MCP server as a tool source on the open editor's Tools tab. */
export async function addFakeToolSource(page: Page) {
  await page.getByRole("button", { name: "Add server" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Fake notes");
  await page.getByLabel("Server URL").fill(fakeMcp.url);
  await page.getByLabel("Auth header value (optional)").fill(fakeMcp.auth);
  await page.getByRole("button", { name: "Add and test" }).click();
  await expect(
    page.getByText("Server added. Its tools are off until you enable them."),
  ).toBeVisible({ timeout: 20_000 });
}
