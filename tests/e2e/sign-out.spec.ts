import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

/**
 * 001 FR-029 follow-up: the owner can sign out from the Account details dialog and from
 * Settings. Signing out ends the session on the server, so an old session cookie no
 * longer opens the studio. (There is no sign-up: one owner per deployment, by design.)
 */
test.describe.configure({ mode: "serial" });

async function noSeriousViolations(page: Page, where: string) {
  // Let refreshes and streams finish first: Next.js streams page metadata, and axe once
  // caught a page mid-refresh with no <title> (document-title, CI on #209, #210, #215).
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveTitle(/Persona Studio/);
  const r = await new AxeBuilder({ page }).analyze();
  const bad = r.violations
    .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
    .map((v) => ({ where, id: v.id, nodes: v.nodes.map((n) => n.html) }));
  expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
}

test("sign out from Account details ends the session on the server", async ({
  page,
  browser,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  const oldCookies = await page.context().cookies();

  await page.getByRole("button", { name: "Account details" }).click();
  const dialog = page.getByRole("dialog", { name: "Your personal studio" });
  await expect(dialog).toBeVisible();
  await noSeriousViolations(page, "account dialog");
  await dialog.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);

  // The studio stays closed in this browser…
  await page.goto("/studio");
  await expect(page).toHaveURL(/\/sign-in$/);

  // …and the old session cookie no longer works anywhere.
  const other = await browser.newContext();
  await other.addCookies(oldCookies);
  const stale = await other.newPage();
  await stale.goto("/studio");
  await expect(stale).toHaveURL(/\/sign-in$/);
  await other.close();
});

test("sign out from Settings", async ({ page }, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  await page.goto("/settings");
  const account = page.getByRole("region", { name: "Account" });
  await expect(account).toContainText("This studio has one owner.");
  // Wait for Settings to finish loading: while it loads, the model section's Save and
  // "Test this model" are disabled but focusable, and axe flags their dimmed contrast
  // (CI run 43653059767). settings.spec.ts waits the same way before its axe check.
  await expect(
    page
      .getByRole("region", { name: "Default chat model" })
      .getByRole("button", { name: "Save" }),
  ).toBeEnabled();
  await noSeriousViolations(page, "settings account");
  await account.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("sign out still lands on sign-in when the session already ended elsewhere", async ({
  page,
  browser,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  await page.getByRole("button", { name: "Account details" }).click();
  const dialog = page.getByRole("dialog", { name: "Your personal studio" });
  await expect(dialog).toBeVisible();

  // End the same session from another browser first.
  const other = await browser.newContext();
  await other.addCookies(await page.context().cookies());
  const second = await other.newPage();
  await second.goto("/settings");
  await second
    .getByRole("region", { name: "Account" })
    .getByRole("button", { name: "Sign out" })
    .click();
  await expect(second).toHaveURL(/\/sign-in$/);
  await other.close();

  // This tab still shows the studio with a stale session; Sign out must not strand it.
  await dialog.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
});
