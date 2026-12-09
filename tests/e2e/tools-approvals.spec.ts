import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { addFakeToolSource, createPersona, signIn } from "./helpers";

/**
 * T074 (quickstart V11; R3 rules, roadmap C-11): every tool call shows an approval card
 * naming the requesting persona, the tool, its source and the arguments. Decline runs
 * nothing; approve runs once and cites the result; a failing tool shows its error.
 * The composer is locked while a card waits, and decisions survive a reload.
 */
test.describe.configure({ mode: "serial" });

const NAME = "Approval Keeper";
const card = (page: Page) =>
  page.getByRole("region", {
    name: `${NAME} requests approval: lookup_note · Fake notes`,
  });

async function ask(page: Page, text: string) {
  await page.getByRole("textbox", { name: "Message" }).fill(text);
  await page.getByRole("button", { name: "Send message" }).click();
}

test("approve, decline and a tool error", async ({ page }, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  const editor = await createPersona(page, NAME);
  await page.goto(editor.replace("tab=knowledge", "tab=tools"));
  await addFakeToolSource(page);
  await page
    .getByLabel("Fake notes · lookup_note permission")
    .selectOption("approval");
  await expect(
    page.getByLabel("Fake notes · lookup_note permission"),
  ).toHaveValue("approval");

  await page.goto(editor.replace(/\/edit\?tab=knowledge$/, ""));
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  const chatUrl = page.url();

  // 1. The card names who is asking and exactly what it wants to do; nothing runs yet.
  await ask(page, 'What does the note titled "Harbor schedule" say?');
  await expect(card(page)).toBeVisible({ timeout: 20_000 });
  await expect(card(page)).toContainText(
    `${NAME} wants to use lookup_note from Fake notes`,
  );
  await expect(card(page)).toContainText("Harbor schedule");
  await expect(card(page)).toContainText("Nothing runs until you approve.");
  await expect(page.getByRole("textbox", { name: "Message" })).toBeDisabled();
  await expect(page.getByText("Waiting for your approval.")).toBeVisible();

  // 2. Decline: nothing runs, the persona acknowledges, the composer unlocks.
  await card(page).getByRole("button", { name: "Decline" }).click();
  await expect(page.getByText(/Declined by you .* nothing ran/)).toBeVisible({
    timeout: 20_000,
  });
  await expect(
    page.getByText("All right, I won't look that up."),
  ).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Message" })).toBeEnabled();

  // 3. Approve: runs once, the result is cited as [T1] and opens in the panel.
  await ask(page, 'What does the note titled "Harbor schedule" say?');
  await expect(card(page)).toBeVisible({ timeout: 20_000 });
  // The question's time doesn't move when the card is approved (010 live check).
  // 015 US5: the owner's name is shown once; the time sits beside it.
  const askedAt = page.locator(".human-message .message-name time").last();
  const before = await askedAt.getAttribute("datetime");
  await card(page)
    .getByRole("button", { name: "Approve", exact: true })
    .click();
  await expect(page.getByText(/Approved by you .* completed/)).toBeVisible({
    timeout: 20_000,
  });
  expect(await askedAt.getAttribute("datetime")).toBe(before);
  const chip = page.getByRole("button", {
    name: "Citation T1: lookup_note · Fake notes, Tool result",
  });
  await expect(chip).toBeVisible();
  await chip.click();
  await expect(
    page.getByRole("complementary", { name: "Source passage" }),
  ).toContainText("07:40");
  await page.getByRole("button", { name: "Close context" }).click();

  // 4. A tool error is shown on the card and in the reply.
  await ask(page, 'What does the note titled "Broken note" say?');
  await expect(card(page)).toBeVisible({ timeout: 20_000 });
  await card(page)
    .getByRole("button", { name: "Approve", exact: true })
    .click();
  await expect(page.getByText(/failed: Notes service is down\./)).toBeVisible({
    timeout: 20_000,
  });
  await expect(
    page.getByText("The notes tool failed, so I can't check that right now."),
  ).toBeVisible();

  // 5. Decisions are restored from the server.
  await page.goto(chatUrl);
  await expect(page.getByText(/Declined by you .* nothing ran/)).toBeVisible();
  await expect(page.getByText(/Approved by you .* completed/)).toBeVisible();
  await expect(page.getByText(/failed: Notes service is down\./)).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Message" })).toBeEnabled();

  const a11y = await new AxeBuilder({ page }).analyze();
  expect(
    a11y.violations.filter((v) =>
      ["serious", "critical"].includes(v.impact ?? ""),
    ),
  ).toEqual([]);
});
