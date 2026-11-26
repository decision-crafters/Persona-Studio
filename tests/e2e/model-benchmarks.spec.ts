import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

/**
 * 017 T020, T024, T028 (US1–US3; quickstart B1, B3, B8–B10, B14): benchmark models from
 * Settings → Models on the mock provider's benchmark models, compare them, revisit and
 * delete runs, and make a model the default.
 */
async function noSeriousViolations(page: Page, where: string) {
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveTitle(/Persona Studio/);
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(
    overflow,
    `${where} scrolls sideways by ${overflow}px`,
  ).toBeLessThanOrEqual(0);
  const r = await new AxeBuilder({ page }).analyze();
  const bad = r.violations
    .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
    .map((v) => ({ where, id: v.id, nodes: v.nodes.map((n) => n.html) }));
  expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
}

test.describe.configure({ mode: "serial" });

test("benchmark models in Settings, compare, revisit and make one the default", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop runs it",
  );
  // Three benchmarks run in the background on the shared engine; under the full suite's
  // load a run can wait a while for the engine to pick it up.
  test.setTimeout(10 * 60_000);
  await signIn(page);
  await page.goto("/settings");
  const section = page.getByRole("region", { name: "Model benchmarks" });
  await expect(section).toBeVisible();
  // No run in progress: no "… checks done" progress line (it may be absent entirely).
  const idle = () =>
    expect(section.getByText(/checks done/)).toHaveCount(0, {
      timeout: 180_000,
    });
  // A retry starts after a run the first attempt left going: let it finish first.
  await idle();
  await noSeriousViolations(page, "Settings with model benchmarks");

  const runModel = async (modelId: string) => {
    await section.getByLabel("Model to benchmark").selectOption(modelId);
    await section.getByRole("button", { name: "Run benchmark" }).click();
    await expect(
      section.getByRole("rowheader", { name: new RegExp(modelId) }),
    ).toBeVisible({ timeout: 180_000 });
    await idle();
  };

  // US1: two models, side by side.
  await runModel("mock:bench-pass");
  const passRow = section.getByRole("row", { name: /mock:bench-pass/ });
  await expect(passRow).toContainText("8/8");
  await runModel("mock:bench-no-cite");
  const noCiteRow = section.getByRole("row", { name: /mock:bench-no-cite/ });
  await expect(noCiteRow).toContainText("7/8");
  await noCiteRow.getByText(/^Fail/).first().click();
  await expect(noCiteRow).toContainText("replied without a citation");
  await noSeriousViolations(page, "benchmark comparison");
  // FR-010: at 360 px the comparison scrolls inside its own box, never the page.
  await page.setViewportSize({ width: 360, height: 800 });
  await noSeriousViolations(page, "benchmark comparison at 360 px");
  await page.setViewportSize({ width: 1280, height: 800 });

  // US2: the same model again; both runs are in its history; delete one.
  await runModel("mock:bench-pass");
  await passRow.getByRole("button", { name: /History/ }).click();
  const runsList = section.getByRole("list", {
    name: "Benchmark runs for mock:bench-pass",
  });
  // At least this attempt's two runs (a retry also sees the first attempt's runs).
  await expect(runsList.getByRole("listitem").nth(1)).toBeVisible();
  const before = await runsList.getByRole("listitem").count();
  await runsList
    .getByRole("button", { name: /Delete/ })
    .first()
    .click();
  const del = page.getByRole("dialog", { name: "Delete this benchmark run?" });
  await del.getByRole("button", { name: "Delete run" }).click();
  await expect(runsList.getByRole("listitem")).toHaveCount(before - 1);

  // US3: make a passing model the default; a model that failed a core check warns first.
  await passRow.getByRole("button", { name: /Make default/ }).click();
  await expect(
    section.getByText("Default model is now mock:bench-pass."),
  ).toBeVisible();
  await noCiteRow.getByRole("button", { name: /Make default/ }).click();
  const warn = page.getByRole("dialog", {
    name: /Make mock:bench-no-cite the default/,
  });
  await expect(warn).toContainText("Cited answer");
  await warn.getByRole("button", { name: "Cancel" }).click();
  await expect(warn).toBeHidden();
  // Scan only once the dialog has finished animating out of the page.
  await expect(page.locator('[data-slot="dialog-content"]')).toHaveCount(0);
  await noSeriousViolations(page, "benchmark history and default");

  // Leave the shared owner as later specs expect: back to the deployment's default model
  // (every spec signs in as the same owner; a mock benchmark default would answer their chats).
  const defaultSection = page.getByRole("region", {
    name: "Default chat model",
  });
  await defaultSection.getByLabel("Model").selectOption("");
  await defaultSection.getByRole("button", { name: "Save" }).click();
  await expect(defaultSection.getByText("Default model saved.")).toBeVisible();
});
