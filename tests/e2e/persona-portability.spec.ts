import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

/**
 * 001 R5 (quickstart V2, V13; US5, FR-001, FR-002, FR-005, FR-006): quick create by name,
 * export without memory or credentials, delete with the name typed, and re-import a file
 * through the review step.
 */
test("quick create, export, versions, delete and re-import", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  // The database is shared across a retry: a name the first attempt created would match
  // twice, so each attempt gets its own names.
  const tag = Math.random().toString(36).slice(2, 7);
  const wren = `Portable Wren ${tag}`;
  const ash = `Portable Ash ${tag}`;

  // V2: quick create by name only.
  await page.goto("/studio");
  for (const name of [wren, ash]) {
    await page
      .getByRole("button", { name: "Quick create", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill(name);
    await dialog.getByRole("button", { name: "Create" }).click();
    await page.waitForURL(/\/personas\/[^/]+\/edit\?tab=knowledge/);
    await page.goto("/studio");
  }

  // Edit Wren once so the Versions tab has two entries.
  const wrenHref = await page
    .getByRole("link", { name: `Edit ${wren}`, exact: true })
    .getAttribute("href");
  const wrenId = wrenHref!.split("/personas/")[1].split("/")[0];
  await page.goto(`/personas/${wrenId}/edit?tab=soul`);
  await page.locator("#persona-role").fill("Harbor archivist");
  await page.getByRole("button", { name: "Save persona" }).click();
  await page.waitForURL(/\/studio/);
  await page.goto(`/personas/${wrenId}/edit?tab=versions`);
  const versions = page.getByRole("list", { name: "Saved versions" });
  await expect(versions.getByRole("listitem")).toHaveCount(2);
  await expect(versions.getByRole("listitem").first()).toContainText(
    "Identity",
  );

  // V13: export (no memory, no credentials).
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export persona file" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(
    `portable-wren-${tag}.persona.json`,
  );
  const exported = await readFile((await download.path())!, "utf8");
  expect(JSON.parse(exported).persona.identity).toBe("Harbor archivist");
  expect(JSON.parse(exported)).not.toHaveProperty("memories");
  expect(exported).not.toMatch(/ciphertext|token|secret/i);

  // Delete Ash: the button stays disabled until the name is typed exactly.
  await page.goto("/studio");
  const ashHref = await page
    .getByRole("link", { name: `Edit ${ash}`, exact: true })
    .getAttribute("href");
  const ashId = ashHref!.split("/personas/")[1].split("/")[0];
  await page.goto(`/personas/${ashId}/edit?tab=soul`);
  await page
    .getByRole("region", { name: "Danger zone" })
    .getByRole("button", { name: "Delete persona" })
    .click();
  const confirm = page.getByRole("dialog");
  const del = confirm.getByRole("button", { name: "Delete permanently" });
  await confirm.getByLabel(`Type ${ash} to confirm`).fill(ash.toLowerCase());
  await expect(del).toBeDisabled();
  await confirm.getByLabel(`Type ${ash} to confirm`).fill(ash);
  await del.click();
  await page.waitForURL(/\/studio/);
  await expect(
    page.getByRole("link", { name: `Edit ${ash}`, exact: true }),
  ).toHaveCount(0);

  // Re-import the exported file as a new persona, through the review.
  await page.goto("/personas/new");
  const withMemory = JSON.stringify({
    ...JSON.parse(exported),
    persona: { ...JSON.parse(exported).persona, name: "Portable Copy" },
    memories: ["Should not be imported"],
  });
  const review = page.getByRole("region", { name: "Import review" });
  // A file set before the page hydrates fires no change handler, and no review appears:
  // set it again until the review shows (the preview has no side effects).
  await expect(async () => {
    await page.getByLabel("Persona file").setInputFiles({
      name: "portable-copy.persona.json",
      mimeType: "application/json",
      buffer: Buffer.from(withMemory),
    });
    await expect(
      review.getByRole("list", { name: "Imported fields" }),
    ).toContainText("Identity", { timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
  await expect(
    review.getByRole("list", { name: "Unsupported fields" }),
  ).toContainText("memories");
  const a11y = await new AxeBuilder({ page }).analyze();
  expect(
    a11y.violations.filter((v) =>
      ["serious", "critical"].includes(v.impact ?? ""),
    ),
  ).toEqual([]);
  await review
    .getByRole("button", { name: "Create persona from this file" })
    .click();
  await page.waitForURL(/\/personas\/[^/]+\/edit\?tab=soul/);
  await expect(page.locator("#persona-role")).toHaveValue("Harbor archivist");
});
