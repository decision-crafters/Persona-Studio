import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { STATE_FILE, STORAGE_FILE, TIMING_FILE, type DemoState } from "./state";

/**
 * 016 T034, on camera (spec US1 scenario 3, in order): a cited answer, the highlighted
 * passage, an honest "my sources don't cover this", an approved tool card, a memory
 * proposal, and a room discussion ending with a draft outcome. Fixed pauses keep the
 * video between 30 and 45 seconds.
 */
test.use({ storageState: STORAGE_FILE });

const OUT = process.env.DEMO_OUT ?? "public/demo";
const pause = (page: Page, ms = 1200) => page.waitForTimeout(ms);

async function ask(page: Page, text: string) {
  const box = page.getByRole("textbox", { name: "Message" });
  await expect(box).toBeEnabled({ timeout: 20_000 });
  await box.pressSequentially(text, { delay: 18 });
  await page.getByRole("button", { name: "Send message" }).click();
}

test("record the demo video", async ({ page }) => {
  test.setTimeout(120_000);
  const state = JSON.parse(readFileSync(STATE_FILE, "utf8")) as DemoState;
  await page.goto(state.chatUrl);
  await expect(page.getByRole("textbox", { name: "Message" })).toBeVisible();
  const started = Date.now();
  await pause(page, 800);

  // 1. A cited answer.
  await ask(page, "When was the lamp relit?");
  const chip = page.getByRole("button", { name: /^Citation 1:/ }).last();
  await expect(chip).toBeVisible({ timeout: 20_000 });
  await pause(page, 2400);
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: `${OUT}/poster.png` });

  // 2. The cited passage, highlighted.
  await chip.click();
  const passage = page.getByRole("complementary", { name: "Source passage" });
  await expect(passage.locator("mark").first()).toBeVisible();
  await pause(page, 3800);
  await page.keyboard.press("Escape");
  await pause(page, 500);

  // 3. An honest "my sources don't cover this".
  await ask(page, "What colour should we paint the harbour benches?");
  await expect(page.getByText(/doesn't cover that/).last()).toBeVisible({
    timeout: 20_000,
  });
  await pause(page, 3200);

  // 4. A tool call stops at an approval card; approved, it runs.
  await ask(page, 'What does the note titled "Harbor schedule" say?');
  const card = page
    .getByRole("region", { name: /requests approval: lookup_note/ })
    .last();
  await expect(card).toBeVisible({ timeout: 20_000 });
  await card.scrollIntoViewIfNeeded();
  await pause(page, 3200);
  await card.getByRole("button", { name: "Approve" }).click();
  await expect(
    page.getByText(/Approved by you .* completed/).last(),
  ).toBeVisible({
    timeout: 20_000,
  });
  await pause(page, 3200);

  // 5. A stated preference becomes a memory proposal, saved only if accepted.
  await ask(page, "I prefer three contrasting options.");
  const memory = page
    .getByRole("region", { name: /^Memory proposal from/ })
    .last();
  await expect(memory).toBeVisible({ timeout: 20_000 });
  await memory.scrollIntoViewIfNeeded();
  await pause(page, 3800);

  // 6. A room of three personas discussed in turns and drafted an outcome.
  await page.goto(state.roomUrl);
  const transcript = page.getByRole("region", { name: "Room conversation" });
  await expect(transcript).toBeVisible();
  await transcript.getByText("Village Planner").last().scrollIntoViewIfNeeded();
  await pause(page, 3800);
  const outcome = page.getByRole("heading", { name: "Outcome", exact: true });
  await outcome.evaluate((el) =>
    el.scrollIntoView({ block: "start", behavior: "smooth" }),
  );
  await pause(page, 4500);

  writeFileSync(TIMING_FILE, JSON.stringify({ ms: Date.now() - started }));
});
