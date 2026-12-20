import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createPersona, openRoomSettings, signIn } from "./helpers";

/**
 * 021 T020 (FR-013, FR-014, FR-018; quickstart V10): the switch, the Discuss suggestion,
 * labels, links, states and a correction, by keyboard and at 360 px. The mock model writes
 * a header when asked for one and the owner's message says "take it up".
 */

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

test("a room takes up what was said", async ({ page }, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  test.setTimeout(150_000);
  await signIn(page);
  await createPersona(page, "Uptake Keeper");
  await createPersona(page, "Uptake Gardener");
  await page.goto("/settings");
  const rooms = page.getByRole("switch", { name: "Rooms" });
  await expect(rooms).toBeEnabled();
  // Left as found: other specs start with Rooms off (one shared database).
  const wasOn = (await rooms.getAttribute("aria-checked")) === "true";
  if (!wasOn) await rooms.click();
  await expect(page.getByText("Rooms are on.")).toBeVisible();
  await page.goto("/rooms");
  await page.getByRole("button", { name: "New room" }).click();
  const dialog = page.getByRole("dialog", { name: "New room" });
  await dialog.getByLabel("Name").fill("Uptake review");
  await dialog.getByLabel("Uptake Keeper").check();
  await dialog.getByLabel("Uptake Gardener").check();
  await dialog.getByRole("button", { name: "Create room" }).click();
  await expect(page).toHaveURL(/\/rooms\/[0-9a-f-]{36}$/);

  // FR-014: the switch, by keyboard, with its help.
  await openRoomSettings(page);
  const box = page.getByRole("checkbox", {
    name: "Replies take up what was said",
  });
  await expect(box).toHaveAccessibleDescription(
    /shows the form was followed, not that the persona understood/,
  );
  // A new room is on (T030); off and on again, by keyboard, and it keeps.
  await expect(box).toBeChecked();
  await box.focus();
  await page.keyboard.press("Space");
  await expect(
    page.getByText("no longer say what they take up from the next round"),
  ).toBeVisible();
  await page.reload();
  await openRoomSettings(page);
  await expect(box).not.toBeChecked();
  await box.focus();
  await page.keyboard.press("Space");
  await expect(
    page.getByText("take up what was said from the next round"),
  ).toBeVisible();
  await page.reload();
  await openRoomSettings(page);
  await expect(box).toBeChecked();
  await clean(page, "settings");

  // FR-006: members that take nothing up are noted, and the round still completes.
  const form = page.getByRole("form", { name: "Message the room" });
  const said = page.getByRole("region", { name: "Room conversation" });
  const discuss = async () => {
    await form.getByRole("button", { name: "Discuss" }).click();
    await expect(form.getByRole("button", { name: "Stop" })).toBeVisible();
    await expect(form.getByLabel("Message")).toBeEnabled({ timeout: 30_000 });
  };
  await form.getByLabel("Message").fill("Say something plain.");
  await form.getByRole("button", { name: "Send" }).click();
  await expect(form.getByText("answered separately")).toBeVisible({
    timeout: 30_000,
  });
  await discuss();
  const notes = said.getByText("Why this reply’s opening wasn’t recorded");
  await expect(notes).toHaveCount(2);
  await notes.first().click();
  await expect(
    said.getByText(
      "This reply doesn’t say which earlier reply it is answering.",
    ),
  ).toHaveCount(2);
  await page.reload();
  await expect(
    said.getByText("Why this reply’s opening wasn’t recorded"),
  ).toHaveCount(2);
  await clean(page, "notes");

  // FR-018: separate answers, then the suggestion, announced without moving focus.
  const suggestion = form.getByText("answered separately");
  await form.getByLabel("Message").fill("When was the lamp relit? Take it up.");
  await form.getByRole("button", { name: "Send" }).click();
  await expect(suggestion).toBeVisible({ timeout: 30_000 });
  await expect(
    form.getByRole("status").filter({ hasText: "answered separately" }),
  ).toHaveCount(1);
  await expect(suggestion).not.toBeFocused();
  await expect(form.getByRole("button", { name: "Discuss" })).toHaveCount(1);
  await page.reload();
  await expect(suggestion).toBeVisible();
  await clean(page, "suggestion");

  // FR-013: labels that link to the reply; no header text, while live or after a reload.
  await discuss();
  await expect(suggestion).toHaveCount(0);
  await expect(said.getByText("Asks to clarify")).toHaveCount(2);
  await expect(said.getByText("responds_to")).toHaveCount(0);
  await page.reload();
  await expect(said.getByText("Asks to clarify")).toHaveCount(2);
  await expect(said.getByText("responds_to")).toHaveCount(0);
  await expect(
    said.getByText("hasn’t confirmed this yet").first(),
  ).toBeVisible();
  // A label is inside its own reply, under its name: the second trial read labels that sat
  // between two replies as the end of the one before.
  for (const label of await said.getByText("Asks to clarify").all()) {
    const reply = label.locator(
      "xpath=ancestor::*[.//*[contains(@class,'message-name')]][1]",
    );
    const [name, mine] = [
      (await reply.locator(".message-name").first().boundingBox())!,
      (await label.boundingBox())!,
    ];
    expect(await reply.locator(".message-name").count()).toBe(1);
    expect(mine.y).toBeGreaterThan(name.y);
    expect(Math.abs(mine.x - name.x)).toBeLessThan(2);
  }
  const link = said.getByRole("link", { name: /reply$/ }).first();
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#reply-/);
  const target = page.locator(`[id="${new URL(page.url()).hash.slice(1)}"]`);
  await expect(target).toBeInViewport();
  // FR-019: a question above which the banner would be wrong; the small line stays.
  const asked = said
    .locator(".room-message")
    .filter({ hasText: "Asks to clarify" });
  await expect(asked.getByRole("note")).toHaveCount(0);
  await asked.getByText("Details").first().click();
  await expect(
    asked.getByText("Not grounded in this persona’s knowledge").first(),
  ).toBeVisible();
  await clean(page, "labels");

  // FR-011: the next round, the authors correct what was said of them.
  await discuss();
  await page.reload();
  await expect(said.getByText("corrected this").first()).toBeVisible();
  await expect(
    said.getByText("That isn't what I meant.").first(),
  ).toBeVisible();
  await clean(page, "corrections");

  await page.setViewportSize({ width: 360, height: 800 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
  await clean(page, "360 px");

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/settings");
  if (!wasOn) {
    await page.getByRole("switch", { name: "Rooms" }).click();
    await expect(page.getByText(/^Rooms are off\./)).toBeVisible();
  }
});
