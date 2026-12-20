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
  await expect(read.locator("option")).toHaveText(["Asks first", "Off"]);
  // R11 (after the 009 review passed): write and unknown tools start off and can be
  // enabled at needs-approval; never automatic.
  await expect(write).toBeEnabled();
  await expect(write).toHaveValue("off");
  await expect(write.locator("option")).toHaveText(["Asks first", "Off"]);
  await expect(
    source.getByText("Unknown · treated as can change data"),
  ).toBeVisible();
  await expect(source.getByText(/Can change data in Fake notes/)).toBeVisible();

  await read.selectOption("approval");
  await write.selectOption("approval");
  await page.reload();
  await expect(
    page.getByLabel("Fake notes · lookup_note permission"),
  ).toHaveValue("approval");
  await expect(
    page.getByLabel("Fake notes · create_note permission"),
  ).toHaveValue("approval");

  // The secret never reaches the page again.
  expect(await page.content()).not.toContain(fakeMcp.auth.split(" ")[1]);

  const a11y = await new AxeBuilder({ page }).analyze();
  expect(
    a11y.violations.filter((v) =>
      ["serious", "critical"].includes(v.impact ?? ""),
    ),
  ).toEqual([]);
});
