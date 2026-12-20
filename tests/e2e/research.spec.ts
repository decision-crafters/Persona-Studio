import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createPersona, fakeResearch, signIn } from "./helpers";

/**
 * 007 T034: the research pages and a run, end to end on the production build with the mock
 * model and the fake search server: the connect hint, the run grant's consent wording, a
 * run that searches, records its steps and finishes with a brief, and reopening it.
 */
async function noSeriousViolations(page: Page, where: string) {
  const r = await new AxeBuilder({ page }).analyze();
  expect(
    r.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => ({ where, id: v.id })),
  ).toEqual([]);
}

test("research: connect hint, consent, and a run from start to finish", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  // A whole run (search, three page reads, the brief) runs in the background.
  test.setTimeout(180_000);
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
  await page.getByRole("button", { name: "Add a tool server" }).click();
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
    .selectOption({ label: "Web search · Fake search (web search)" });
  const consent = form.getByLabel(
    "Allow up to 5 calls to web_search in this run. It doesn't change the tool's saved setting.",
  );
  const startButton = form.getByRole("button", { name: "Start research" });
  await expect(startButton).toBeDisabled();
  // 015 US5 (#194, R23): a disabled Start says what's missing.
  await expect(startButton).toHaveAccessibleDescription(
    "Tick the box to allow the search tool for this run.",
  );
  await consent.check();
  await expect(startButton).toBeEnabled();
  await expect(
    form.getByText("Tick the box to allow the search tool for this run."),
  ).toHaveCount(0);
  // The button fades in from its disabled style; check contrast once it has settled.
  await expect(startButton).toHaveCSS("opacity", "1");
  await noSeriousViolations(page, "research start form");

  // The run grant is reviewed (#133, #135): the run starts and runs in the background.
  await startButton.click();
  await expect(page).toHaveURL(
    new RegExp(`/personas/${personaId}/research/[0-9a-f-]{36}$`),
    { timeout: 20_000 },
  );
  const runUrl = page.url();
  await expect(
    page.getByRole("heading", {
      name: "When was the lamp at Cape Wren relit?",
    }),
  ).toBeVisible();
  const steps = page.getByRole("list", { name: "Research steps" });
  await expect(steps).toContainText(
    'Searched for "When was the lamp at Cape Wren relit?" (3 results)',
    { timeout: 60_000 },
  );
  // The production build never uses the test page fetcher, so the fixture pages are
  // skipped with a reason; the grounded brief and its citations are covered by the
  // integration and workflow tests.
  await expect(page.getByText("Complete", { exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect(
    steps.getByRole("listitem").filter({ hasText: "Skipped" }),
  ).toHaveCount(3);
  await expect(page.getByText("searches 1 of 5")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Brief" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Stop" })).toHaveCount(0);
  await noSeriousViolations(page, "finished research run");

  // 011 US4: saving the brief is explicit, and a second click opens the same artifact.
  await page.getByRole("button", { name: "Save to Artifacts" }).click();
  const openArtifact = page.getByRole("button", { name: "Open in Artifacts" });
  await expect(openArtifact).toBeVisible();
  await openArtifact.click();
  await expect(page).toHaveURL(/\/artifacts\/[0-9a-f-]{36}$/);
  const artifactUrl = page.url();
  await expect(page.locator("h1.text-2xl")).toHaveText(
    "When was the lamp at Cape Wren relit?",
  );

  // Reopening the run's address shows the same run (V5).
  await page.goto(runUrl);
  await expect(page.getByText("Complete", { exact: true })).toBeVisible();
  await expect(steps.getByRole("listitem")).toHaveCount(4);

  // The research page lists the run (US3); deleting it needs a confirmation (V10).
  await page.goto(`/personas/${personaId}/research`);
  const list = page.getByRole("list", { name: "Research runs" });
  const item = list
    .getByRole("listitem")
    .filter({ hasText: "When was the lamp at Cape Wren relit?" });
  await expect(item).toHaveCount(1);
  await expect(item).toContainText("Complete");
  // 015 US5 (#194, R17): Delete sits in the row's own last column, so the buttons line
  // up whatever the question's length.
  await expect(item).toHaveCSS("display", "grid");
  expect(
    await item.evaluate((li) =>
      li.lastElementChild?.getAttribute("aria-label")?.startsWith("Delete:"),
    ),
  ).toBe(true);
  await noSeriousViolations(page, "research list");
  await item
    .getByRole("button", {
      name: "Delete: When was the lamp at Cape Wren relit?",
    })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Delete this research run?");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(item).toHaveCount(1);
  await item
    .getByRole("button", {
      name: "Delete: When was the lamp at Cape Wren relit?",
    })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await expect(page.getByText("Research run deleted.")).toBeVisible();
  await expect(page.getByText("No research yet.")).toBeVisible();
  // The deleted run's address no longer opens (the streamed page renders not-found).
  await page.goto(runUrl);
  await expect(page.getByText("This page could not be found.")).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "When was the lamp at Cape Wren relit?",
    }),
  ).toHaveCount(0);
  // Deleting the run keeps the saved brief (011, 2026-11-21).
  await page.goto(artifactUrl);
  await expect(page.locator("h1.text-2xl")).toHaveText(
    "When was the lamp at Cape Wren relit?",
  );

  // V11 (T073): a source finder, granted for the run. The fake deep_research report names
  // two pages, a private address and an http: one; only the two pages are suggested.
  await page.goto(editor.replace("tab=knowledge", "tab=tools"));
  await page
    .getByLabel("Fake search · deep_research permission")
    .selectOption("approval");
  await expect(
    page.getByLabel("Fake search · deep_research permission"),
  ).toHaveValue("approval");
  await page.goto(`/personas/${personaId}/research`);
  const form2 = page.getByRole("form", {
    name: "Ask Research Scout to research",
  });
  await form2
    .getByLabel("Question")
    .fill("When was the lamp at Cape Wren relit?");
  await form2
    .getByLabel("Search tool")
    .selectOption({ label: "Web search · Fake search (web search)" });
  await form2
    .getByLabel("Source finder (optional)")
    .selectOption({ label: "Deep research · Fake search" });
  await form2
    .getByLabel(
      "Allow up to 5 calls to web_search in this run. It doesn't change the tool's saved setting.",
    )
    .check();
  const start2 = form2.getByRole("button", { name: "Start research" });
  await expect(start2).toBeDisabled();
  await form2
    .getByLabel(
      "Allow one call to deep_research in this run. Only the page addresses it suggests are used. It doesn't change the tool's saved setting.",
    )
    .check();
  await expect(start2).toBeEnabled();
  await expect(start2).toHaveCSS("opacity", "1");
  await noSeriousViolations(page, "research start form with a source finder");
  await start2.click();
  await expect(page).toHaveURL(
    new RegExp(`/personas/${personaId}/research/[0-9a-f-]{36}$`),
    { timeout: 20_000 },
  );
  await expect(page.getByText("Complete", { exact: true })).toBeVisible({
    timeout: 60_000,
  });
  const steps2 = page.getByRole("list", { name: "Research steps" });
  await expect(steps2.getByRole("listitem").first()).toHaveText(
    "deep_research suggested 2 pages",
  );
  // The report's text never shows, and the private and http: addresses were dropped.
  await expect(page.getByText("Report on")).toHaveCount(0);
  await expect(steps2).not.toContainText("10.0.0.5");
  await expect(steps2).not.toContainText("http://example.org");
});
