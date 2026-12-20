import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  addFakeToolSource,
  createPersona,
  openRoomSettings,
  signIn,
} from "./helpers";

/**
 * 022 T028 (US3; FR-011–FR-013, FR-023), with the gate open: "Tool permissions in this
 * room" lists the members' tools, turning it on needs the owner's unticked confirmation of
 * the list, a lookup in an independent round runs without a card and the round says so, and
 * turning it off by keyboard brings the card back. Accessible at desktop and 360 px.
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

test("a room's read tools run without a card once the owner turns it on", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  test.setTimeout(180_000);
  await signIn(page);
  const editor = await createPersona(page, "Lookup Keeper");
  await page.goto(editor.replace("tab=knowledge", "tab=tools"));
  await addFakeToolSource(page);
  await page
    .getByLabel("Fake notes · lookup_note permission")
    .selectOption("approval");
  await createPersona(page, "Lookup Gardener");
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
    await dialog.getByLabel("Name").fill("Lookup review");
    await dialog.getByLabel("Lookup Keeper").check();
    await dialog.getByLabel("Lookup Gardener").check();
    await dialog.getByRole("button", { name: "Create room" }).click();
    await expect(page).toHaveURL(/\/rooms\/[0-9a-f-]{36}$/);

    // The section: every member's tools, their own setting, and a link to change it.
    await openRoomSettings(page);
    const section = page.getByRole("region", {
      name: "Tool permissions in this room",
    });
    await expect(section).toBeVisible();
    await expect(section).toContainText("at most 8 a round and 4 a reply");
    await expect(section).toContainText("Lookup note");
    await expect(section).toContainText("its own setting: Asks first");
    await expect(
      section.getByRole("link", { name: "Lookup Keeper’s tools" }).first(),
    ).toHaveAttribute("href", /\/personas\/[0-9a-f-]{36}\/edit\?tab=tools$/);
    await expect(section.getByRole("status").first()).toContainText("Off");

    // FR-013: the confirmation starts unticked and says what leaves the room.
    const confirm = section.getByRole("checkbox", {
      name: "I understand, run these without a card",
    });
    await expect(confirm).not.toBeChecked();
    await expect(confirm).toHaveAccessibleDescription(
      /other members’ words may be in it/,
    );
    const turnOn = section.getByRole("button", { name: "Turn on" });
    await expect(turnOn).toBeDisabled();
    await clean(page, "tool permissions, off");
    for (const box of await section
      .getByRole("checkbox", { name: /Lookup note/ })
      .all())
      await box.check();
    await confirm.check();
    await turnOn.click();
    await expect(
      section.getByText(
        "On. The next calls in independent rounds run without a card.",
      ),
    ).toBeVisible();
    await expect(section.getByRole("status").first()).toContainText(
      "Runs without a card",
    );

    // US3-1: a lookup runs without a card, and the round lists it.
    const form = page.getByRole("form", { name: "Message the room" });
    await form
      .getByLabel("Message")
      .fill('What does the note titled "Harbor schedule" say?');
    await form.getByRole("button", { name: "Send" }).click();
    const said = page.getByRole("region", { name: "Room conversation" });
    await expect(
      said.getByText(/Pre-approved for this room/).first(),
    ).toBeVisible({ timeout: 60_000 });
    await expect(
      page.getByRole("region", {
        name: /Lookup Keeper requests approval/,
      }),
    ).toHaveCount(0);
    await expect(form.getByLabel("Message")).toBeEnabled({ timeout: 60_000 });
    await page.reload();
    const summary = page.getByText(/1 of 8 lookups ran without a card/);
    await expect(summary).toBeVisible({ timeout: 30_000 });
    await summary.click();
    // The round's own list, not the same names in the collapsed Room settings.
    const listed = page.locator("details", { has: summary });
    await expect(
      listed.getByText(/Lookup Keeper · lookup_note on Fake notes/),
    ).toBeVisible();
    await expect(listed.locator("code")).toContainText(/harbor schedule/i);
    await clean(page, "round with a lookup without a card");

    // FR-012: turned off by keyboard; the next lookup waits for a card.
    await openRoomSettings(page);
    const off = section.getByRole("button", { name: "Turn off" });
    await off.focus();
    await page.keyboard.press("Enter");
    await expect(
      section.getByText(/Off\. The next call waits for a card/),
    ).toBeVisible();
    await form
      .getByLabel("Message")
      .fill('What does the note titled "Harbor schedule" say again?');
    await form.getByRole("button", { name: "Send" }).click();
    await expect(
      page.getByRole("region", {
        name: "Lookup Keeper requests approval: lookup_note · Fake notes",
      }),
    ).toBeVisible({ timeout: 60_000 });
    await page.setViewportSize({ width: 360, height: 800 });
    await clean(page, "room after turning off, 360 px");
  } finally {
    if (!wasOn) {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/settings");
      await page.getByRole("switch", { name: "Rooms" }).click();
      // Saved before the next spec, which expects Rooms off.
      await expect(page.getByText(/^Rooms are off\./)).toBeVisible();
    }
  }
});
