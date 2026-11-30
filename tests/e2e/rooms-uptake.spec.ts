import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createPersona, signIn } from "./helpers";
import { ROOM_UPTAKE_READY } from "../../lib/server/rooms/uptake";

/**
 * 021 T020 (FR-013, FR-014, FR-018; quickstart V10): the switch, the Discuss suggestion,
 * labels, links, states and a correction, by keyboard and at 360 px. The mock model writes
 * a header when asked for one and the owner's message says "take it up".
 */
test.skip(
  !ROOM_UPTAKE_READY,
  "uptake can't be turned on until the owner's review of #54",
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
  if ((await rooms.getAttribute("aria-checked")) !== "true")
    await rooms.click();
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
  await page.getByText("Room settings").click();
  const box = page.getByRole("checkbox", {
    name: "Replies take up what was said",
  });
  await expect(box).toHaveAccessibleDescription(
    /shows the form was followed, not that the persona understood/,
  );
  if (!(await box.isChecked())) {
    await box.focus();
    await page.keyboard.press("Space");
    await expect(page.getByText("from the next round").last()).toBeVisible();
  }
  await page.reload();
  await page.getByText("Room settings").click();
  await expect(box).toBeChecked();
  await clean(page, "settings");

  // FR-018: separate answers, then the suggestion, announced without moving focus.
  const form = page.getByRole("form", { name: "Message the room" });
  const said = page.getByRole("region", { name: "Room conversation" });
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
  const discuss = async () => {
    await form.getByRole("button", { name: "Discuss" }).click();
    await expect(form.getByLabel("Message")).toBeEnabled({ timeout: 30_000 });
  };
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
  await expect(
    asked.getByText("Not grounded in this persona’s knowledge"),
  ).toHaveCount(2);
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
});
