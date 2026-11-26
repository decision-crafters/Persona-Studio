import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { signIn } from "./helpers";

/**
 * T038 (quickstart V2–V5): setup → quick create → upload → Ready → ask → chip → passage.
 * Runs against a fresh PGlite database with AI_PROVIDER=mock and inline ingestion.
 */
test.describe.configure({ mode: "serial" });

test("grounded chat end to end", async ({ page }, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  // First-run setup creates the owner when this spec runs first; otherwise sign in
  // (signIn handles both, and asserts we land in the studio).
  await signIn(page);
  await expect(page).toHaveURL(/\/studio$/);

  // Quick create.
  await page.goto("/personas/new");
  await page.getByLabel("Name", { exact: true }).fill("Lighthouse Keeper");
  await page.getByRole("button", { name: "Save persona" }).click();
  await expect(page).toHaveURL(/\/edit\?tab=knowledge$/);

  // Upload → Ready.
  await page
    .getByLabel("Upload knowledge files")
    .setInputFiles("tests/fixtures/lighthouse.txt");
  await expect(page.getByText(/Ready · \d+ passages?/)).toBeVisible({
    timeout: 30_000,
  });

  // Ask → cited answer.
  const personaUrl = page.url().replace(/\/edit\?tab=knowledge$/, "");
  await page.goto(personaUrl);
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await page
    .getByRole("textbox", { name: "Message" })
    .fill("When was the lamp relit?");
  await page.getByRole("button", { name: "Send message" }).click();
  const chip = page.getByRole("button", { name: /^Citation 1:/ });
  await expect(chip).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Searched 1 source/)).toBeVisible();
  // Token counts the provider reported (the mock reports 1 in, 1 out), in the
  // reply's Details: hidden until the owner opens it (015 US4, #193).
  const usage = page.getByTestId("message-usage");
  await expect(usage).toBeHidden();
  await page.getByText("Details", { exact: true }).last().click();
  await expect(usage).toBeVisible();
  await expect(usage).toHaveText("1 in · 1 out tokens");

  // Chip → highlighted passage, then the whole document.
  await chip.click();
  const panel = page.getByRole("complementary", { name: "Source passage" });
  await expect(panel.locator("mark").first()).toContainText("1923");
  await panel.getByRole("button", { name: "View whole document" }).click();
  await expect(
    panel.getByRole("region", { name: /Whole document/ }).locator("mark"),
  ).toContainText("1923");

  // The conversation reloads from its URL.
  const chatUrl = page.url();
  await page.goto(chatUrl);
  await expect(
    page.getByRole("button", { name: /^Citation 1:/ }),
  ).toBeVisible();

  const a11y = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(
    a11y.violations.filter((v) =>
      ["serious", "critical"].includes(v.impact ?? ""),
    ),
  ).toEqual([]);
});
