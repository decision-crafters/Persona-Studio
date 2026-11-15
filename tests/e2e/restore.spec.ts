import { expect, test, type Page } from "@playwright/test";

/**
 * T064 (quickstart V6, V7, SC-009): a conversation and its citations restore from the URL
 * after reload and in a new signed-in window; back and forward work across the library,
 * the editor and the conversation; rename and delete persist; a removed source still
 * shows its captured passage.
 */
test.describe.configure({ mode: "serial" });

const owner = {
  name: "E2E Owner",
  email: "owner@example.test",
  password: "correct-horse-battery-staple",
};

/** Works whether or not another spec already created the owner on this database. */
async function signIn(page: Page) {
  await page.goto("/studio");
  await page.waitForURL(/\/(setup|sign-in|studio)/);
  if (page.url().endsWith("/setup")) {
    await page.getByLabel("Your name").fill(owner.name);
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel("Password").fill(owner.password);
    await page.getByRole("button", { name: "Create owner account" }).click();
  } else if (/\/sign-in/.test(page.url())) {
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel("Password").fill(owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
  }
  await expect(page).toHaveURL(/\/studio$/);
}

test("conversations restore by address", async ({
  page,
  browser,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);

  // A persona with one ready source.
  await page.goto("/personas/new");
  await page.getByLabel("Name", { exact: true }).fill("Restore Keeper");
  await page.getByRole("button", { name: "Save persona" }).click();
  await expect(page).toHaveURL(/\/edit\?tab=knowledge$/);
  const editorUrl = page.url();
  const personaUrl = editorUrl.replace(/\/edit\?tab=knowledge$/, "");
  await page
    .getByLabel("Upload knowledge files")
    .setInputFiles("tests/fixtures/lighthouse.txt");
  await expect(page.getByText(/Ready · \d+ passages?/)).toBeVisible({
    timeout: 30_000,
  });

  // Opening the persona creates and opens a conversation (T066).
  await page.goto(personaUrl);
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  const chatUrl = page.url();
  await page
    .getByRole("textbox", { name: "Message" })
    .fill("When was the lamp relit?");
  await page.getByRole("button", { name: "Send message" }).click();
  const chip = page.getByRole("button", { name: /^Citation 1:/ });
  await expect(chip).toBeVisible({ timeout: 30_000 });

  // V6: reload restores the transcript and the citation.
  await page.reload();
  await expect(page.getByText("When was the lamp relit?")).toBeVisible();
  await page.getByRole("button", { name: /^Citation 1:/ }).click();
  const panel = page.getByRole("complementary", { name: "Source passage" });
  await expect(panel.locator("mark").first()).toContainText("1923");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();

  // V6: a new signed-in window opens the same address.
  const second = await browser.newContext({
    storageState: await page.context().storageState(),
  });
  const other = await second.newPage();
  await other.goto(chatUrl);
  await expect(other.getByText("When was the lamp relit?")).toBeVisible();
  await other.getByRole("button", { name: /^Citation 1:/ }).click();
  await expect(
    other
      .getByRole("complementary", { name: "Source passage" })
      .locator("mark")
      .first(),
  ).toContainText("1923");
  await second.close();

  // SC-009: back and forward across library, editor and conversation.
  await page.goto("/studio");
  await page.goto(editorUrl.replace("tab=knowledge", "tab=soul"));
  await page.goto(chatUrl);
  await page.goBack();
  await expect(page).toHaveURL(/\/edit\?tab=soul$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/studio$/);
  await page.goForward();
  await page.goForward();
  await expect(page).toHaveURL(chatUrl);
  await expect(
    page.getByRole("button", { name: /^Citation 1:/ }),
  ).toBeVisible();

  // FR-015: rename persists across a reload.
  await page.getByRole("button", { name: "Conversations" }).click();
  await page
    .getByRole("button", { name: /^Rename When was the lamp relit/ })
    .click();
  await page.getByLabel("Conversation title").fill("Lamp history");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("link", { name: "Lamp history" })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Conversations" }).click();
  await expect(page.getByRole("link", { name: "Lamp history" })).toBeVisible();
  await page.getByRole("button", { name: "Close conversations" }).click();

  // V7: after the source is removed, the citation shows the captured passage and a notice.
  await page.goto(editorUrl);
  await page.getByRole("button", { name: /^Remove lighthouse/ }).click();
  await expect(page.getByText("No knowledge sources yet.")).toBeVisible();
  await page.goto(chatUrl);
  await page.getByRole("button", { name: /^Citation 1:/ }).click();
  await expect(panel.getByText(/This source was removed/)).toBeVisible();
  await expect(panel.locator("mark").first()).toContainText("1923");
  await page.keyboard.press("Escape");

  // FR-015: deleting the open conversation (after confirming) opens another one.
  await page.getByRole("button", { name: "Conversations" }).click();
  await page.getByRole("button", { name: "Delete Lamp history" }).click();
  await page
    .getByRole("dialog", { name: "Delete this conversation?" })
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await expect(page).not.toHaveURL(chatUrl);
  await page.goto(chatUrl);
  await expect(page.getByText("When was the lamp relit?")).toHaveCount(0);
});

// R6 (R2 carry-over): also on a narrow window, where the panel covers the transcript.
for (const size of [
  { name: "", width: 0 },
  { name: " on a narrow window", width: 400 },
])
  test(`closing the source panel keeps the transcript position (T070)${size.name}`, async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== "desktop",
      "one owner per database; desktop only",
    );
    if (size.width)
      await page.setViewportSize({ width: size.width, height: 820 });
    await signIn(page);
    await page.goto("/personas/new");
    await page
      .getByLabel("Name", { exact: true })
      .fill(`Scroll Keeper${size.width ? " narrow" : ""}`);
    await page.getByRole("button", { name: "Save persona" }).click();
    await expect(page).toHaveURL(/\/edit\?tab=knowledge$/);
    const personaUrl = page.url().replace(/\/edit\?tab=knowledge$/, "");
    await page
      .getByLabel("Upload knowledge files")
      .setInputFiles("tests/fixtures/lighthouse.txt");
    await expect(page.getByText(/Ready · \d+ passages?/)).toBeVisible({
      timeout: 30_000,
    });
    await page.goto(personaUrl);
    await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);

    // Enough cited answers that the transcript scrolls.
    const chips = page.getByRole("button", { name: /^Citation 1:/ });
    for (let i = 1; i <= 6; i++) {
      await page
        .getByRole("textbox", { name: "Message" })
        .fill(`When was the lamp relit? (${i})`);
      await page.getByRole("button", { name: "Send message" }).click();
      await expect(chips).toHaveCount(i, { timeout: 30_000 });
    }
    const viewport = page.locator('[data-slot="message-scroller-viewport"]');
    await expect
      .poll(() =>
        viewport.evaluate((el) => el.scrollHeight > el.clientHeight + 200),
      )
      .toBe(true);

    // Put an earlier chip mid-screen, open its passage, then close the panel.
    const chip = chips.nth(2);
    await chip.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const offset = () =>
      chip.evaluate((el) => {
        const vp = el.closest('[data-slot="message-scroller-viewport"]')!;
        return el.getBoundingClientRect().top - vp.getBoundingClientRect().top;
      });
    const before = await offset();
    await chip.click();
    await expect(
      page.getByRole("complementary", { name: "Source passage" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("complementary", { name: "Source passage" }),
    ).toBeHidden();
    await expect.poll(offset).toBeCloseTo(before, 0);
    await expect(chip).toBeFocused();
  });
