import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createPersona, openRoomPanel, signIn } from "./helpers";

/**
 * Design issues #168–#171 and #167: room layout, rooms list, composer, and tool
 * permissions, including narrow widths and the side panel's keyboard use.
 */
async function noSeriousViolations(page: Page, where: string) {
  const r = await new AxeBuilder({ page }).analyze();
  expect(
    r.violations
      .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
      .map((v) => `${where}: ${v.id}`),
  ).toEqual([]);
}

async function noSideScroll(page: Page) {
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
}

test("rooms list, room layout, and tool permissions stay usable", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  test.setTimeout(180_000);
  await signIn(page);
  await createPersona(page, "Design Keeper");
  await createPersona(page, "Design Gardener");
  await page.goto("/settings");
  const rooms = page.getByRole("switch", { name: "Rooms" });
  const wasOn = (await rooms.getAttribute("aria-checked")) === "true";
  if (!wasOn) await rooms.click();
  await expect(rooms).toHaveAttribute("aria-checked", "true");

  try {
    await page.goto("/rooms");
    await page.getByRole("button", { name: "New room" }).click();
    const dialog = page.getByRole("dialog", { name: "New room" });
    await dialog.getByLabel("Name").fill("Design review");
    await dialog.getByLabel("Design Keeper").check();
    await dialog.getByLabel("Design Gardener").check();
    await dialog.getByRole("button", { name: "Create room" }).click();
    await expect(page).toHaveURL(/\/rooms\/[0-9a-f-]{36}$/);
    await page.goto("/rooms");
    await expect(page.getByLabel("Search rooms")).toBeVisible();
    await expect(page.getByRole("button", { name: /Sort:/ })).toBeVisible();
    await page.getByRole("link", { name: /Design review/ }).click();
    await expect(page).toHaveURL(/\/rooms\/[0-9a-f-]{36}$/);

    const composer = page.getByRole("form", { name: "Message the room" });
    await expect(composer.getByText("Ask the room")).toBeVisible();
    await expect(composer.getByText(/no one selected/)).toHaveCount(0);
    await expect(
      page.locator(".room-header").getByLabel("Round style"),
    ).toHaveCount(0);
    await expect(
      page.locator(".room-header").getByLabel("Facilitator"),
    ).toHaveCount(0);
    await expect(
      page.getByRole("list", { name: "Room members" }),
    ).toBeVisible();

    const opener = page.getByRole("button", {
      name: "Room panels",
      exact: true,
    });
    await opener.focus();
    await page.keyboard.press("Enter");
    const panel = page.getByRole("complementary", { name: "Room panels" });
    await expect(panel).toBeVisible();
    await expect(
      panel.getByRole("tab", { name: "Room settings" }),
    ).toBeVisible();
    await panel.getByRole("tab", { name: "Room settings" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(
      panel.getByRole("tab", { name: "Schedules", selected: true }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(opener).toBeFocused();

    await composer.getByLabel("Message").fill("What should we check first?");
    await composer.getByRole("button", { name: "Send" }).click();
    await expect(composer.getByLabel("Message")).toBeEnabled({
      timeout: 30_000,
    });
    await expect(
      page.getByRole("button", {
        name: /Open Design Keeper's context/,
      }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: /Open Design Keeper's context/ })
      .click();
    await expect(
      page.getByRole("complementary", { name: "Persona context" }),
    ).toBeVisible();
    await expect(page.getByRole("tab", { name: "Soul" })).toBeVisible();
    await expect(
      page.getByText("Room memory is not available yet."),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Close context" }).click();

    await openRoomPanel(page, "Room run");
    const start = page.getByRole("button", { name: "Start a run" });
    await expect(start).toBeVisible();
    const box = await start.boundingBox();
    const main = await page.locator(".chat-main").boundingBox();
    expect(box && main && box.width < main.width * 0.9).toBeTruthy();

    if (await panel.isVisible())
      await panel.getByRole("button", { name: "Close room panels" }).click();
    for (const width of [500, 360]) {
      await page.setViewportSize({ width, height: 800 });
      await noSideScroll(page);
      await expect(
        page.getByRole("heading", { name: "Design review" }),
      ).toBeVisible();
      await opener.click();
      await expect(panel).toBeVisible();
      await noSeriousViolations(page, `room panels at ${width}px`);
      await panel.getByRole("button", { name: "Close room panels" }).click();
      await expect(panel).toBeHidden();
    }

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/rooms");
    await expect(
      page
        .getByRole("list", { name: "Your rooms" })
        .locator(".avatar-stack")
        .first(),
    ).toBeVisible();
    await page.setViewportSize({ width: 500, height: 800 });
    await noSideScroll(page);
    await expect(page.getByRole("button", { name: "New room" })).toBeVisible();
    await page.setViewportSize({ width: 360, height: 800 });
    await noSideScroll(page);
    await noSeriousViolations(page, "rooms list at 360px");
  } finally {
    if (!wasOn) {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/settings");
      await page.getByRole("switch", { name: "Rooms" }).click();
      await expect(page.getByText(/^Rooms are off\./)).toBeVisible();
    }
  }
});
