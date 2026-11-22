import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createPersona, signIn } from "./helpers";

/**
 * 003 T017 (US1; quickstart V1–V3): give a room a goal and let it work. On the production
 * build with the mock model: start a 2-round run, leave and come back, and see its rounds,
 * the run's end and the outcome draft. Axe on the panel and the dialog.
 */
async function noSeriousViolations(page: Page, where: string, scope?: string) {
  await expect
    .poll(
      async () => {
        const axe = new AxeBuilder({ page });
        if (scope) axe.include(scope);
        const r = await axe.analyze();
        return r.violations
          .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
          .map((v) => ({ where, id: v.id, nodes: v.nodes.map((n) => n.html) }));
      },
      { timeout: 10_000, message: `axe violations (${where})` },
    )
    .toEqual([]);
}

test("give a room a goal: it runs its rounds without you and drafts an outcome", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  test.setTimeout(180_000);
  await signIn(page);
  await createPersona(page, "Run Keeper");
  await createPersona(page, "Run Gardener");

  await page.goto("/settings");
  const toggle = page.getByRole("switch", { name: "Rooms" });
  await expect(toggle).toBeEnabled();
  // Leave Rooms as we found it: rooms.spec.ts starts with Rooms off (one shared database).
  const wasOn = (await toggle.getAttribute("aria-checked")) === "true";
  if (!wasOn) await toggle.click();
  await expect(page.getByText("Rooms are on.")).toBeVisible();

  await page.goto("/rooms");
  await page.getByRole("button", { name: "New room" }).click();
  const create = page.getByRole("dialog", { name: "New room" });
  await create.getByLabel("Name").fill("Run room");
  await create.getByLabel("Run Keeper").check();
  await create.getByLabel("Run Gardener").check();
  await create.getByRole("button", { name: "Create room" }).click();
  await expect(page).toHaveURL(/\/rooms\/[0-9a-f-]{36}$/);
  const roomUrl = page.url();

  // The run panel and its dialog.
  const panel = page.getByRole("region", { name: "Room run" });
  await expect(panel).toBeVisible();
  await noSeriousViolations(page, "room with the run panel");
  await panel.getByRole("button", { name: "Start a run" }).click();
  const dialog = page.getByRole("dialog", { name: "Start a run" });
  await expect(dialog.getByLabel("Rounds (1–20)")).toHaveValue("6");
  await expect(dialog.getByLabel("Minutes (5–120)")).toHaveValue("30");
  await expect(dialog.getByLabel("Tokens (20,000–1,000,000)")).toHaveValue(
    "200000",
  );
  await dialog.getByLabel("Goal").fill("Agree on a lamp schedule");
  await dialog.getByLabel("Rounds (1–20)").fill("2");
  await noSeriousViolations(page, "start a run dialog", '[role="dialog"]');
  await dialog.getByRole("button", { name: "Start the run" }).click();
  await expect(dialog).toBeHidden();

  // While it runs, writing to the room waits.
  await expect(panel.getByText("Agree on a lamp schedule")).toBeVisible();
  const composer = page.getByRole("form", { name: "Message the room" });
  await expect(composer.getByLabel("Message")).toBeDisabled();

  // Leave and come back: the run carried on without the page.
  await page.goto("/rooms");
  await page.goto(roomUrl);
  await expect(
    panel.getByText("it reached its round limit", { exact: false }),
  ).toBeVisible({ timeout: 90_000 });
  await expect(panel.getByText("ended after 2 rounds")).toBeVisible();
  const transcript = page.getByRole("region", { name: "Room conversation" });
  // The goal is the first message, and both members replied in each round.
  await expect(transcript.getByText("Agree on a lamp schedule")).toBeVisible();
  await expect(transcript.getByText("Run Keeper")).toHaveCount(2);
  await expect(transcript.getByText("Run Gardener")).toHaveCount(2);
  // The outcome draft waits for the owner.
  await expect(panel.getByText("Its outcome draft is below.")).toBeVisible();
  await expect(composer.getByLabel("Message")).toBeEnabled();
  await noSeriousViolations(page, "room after the run");

  if (!wasOn) {
    await page.goto("/settings");
    const off = page.getByRole("switch", { name: "Rooms" });
    await off.click();
    await expect(off).toHaveAttribute("aria-checked", "false");
  }
});
