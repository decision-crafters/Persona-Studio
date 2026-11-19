import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createPersona, fakeResearch, signIn } from "./helpers";

/**
 * 007 T034 (PR4, part 1): the research pages up to the run grant gate. While the owner's
 * Q14 review of the run grant (#133) isn't recorded, a run that needs the grant is refused
 * with a clear message; the full run (steps, brief, citations) is added when the gate opens.
 */
async function noSeriousViolations(page: Page, where: string) {
  const r = await new AxeBuilder({ page }).analyze();
  expect(
    r.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => ({ where, id: v.id })),
  ).toEqual([]);
}

test("research: connect hint, consent wording, and the grant gate", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  const editor = await createPersona(page, "Research Scout");
  const personaId = /personas\/([0-9a-f-]{36})/.exec(editor)![1];

  // The chat header links to research; without a search tool, the page says what to do.
  await page.goto(editor.replace(/\/edit\?tab=knowledge$/, ""));
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await page.getByRole("link", { name: "Research", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/personas/${personaId}/research$`));
  await expect(
    page.getByRole("heading", { name: "Connect a search tool first" }),
  ).toBeVisible();
  await noSeriousViolations(page, "research without a tool");

  // Add the fake search server and turn on web_search (it needs the run grant).
  await page.goto(editor.replace("tab=knowledge", "tab=tools"));
  await page.getByRole("button", { name: "Add server" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Fake search");
  await page.getByLabel("Server URL").fill(fakeResearch.url);
  await page.getByLabel("Auth header value (optional)").fill(fakeResearch.auth);
  await page.getByRole("button", { name: "Add and test" }).click();
  await expect(
    page.getByText("Server added. Its tools are off until you enable them."),
  ).toBeVisible({ timeout: 20_000 });
  await page
    .getByLabel("Fake search · web_search permission")
    .selectOption("approval");
  await expect(
    page.getByLabel("Fake search · web_search permission"),
  ).toHaveValue("approval");

  await page.goto(`/personas/${personaId}/research`);
  const form = page.getByRole("form", {
    name: "Ask Research Scout to research",
  });
  await expect(form).toBeVisible();
  await form
    .getByLabel("Question")
    .fill("When was the lamp at Cape Wren relit?");
  await form
    .getByLabel("Search tool")
    .selectOption({ label: "web_search · Fake search" });
  const consent = form.getByLabel(
    "Allow up to 5 calls to web_search in this run. It doesn't change the tool's saved setting.",
  );
  const startButton = form.getByRole("button", { name: "Start research" });
  await expect(startButton).toBeDisabled();
  await consent.check();
  await expect(startButton).toBeEnabled();
  // The button fades in from its disabled style; check contrast once it has settled.
  await expect(startButton).toHaveCSS("opacity", "1");
  await noSeriousViolations(page, "research start form");

  // The grant gate is off until the owner's Q14 review: the run is refused, clearly.
  await startButton.click();
  await expect(form.getByRole("alert")).toContainText(
    "Research runs with a search grant aren't available yet.",
  );
});
