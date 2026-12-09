import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { addFakeToolSource, createPersona, signIn } from "./helpers";

/**
 * 027 T037 (US1, US5; FR-002, FR-015, FR-016, FR-022): the card's third choice, "Allowed in
 * this session" with its counts, Stop allowing and End session, by keyboard, announced, and
 * free of serious or critical axe violations at desktop and 360 px. While the gate is false
 * (until the owner's review), the card offers no grant and no list shows; the full flow runs
 * once PR4 opens the gate.
 */
const gateOn = /^export const SESSION_READ_GRANT_REVIEWED = true;$/m.test(
  readFileSync("lib/server/mcp/policy.ts", "utf8"),
);

async function clean(page: Page, where: string) {
  await page.waitForLoadState("networkidle");
  await expect
    .poll(
      async () =>
        (await new AxeBuilder({ page }).analyze()).violations
          .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
          .map((v) => `${where}: ${v.id} ${v.nodes[0].html}`),
      { timeout: 10_000 },
    )
    .toEqual([]);
}

async function ask(page: Page, text: string) {
  await page.getByRole("textbox", { name: "Message" }).fill(text);
  await page.getByRole("button", { name: "Send message" }).click();
}

/** A persona whose lookup needs a card, and its chat. */
async function lookupChat(page: Page, name: string) {
  await signIn(page);
  const editor = await createPersona(page, name);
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
  return (p: Page) =>
    p.getByRole("region", {
      name: `${name} requests approval: lookup_note · Fake notes`,
    });
}

const THIRD =
  /Approve, and allow for the rest of this session \(up to \d+ calls?\)/;

test("while the gate is off, a card offers no grant and no list shows", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  test.skip(gateOn, "the gate is open; the next test covers the flow");
  test.setTimeout(120_000);
  const card = await lookupChat(page, "Grant Keeper");
  await ask(page, 'What does the note titled "Harbor schedule" say?');
  await expect(card(page)).toBeVisible({ timeout: 20_000 });
  await expect(
    card(page).getByRole("button", { name: "Approve", exact: true }),
  ).toBeVisible();
  await expect(card(page).getByRole("button", { name: THIRD })).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Allowed in this session" }),
  ).toHaveCount(0);
  await clean(page, "chat with a card, desktop");
  await page.setViewportSize({ width: 360, height: 800 });
  await clean(page, "chat with a card, 360 px");
  await page.setViewportSize({ width: 1280, height: 800 });
  await card(page).getByRole("button", { name: "Decline" }).click();
  await expect(page.getByText(/Declined by you .* nothing ran/)).toBeVisible({
    timeout: 20_000,
  });
});

test("approve for the session, see the counts, stop allowing and end the session", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  test.skip(!gateOn, "session grants are off until the owner's Q14 review");
  test.setTimeout(180_000);
  const card = await lookupChat(page, "Grant Gardener");
  const list = page.getByRole("region", { name: "Allowed in this session" });
  const announced = (text: string) =>
    expect(page.getByRole("status").filter({ hasText: text })).toHaveCount(1);

  // 1. The third choice, by keyboard: it isn't the default, and it names the calls.
  await ask(page, 'What does the note titled "Harbor schedule" say?');
  await expect(card(page)).toBeVisible({ timeout: 20_000 });
  const third = card(page).getByRole("button", { name: THIRD });
  await expect(third).toHaveText(
    "Approve, and allow for the rest of this session (up to 25 calls)",
  );
  await clean(page, "card with the offer, desktop");
  await page.setViewportSize({ width: 360, height: 800 });
  await clean(page, "card with the offer, 360 px");
  // The long label wraps inside the card (CodeRabbit, #138).
  const fits = await third.evaluate((b) => {
    const card = b.closest("section")!.getBoundingClientRect();
    const r = b.getBoundingClientRect();
    return (
      r.left >= card.left &&
      r.right <= card.right &&
      b.scrollWidth <= b.clientWidth
    );
  });
  expect(fits).toBe(true);
  await page.setViewportSize({ width: 1280, height: 800 });
  await third.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Approved by you .* completed/)).toBeVisible({
    timeout: 20_000,
  });

  // 2. The list shows the grant with its counts; the next lookup runs without a card.
  await expect(list).toContainText(
    "Grant Gardener · lookup_note from Fake notes · 1 of 25 calls used",
    { timeout: 20_000 },
  );
  await expect(list).toContainText("if nothing happens before then");
  await ask(page, 'What does the note titled "Harbor schedule" say?');
  await expect(page.getByText("Allowed for this session").first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(card(page)).toHaveCount(0);
  await expect(list).toContainText("2 of 25 calls used", { timeout: 20_000 });
  await clean(page, "chat with a grant, desktop");
  await page.setViewportSize({ width: 360, height: 800 });
  await clean(page, "chat with a grant, 360 px");
  await page.setViewportSize({ width: 1280, height: 800 });

  // 3. Stop allowing, by keyboard, announced: the next lookup gets a card with no offer.
  const stop = list.getByRole("button", {
    name: "Stop allowing lookup_note for Grant Gardener",
  });
  await stop.focus();
  await page.keyboard.press("Enter");
  await announced("Stopped allowing lookup_note for Grant Gardener.");
  await expect(list).toContainText("stopped");
  await ask(page, 'What does the note titled "Harbor schedule" say?');
  await expect(card(page)).toBeVisible({ timeout: 20_000 });
  await expect(card(page).getByRole("button", { name: THIRD })).toHaveCount(0);
  await card(page).getByRole("button", { name: "Decline" }).click();
  await expect(
    page.getByText(/Declined by you .* nothing ran/).last(),
  ).toBeVisible({
    timeout: 20_000,
  });

  // 4. End session, by keyboard, announced: the list goes; the next card offers a new grant.
  const end = list.getByRole("button", { name: "End session" });
  await end.focus();
  await page.keyboard.press("Enter");
  await announced("Session ended.");
  await expect(list).toHaveCount(0);
  await ask(page, 'What does the note titled "Harbor schedule" say?');
  await expect(card(page)).toBeVisible({ timeout: 20_000 });
  await expect(card(page).getByRole("button", { name: THIRD })).toHaveText(
    "Approve, and allow for the rest of this session (up to 25 calls)",
  );
  await card(page).getByRole("button", { name: "Decline" }).click();
});
