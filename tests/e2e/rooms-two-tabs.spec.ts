import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { addFakeToolSource, createPersona, signIn } from "./helpers";

/**
 * #77 part 2: an open room page follows the server without a reload. A card decided in
 * another tab, and a round started or stopped there, show here; the page says whose card
 * it waits for and how long the round has run.
 */
test("an open room follows what happens in another tab", async ({
  page,
  context,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  test.setTimeout(300_000);
  await signIn(page);
  const editor = await createPersona(page, "Tab Keeper");
  await page.goto(editor.replace("tab=knowledge", "tab=tools"));
  await addFakeToolSource(page);
  await page
    .getByLabel("Fake notes · lookup_note permission")
    .selectOption("approval");
  const editor2 = await createPersona(page, "Tab Gardener");
  await page.goto(editor2.replace("tab=knowledge", "tab=tools"));
  await addFakeToolSource(page);
  await page
    .getByLabel("Fake notes · lookup_note permission")
    .selectOption("approval");
  await page.goto("/settings");
  const rooms = page.getByRole("switch", { name: "Rooms" });
  await expect(rooms).toBeEnabled();
  const wasOn = (await rooms.getAttribute("aria-checked")) === "true";
  if (!wasOn) await rooms.click();
  await expect(page.getByText("Rooms are on.")).toBeVisible();
  await page.goto("/rooms");
  await page.getByRole("button", { name: "New room" }).click();
  const dialog = page.getByRole("dialog", { name: "New room" });
  await dialog.getByLabel("Name").fill("Two tabs");
  await dialog.getByLabel("Tab Keeper").check();
  await dialog.getByLabel("Tab Gardener").check();
  await dialog.getByRole("button", { name: "Create room" }).click();
  await expect(page).toHaveURL(/\/rooms\/[0-9a-f-]{36}$/);

  const card = (p: Page, who = "Tab Keeper") =>
    p.getByRole("group", { name: "This round" }).getByRole("region", {
      name: `${who} requests approval: lookup_note · Fake notes`,
    });
  const send = async (p: Page, text: string) => {
    await p.getByRole("textbox", { name: "Message" }).fill(text);
    await p.getByRole("button", { name: "Send" }).click();
  };
  const ask = 'What does the note titled "Harbor schedule" say?';
  await send(page, ask);
  await expect(card(page)).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByText(
      "Waiting for your decision on the cards of Tab Keeper and Tab Gardener.",
    ),
  ).toBeVisible();
  await expect(page.getByText(/^Round running for/)).toBeVisible();
  // As the other room specs: axe can catch a page mid-refresh, and this one refreshes.
  await expect(page).toHaveTitle(/Persona Studio/);
  await expect
    .poll(
      async () =>
        (await new AxeBuilder({ page }).analyze()).violations
          .filter((x) => ["serious", "critical"].includes(x.impact ?? ""))
          .map((x) => x.id),
      { timeout: 10_000 },
    )
    .toEqual([]);
  await page.setViewportSize({ width: 360, height: 800 });
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });

  // Decided in another tab: this one shows it with no reload, while the round stays open
  // for the other card.
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(card(other)).toBeVisible();
  await card(other)
    .getByRole("button", { name: "Approve", exact: true })
    .click();
  await expect(card(other)).toHaveCount(0, { timeout: 30_000 });
  await expect(card(page)).toHaveCount(0, { timeout: 20_000 });
  await expect(card(page, "Tab Gardener")).toBeVisible();
  await expect(
    page.getByText("Waiting for your decision on Tab Gardener’s card."),
  ).toBeVisible();
  await card(page, "Tab Gardener")
    .getByRole("button", { name: "Approve", exact: true })
    .click();
  const composer = page.getByRole("form", { name: "Message the room" });
  await expect(composer.getByLabel("Message")).toBeEnabled({ timeout: 30_000 });
  await expect(other.getByRole("textbox", { name: "Message" })).toBeEnabled({
    timeout: 20_000,
  });

  // Deciding in one tab must not set it rendering without end: that starved its refresh,
  // and the room stayed locked there (10 or 11 of 30 rounds before #77 part 2). Ten
  // rounds miss it about once in fifty runs.
  for (let n = 0; n < 10; n++) {
    await send(page, ask);
    await expect(card(other)).toBeVisible({ timeout: 30_000 });
    await card(other)
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await expect(card(page, "Tab Gardener")).toBeVisible();
    await card(page, "Tab Gardener")
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await expect(composer.getByLabel("Message")).toBeEnabled({
      timeout: 30_000,
    });
    await expect(
      other.getByRole("textbox", { name: "Message" }),
      `round ${n + 1}: the tab that decided stays locked`,
    ).toBeEnabled({ timeout: 8_000 });
  }

  // A round started there shows here, and Stop there frees this one.
  await send(other, ask);
  await expect(card(other)).toBeVisible({ timeout: 30_000 });
  await expect(card(page)).toBeVisible({ timeout: 40_000 });
  await expect(card(page, "Tab Gardener")).toBeVisible();
  await other.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(composer.getByLabel("Message")).toBeEnabled({ timeout: 20_000 });
  await other.close();

  // A turn refused because another speaker was first is tried again by itself, and one
  // that runs elsewhere is said so. Neither shows the response's JSON.
  const refuse = (code: string) => ({
    status: 409,
    contentType: "application/json",
    body: JSON.stringify({ error: { code, message: "Refused." } }),
  });
  let tries = 0;
  let allow = false;
  await page.route("**/api/rooms/*/turn", async (route) => {
    tries++;
    if (allow) return route.continue();
    await route.fulfill(refuse("not_your_turn"));
  });
  await send(page, "How long did the voyage take?");
  await expect(page.getByText("is waiting for its turn.")).toHaveCount(2);
  await page.waitForTimeout(12_000);
  // Two speakers, tried with each new page data and no faster.
  expect(tries).toBeGreaterThanOrEqual(4);
  expect(tries).toBeLessThanOrEqual(12);
  await expect(page.getByText("is waiting for its turn.")).toHaveCount(2);
  await expect(page.getByText(/"error"|Refused/)).toHaveCount(0);
  allow = true;
  // The mock may look the note up again; that card is this round's, not the stopped one's.
  const roundCard = page
    .getByRole("group", { name: "This round" })
    .getByRole("region", { name: /requests approval/ });
  await expect
    .poll(
      async () =>
        (await roundCard.count()) > 0 ||
        (await composer.getByLabel("Message").isEnabled()),
      { timeout: 30_000 },
    )
    .toBe(true);
  while (await roundCard.count()) {
    await roundCard
      .first()
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await page.waitForTimeout(1_500);
  }
  await expect(composer.getByLabel("Message")).toBeEnabled({ timeout: 30_000 });
  await page.unroute("**/api/rooms/*/turn");

  await page.route("**/api/rooms/*/turn", (route) =>
    route.fulfill(refuse("turn_already_taken")),
  );
  await send(page, "And who was aboard?");
  await expect(
    page.getByText("is answering in another page, or was cut off."),
  ).toHaveCount(2);
  await expect(
    page.getByText(/Tab Keeper and Tab Gardener are answering in another page/),
  ).toBeVisible();
  await expect(page.getByText(/"error"|Refused/)).toHaveCount(0);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(composer.getByLabel("Message")).toBeEnabled({ timeout: 20_000 });
  await page.unroute("**/api/rooms/*/turn");

  // Left as found: other specs start with Rooms off (one shared database).
  if (!wasOn) {
    await page.goto("/settings");
    await page.getByRole("switch", { name: "Rooms" }).click();
    await expect(
      page.getByText("Rooms are off. Your rooms are hidden, not deleted."),
    ).toBeVisible();
  }
});
