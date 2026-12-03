import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createPersona, signIn } from "./helpers";

/**
 * 022 T028, while the gate is false (as 012's pre-approval was before its review): the room's
 * settings show no "Tool permissions in this room", no round says anything ran without a
 * card, and the settings stay accessible at desktop and 360 px. PR4, which opens the gate,
 * extends this to the section itself: the list, the unticked confirmation, a scripted round's
 * "N of 8", and turning it off by keyboard (tasks T028, T039).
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

test("a room's tool permissions stay hidden until the review passes", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  test.setTimeout(120_000);
  await signIn(page);
  await createPersona(page, "Gate Keeper");
  await createPersona(page, "Gate Gardener");
  await page.goto("/settings");
  const rooms = page.getByRole("switch", { name: "Rooms" });
  await expect(rooms).toBeEnabled();
  // Left as found: other specs start with Rooms off (one shared database).
  const wasOn = (await rooms.getAttribute("aria-checked")) === "true";
  if (!wasOn) await rooms.click();
  await expect(page.getByText("Rooms are on.")).toBeVisible();
  try {
    await page.goto("/rooms");
    await page.getByRole("button", { name: "New room" }).click();
    const dialog = page.getByRole("dialog", { name: "New room" });
    await dialog.getByLabel("Name").fill("Gate review");
    await dialog.getByLabel("Gate Keeper").check();
    await dialog.getByLabel("Gate Gardener").check();
    await dialog.getByRole("button", { name: "Create room" }).click();
    await expect(page).toHaveURL(/\/rooms\/[0-9a-f-]{36}$/);

    await page.getByText("Room settings").click();
    await expect(
      page.getByRole("button", { name: "Delete room" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Tool permissions in this room" }),
    ).toHaveCount(0);
    await expect(page.getByText(/ran without a card/)).toHaveCount(0);
    await clean(page, "settings, desktop");
    await page.setViewportSize({ width: 360, height: 800 });
    await clean(page, "settings, 360 px");
  } finally {
    if (!wasOn) {
      await page.goto("/settings");
      await page.getByRole("switch", { name: "Rooms" }).click();
    }
  }
});
