import { expect, test, type Page } from "@playwright/test";
import { fakeMcp, signIn } from "../e2e/helpers";

/**
 * R12: the README screenshots, taken with the synthetic example personas in `examples/`
 * and the mock model (C-13: no real people, documents or accounts).
 */
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `docs/images/${name}.png` });

async function importExample(page: Page, file: string) {
  await page.goto("/personas/new");
  await page.getByLabel("Persona file").setInputFiles(file);
  await page
    .getByRole("button", { name: "Create persona from this file" })
    .click();
  await expect(page).toHaveURL(/\/edit\?tab=soul$/);
  return page.url();
}

async function openChat(page: Page, editor: string) {
  await page.goto(editor.replace(/\/edit\?tab=\w+$/, ""));
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
}

async function ask(page: Page, text: string) {
  await page.getByRole("textbox", { name: "Message" }).fill(text);
  await page.getByRole("button", { name: "Send message" }).click();
}

test("README screenshots", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  const pip = await importExample(
    page,
    "examples/docs-guide/docs-guide.persona.json",
  );
  const moss = await importExample(
    page,
    "examples/skeptic/skeptic.persona.json",
  );
  const juno = await importExample(
    page,
    "examples/builder/builder.persona.json",
  );

  // 1. The studio: the three example personas.
  await page.goto("/studio");
  await expect(page.getByText("Pip").first()).toBeVisible();
  await shot(page, "studio");

  // 2. A cited answer with its passage open.
  await page.goto(pip.replace("tab=soul", "tab=knowledge"));
  await page
    .getByLabel("Upload knowledge files")
    .setInputFiles("examples/docs-guide/knowledge/lanternfly-help.md");
  await expect(page.getByText(/Ready · \d+ passage/)).toBeVisible({
    timeout: 30_000,
  });
  await openChat(page, pip);
  await ask(page, "How often do notes sync?");
  const chip = page.getByRole("button", { name: /^Citation 1:/ });
  await expect(chip).toBeVisible({ timeout: 20_000 });
  await chip.click();
  await expect(
    page.getByRole("complementary", { name: "Source passage" }),
  ).toBeVisible();
  await shot(page, "cited-answer");

  // 3. An approval card for a read tool (the fake notes server, renamed for the shot).
  await page.goto(juno.replace("tab=soul", "tab=tools"));
  await page.getByRole("button", { name: "Add server" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Project notes");
  await page.getByLabel("Server URL").fill(fakeMcp.url);
  await page.getByLabel("Auth header value (optional)").fill(fakeMcp.auth);
  await page.getByRole("button", { name: "Add and test" }).click();
  await expect(
    page.getByText("Server added. Its tools are off until you enable them."),
  ).toBeVisible({ timeout: 20_000 });
  await page
    .getByLabel("Project notes · lookup_note permission")
    .selectOption("approval");
  await openChat(page, juno);
  await ask(page, 'What does the note titled "Harbor schedule" say?');
  await expect(
    page.getByRole("region", { name: /requests approval: lookup_note/ }),
  ).toBeVisible({ timeout: 20_000 });
  await shot(page, "approval-card");

  // 4. A memory proposal from a stated preference.
  await openChat(page, moss);
  await ask(page, "I prefer three contrasting options.");
  await expect(
    page.getByRole("region", { name: /^Memory proposal from / }),
  ).toBeVisible({ timeout: 20_000 });
  await shot(page, "memory-proposal");
});
