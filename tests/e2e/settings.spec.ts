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
