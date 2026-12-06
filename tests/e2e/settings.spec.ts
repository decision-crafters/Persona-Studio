import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { createPersona, signIn } from "./helpers";

/**
 * 001 R6 (T105–T108; FR-030, FR-031, FR-025): the Settings page shows whether provider
 * keys are set (never values), saves the default chat model, links each persona's model;
 * a persona can choose its own model; Rooms and Soul evolution stay hidden.
 */
test("settings: provider status, default model, persona model, hidden later phases", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  const editor = await createPersona(page, "Settings Wren");
  const personaId = editor.split("/personas/")[1].split("/")[0];

  await page.goto("/settings");
  const providers = page.getByRole("region", { name: "Model providers" });
  await expect(
    providers.getByText("Ollama Cloud", { exact: true }).first(),
  ).toBeVisible();
  // 015 US4 (#193): env-var names only in the closed self-hosting details.
  await expect(providers.getByText("OLLAMA_API_KEY")).toBeHidden();
  await providers.getByText("Details for self-hosting").click();
  await expect(providers.getByText("OLLAMA_API_KEY")).toBeVisible();
  await expect(providers.getByText("Not set").first()).toBeVisible();
  // Secrets the e2e server has are never on the page.
  const html = await page.content();
  for (const secret of [
    process.env.BETTER_AUTH_SECRET ?? "e2e-only-secret-not-for-production-0000",
    "MDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDA=",
  ])
    expect(html).not.toContain(secret);

  const model = page.getByRole("region", { name: "Default chat model" });
  await model.getByLabel("Model").selectOption("");
  await model.getByRole("button", { name: "Save" }).click();
  await expect(model.getByText("Default model saved.")).toBeVisible();

  // 019 T025: email isn't available here, so there is nothing to send.
  const account = page.getByRole("region", { name: "Account" });
  await expect(
    account.getByText("Not available for this studio", { exact: false }),
  ).toBeVisible();
  await expect(
    account.getByRole("button", { name: "Send a test message" }),
  ).toHaveCount(0);
  // Tool approvals: read-only counts. Other specs share this database, so it may have calls.
  const approvals = page.getByRole("region", { name: "Tool approvals" });
  await expect(approvals).toContainText(
    "This only counts; it changes nothing.",
  );
  await expect(approvals).toContainText(
    /No tool calls in the last 30 days\.|repeat reads?/,
  );
  await account.getByRole("button", { name: "Sign out" }).focus();
  await expect(account.getByRole("button", { name: "Sign out" })).toBeFocused();
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 360, height: 800 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
  await page.setViewportSize(size);

  const personas = page.getByRole("region", { name: "Personas" });
  await expect(personas.getByText("Settings Wren")).toBeVisible();
  await expect(
    personas.getByText("Model: workspace default").first(),
  ).toBeVisible();

  // Serious and critical (T111): the contrast issues found in PR 1 are fixed.
  const a11y = await new AxeBuilder({ page }).analyze();
  expect(
    a11y.violations.filter((v) =>
      ["serious", "critical"].includes(v.impact ?? ""),
    ),
  ).toEqual([]);

  // A persona's own model (T107).
  await page.goto(`/personas/${personaId}/edit?tab=soul`);
  await expect(page.getByLabel("Chat model")).toHaveValue("");

  // Later phases are hidden (T108).
  const nav = page.getByRole("complementary", { name: "Studio navigation" });
  await expect(nav.getByRole("link", { name: /Rooms/ })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: /Soul evolution/ })).toHaveCount(
    0,
  );
});
