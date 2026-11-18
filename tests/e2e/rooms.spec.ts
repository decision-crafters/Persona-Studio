import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createPersona, signIn } from "./helpers";

/**
 * 002 PR2 (FR-001, FR-004, SC-007): Rooms are off until the owner turns them on in
 * Settings; then a room can be created with two personas and appears in the list.
 * Later slices extend this spec (rounds, approvals, outcomes; T046).
 */
test.describe.configure({ mode: "serial" });

/** `scope`: a selector to check only that part, e.g. an open modal dialog. */
async function noSeriousViolations(page: Page, where: string, scope?: string) {
  await expect(page).toHaveTitle(/Persona Studio/);
  await expect
    .poll(
      async () => {
        const axe = new AxeBuilder({ page });
        // Content under a modal overlay is obscured on purpose; check the dialog.
        if (scope) axe.include(scope);
        const r = await axe.analyze();
        return r.violations
          .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
          .map((v) => ({ where, id: v.id, nodes: v.nodes.map((n) => n.html) }));
      },
      {
        timeout: 10_000,
        message: `serious or critical axe violations (${where})`,
      },
    )
    .toEqual([]);
}

test("turn rooms on, create a room with two personas", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  await createPersona(page, "Room Keeper");
  await createPersona(page, "Room Gardener");

  // Off by default: the page says so and points to Settings.
  await page.goto("/rooms");
  await expect(
    page.getByRole("heading", { name: "Rooms are off" }),
  ).toBeVisible();

  await page.goto("/settings");
  const toggle = page.getByRole("switch", { name: "Rooms" });
  await expect(toggle).toBeEnabled();
  if ((await toggle.getAttribute("aria-checked")) !== "true")
    await toggle.click();
  await expect(page.getByText("Rooms are on.")).toBeVisible();
  await noSeriousViolations(page, "settings with rooms switch");

  await page.goto("/rooms");
  await page.getByRole("button", { name: "New room" }).click();
  const dialog = page.getByRole("dialog", { name: "New room" });
  await dialog.getByLabel("Name").fill("Lamp review");
  const create = dialog.getByRole("button", { name: "Create room" });
  await dialog.getByLabel("Room Keeper").check();
  await expect(create).toBeDisabled(); // one member is not enough
  await dialog.getByLabel("Room Gardener").check();
  await noSeriousViolations(page, "new room dialog", '[role="dialog"]');
  await create.click();
  await expect(page).toHaveURL(/\/rooms\/[0-9a-f-]{36}$/);

  await page.goto("/rooms");
  const list = page.getByRole("list", { name: "Your rooms" });
  await expect(list.getByRole("link", { name: /Lamp review/ })).toBeVisible();
  await expect(list).toContainText("Room Keeper, Room Gardener");
  await noSeriousViolations(page, "rooms list");

  // FR-004: turning Rooms off hides rooms (without deleting them). This also leaves the
  // shared e2e database as other specs expect it (later phases hidden).
  await page.goto("/settings");
  const off = page.getByRole("switch", { name: "Rooms" });
  await expect(off).toHaveAttribute("aria-checked", "true");
  await off.click();
  await expect(
    page.getByText("Rooms are off. Your rooms are hidden, not deleted."),
  ).toBeVisible();
  await page.goto("/rooms");
  await expect(
    page.getByRole("heading", { name: "Rooms are off" }),
  ).toBeVisible();
  await expect(page.getByText("Lamp review")).toHaveCount(0);
});
