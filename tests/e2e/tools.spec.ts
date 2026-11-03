import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { addFakeToolSource, createPersona, fakeMcp, signIn } from "./helpers";

/**
 * T082 (quickstart V10, R3 rules from spec clarification 2026-11-03): connect the fake
 * MCP server; the read tool can be set to "Needs approval" but never "Automatic"; the
 * unannotated write tool is locked off; the credential is never shown again.
 */
test("tool sources: connect, classify, lock write tools, mask the credential", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  const editor = await createPersona(page, "Tool Keeper");
  await page.goto(editor.replace("tab=knowledge", "tab=tools"));

  await addFakeToolSource(page);
  const source = page.getByRole("region", { name: "Tool source Fake notes" });
  await expect(source.getByText("Connected")).toBeVisible();
  await expect(source.getByText("Authorization: ••••••••")).toBeVisible();

  const read = source.getByLabel("Fake notes · lookup_note permission");
  const write = source.getByLabel("Fake notes · create_note permission");
  await expect(read).toHaveValue("off");
  await expect(read.locator("option")).toHaveText(["Needs approval", "Off"]);
  await expect(write).toBeDisabled();
  await expect(write.locator("option")).toHaveText(["Off"]);
  await expect(source.getByText("Unknown · treated as write")).toBeVisible();

  await read.selectOption("approval");
  await page.reload();
  await expect(
    page.getByLabel("Fake notes · lookup_note permission"),
  ).toHaveValue("approval");

  // The secret never reaches the page again.
  expect(await page.content()).not.toContain(fakeMcp.auth.split(" ")[1]);

  const a11y = await new AxeBuilder({ page }).analyze();
  expect(a11y.violations.filter((v) => v.impact === "critical")).toEqual([]);
});
