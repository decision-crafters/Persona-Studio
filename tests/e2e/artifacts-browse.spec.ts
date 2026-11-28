import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createPersona, signIn } from "./helpers";

test.describe.configure({ mode: "serial" });
test.use({ contextOptions: { reducedMotion: "reduce" } });

async function serious(page: Page, where: string) {
  await page.waitForLoadState("networkidle");
  const result = await new AxeBuilder({ page }).analyze();
  const bad = result.violations
    .filter((item) => ["serious", "critical"].includes(item.impact ?? ""))
    .map((item) => ({ where, id: item.id, impact: item.impact }));
  expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
}

/** 011 T013: browse, filter, reload, and a citation that survives source removal (A1, A2). */
test("browse artifacts and keep a removed citation", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "keyboard pass on desktop");
  const suffix = `${testInfo.project.name}-${Date.now()}`;
  await signIn(page);
  const adaEditor = await createPersona(page, `Ada Artifacts ${suffix}`);
  await page
    .getByLabel("Upload knowledge files")
    .setInputFiles("tests/fixtures/lighthouse.txt");
  await expect(page.getByText(/Ready · \d+ passages?/)).toBeVisible({
    timeout: 30_000,
  });
  await createPersona(page, `Bea Artifacts ${suffix}`);

  await page.goto("/artifacts");
  await expect(
    page.getByRole("heading", { name: "Artifacts", exact: true }),
  ).toBeVisible();
  await serious(page, "artifacts empty or list");

  await page.getByRole("button", { name: "New note" }).click();
  await page.locator("#note-persona").selectOption({
    label: `Ada Artifacts ${suffix}`,
  });
  await page.locator("#note-title").fill("Field notes");
  await page.locator("#note-body").fill("The lamp was relit in the note.");
  await expect(
    page.locator("#note-source option", { hasText: "lighthouse.txt" }),
  ).toBeAttached();
  await page.locator("#note-source").selectOption({ label: "lighthouse.txt" });
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByRole("link", { name: "Field notes" })).toBeVisible();

  await page.getByRole("button", { name: "Upload file" }).click();
  await page.locator("#upload-persona").selectOption({
    label: `Bea Artifacts ${suffix}`,
  });
  await page.locator("#upload-title").fill("Scan");
  await page
    .locator("#upload-file")
    .setInputFiles("tests/fixtures/synthetic.pdf");
  await page.getByRole("button", { name: "Save to Artifacts" }).click();
  await expect(page.getByRole("link", { name: "Scan" })).toBeVisible();

  await page
    .locator("#artifact-persona-filter")
    .selectOption({ label: `Ada Artifacts ${suffix}` });
  await page
    .locator("#artifact-type-filter")
    .selectOption({ label: "Markdown" });
  // 015 US5: filters apply on change; there is no Apply button.
  await expect(page.getByRole("button", { name: "Apply filters" })).toHaveCount(
    0,
  );
  await expect(page.getByRole("link", { name: "Field notes" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Scan" })).toHaveCount(0);
  await page.keyboard.press("Tab");

  await page.getByRole("link", { name: "Field notes" }).click();
  await expect(page).toHaveURL(/\/artifacts\//);
  await expect(page.getByText("Active")).toBeVisible();
  await expect(page.locator("mark")).toContainText("lamp");
  const url = page.url();
  await page.reload();
  await expect(page).toHaveURL(url);
  await serious(page, "artifact detail");

  await page.goto(adaEditor);
  await page.getByRole("button", { name: "Remove lighthouse.txt" }).click();
  // Wait for the removal to finish: leaving the page at once can cancel the action.
  await expect(
    page.getByRole("button", { name: "Remove lighthouse.txt" }),
  ).toHaveCount(0);
  await page.goto(url);
  await expect(page.getByText("Removed")).toBeVisible();
  await expect(page.locator("mark")).toContainText("lamp");
});
