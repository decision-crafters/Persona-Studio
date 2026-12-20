import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import {
  addFakeToolSource,
  createPersona,
  openRoomPanel,
  signIn,
} from "./helpers";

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
  await openRoomPanel(page, "Room run");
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

  await expect(panel.getByText("Agree on a lamp schedule")).toBeVisible();
  const composer = page.getByRole("form", { name: "Message the room" });

  // Leave and come back: the run carried on without the page.
  await page.goto("/rooms");
  await page.goto(roomUrl);
  await openRoomPanel(page, "Room run");
  await expect(
    panel.getByText(/ended after \d+ rounds?: it reached its round limit/),
  ).toBeVisible({ timeout: 90_000 });
  await expect(panel.getByText("ended after 2 rounds")).toBeVisible();
  const transcript = page.getByRole("region", { name: "Room conversation" });
  // The goal is the first message, and both members replied in each round.
  await expect(
    transcript.getByText("Agree on a lamp schedule", { exact: true }),
  ).toBeVisible();
  await expect(transcript.getByText("Run Keeper")).toHaveCount(2);
  await expect(transcript.getByText("Run Gardener")).toHaveCount(2);
  // The outcome draft waits for the owner.
  await expect(panel.getByText("Its outcome draft is below.")).toBeVisible();
  await expect(composer.getByLabel("Message")).toBeEnabled();
  await noSeriousViolations(page, "room after the run");

  // 003 US3 (FR-011): during a run, the owner's message joins the room without starting
  // an owner round; then Stop ends the run. The limit is high so the run is still going
  // when the owner's message lands (three rounds on the mock model could finish first);
  // Stop ends it after a few rounds, well inside the e2e reply limit (300).
  await panel.getByRole("button", { name: "Start a run" }).click();
  const again = page.getByRole("dialog", { name: "Start a run" });
  await again.getByLabel("Goal").fill("Plan the winter lamp hours");
  await again.getByLabel("Rounds (1–20)").fill("20");
  await again.getByRole("button", { name: "Start the run" }).click();
  await expect(again).toBeHidden();
  // #205: the Start button is gone, so focus goes to the run panel, not the page.
  const heading = panel.getByRole("heading", { name: "Room run" });
  await expect(heading).toBeFocused();
  await expect(
    panel.getByText("Anything you write in the room joins their next turns."),
  ).toBeVisible();
  await composer.getByLabel("Message").fill("Consider the storm season too.");
  await composer.getByRole("button", { name: "Send" }).click();
  await expect(composer.getByLabel("Message")).toHaveValue("");
  await expect(
    transcript.getByText("Consider the storm season too."),
  ).toBeVisible({ timeout: 15_000 });
  // No owner round started: the run is still the room's.
  await expect(
    panel.getByText("Anything you write in the room joins their next turns."),
  ).toBeVisible();
  await panel.getByRole("button", { name: "Stop" }).click();
  await expect(
    panel.getByText(/ended after \d+ rounds?: you stopped it/),
  ).toBeVisible({
    timeout: 30_000,
  });
  await expect(heading).toBeFocused();
  // #203: each round of the stopped run is labelled once, with the run's round limit,
  // even though the owner's message landed mid-run.
  const labels = await transcript
    .locator(".room-turn-label")
    .filter({ hasText: "Room run: Plan the winter lamp hours" })
    .allTextContents();
  expect(new Set(labels).size).toBe(labels.length);
  for (const label of labels) expect(label).toMatch(/· round \d+ of 20$/);

  // 003 US5: the room's run history, newest first, each run linked to its rounds and
  // its outcome draft.
  const past = panel.getByRole("list", { name: "Past runs" });
  await expect(past.getByRole("listitem")).toHaveCount(2);
  const [latest, earlier] = [
    past.getByRole("listitem").nth(0),
    past.getByRole("listitem").nth(1),
  ];
  await expect(latest).toContainText("Plan the winter lamp hours");
  await expect(latest).toContainText("Started by you");
  await expect(latest).toContainText("Ended: you stopped it");
  await expect(earlier).toContainText("Agree on a lamp schedule");
  await expect(earlier).toContainText("2 rounds");
  await expect(earlier).toContainText("Ended: it reached its round limit");
  await noSeriousViolations(page, "room with its run history");
  await earlier.getByRole("link", { name: "See its rounds" }).click();
  await expect(page).toHaveURL(/#run-[0-9a-f-]{36}$/);
  await expect(
    transcript.getByText("Room run: Agree on a lamp schedule · round 1 of 2"),
  ).toBeVisible();
  await expect(
    transcript.getByText("Room run: Agree on a lamp schedule · round 2 of 2"),
  ).toBeVisible();
  await earlier.getByRole("link", { name: "See its outcome" }).click();
  await expect(page).toHaveURL(/#outcome-[0-9a-f-]{36}$/);
  await expect(
    page.getByRole("tab", { name: "Outcome", selected: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("group", { name: "Draft outcome" }),
  ).toBeVisible();

  if (!wasOn) {
    await page.goto("/settings");
    const off = page.getByRole("switch", { name: "Rooms" });
    await off.click();
    await expect(off).toHaveAttribute("aria-checked", "false");
  }
});

/** 003 US2 runs only once the owner's Q14 review turns the approval pause on. */
const approvalsOn = /^export const ROOM_RUN_APPROVALS_REVIEWED = true;$/m.test(
  readFileSync("lib/server/mcp/policy.ts", "utf8"),
);

test("a tool card pauses the run until the owner decides, from the room or the inbox", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  test.skip(!approvalsOn, "the approval pause is off until its Q14 review");
  test.setTimeout(180_000);
  await signIn(page);
  const editor = await createPersona(page, "Pause Keeper");
  await page.goto(editor.replace("tab=knowledge", "tab=tools"));
  await addFakeToolSource(page);
  await page
    .getByLabel("Fake notes · lookup_note permission")
    .selectOption("approval");
  await createPersona(page, "Pause Gardener");

  await page.goto("/settings");
  const toggle = page.getByRole("switch", { name: "Rooms" });
  await expect(toggle).toBeEnabled();
  const wasOn = (await toggle.getAttribute("aria-checked")) === "true";
  if (!wasOn) await toggle.click();
  await expect(page.getByText("Rooms are on.")).toBeVisible();

  await page.goto("/rooms");
  await page.getByRole("button", { name: "New room" }).click();
  const create = page.getByRole("dialog", { name: "New room" });
  await create.getByLabel("Name").fill("Pause room");
  await create.getByLabel("Pause Keeper").check();
  await create.getByLabel("Pause Gardener").check();
  await create.getByRole("button", { name: "Create room" }).click();
  await expect(page).toHaveURL(/\/rooms\/[0-9a-f-]{36}$/);
  const roomUrl = page.url();
  await openRoomPanel(page, "Room run");
  const panel = page.getByRole("region", { name: "Room run" });
  const transcript = page.getByRole("region", { name: "Room conversation" });

  const startRun = async () => {
    await panel.getByRole("button", { name: "Start a run" }).click();
    const dialog = page.getByRole("dialog", { name: "Start a run" });
    await dialog.getByLabel("Goal").fill("Check the note about the lamp");
    await dialog.getByLabel("Rounds (1–20)").fill("1");
    await dialog.getByRole("button", { name: "Start the run" }).click();
    await expect(dialog).toBeHidden();
    await expect(panel.getByText("Waiting for you")).toBeVisible({
      timeout: 60_000,
    });
  };

  // From the room: the card in the conversation; Decline, and the run carries on.
  await startRun();
  await expect(
    panel.getByText("Nothing else runs until you approve"),
  ).toBeVisible();
  // The owner can still write (PR4): a message would join the run's next turns.
  await expect(
    page.getByRole("form", { name: "Message the room" }).getByLabel("Message"),
  ).toBeEnabled();
  await noSeriousViolations(page, "room with a paused run");
  await transcript.getByRole("button", { name: "Decline" }).click();
  await expect(
    panel.getByText(/ended after \d+ rounds?: it reached its round limit/),
  ).toBeVisible({
    timeout: 60_000,
  });

  // From the inbox: the paused room run, its tool and arguments; Approve.
  await startRun();
  await page.goto("/runs");
  const needsYou = page.getByRole("region", { name: "Needs you" });
  await expect(needsYou.getByText("Pause room")).toBeVisible();
  await expect(needsYou.getByText("lookup_note")).toBeVisible();
  await noSeriousViolations(page, "runs inbox with a paused room run");
  await needsYou.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(needsYou.getByText("Pause room")).toBeHidden({
    timeout: 30_000,
  });
  await page.goto(roomUrl);
  await openRoomPanel(page, "Room run");
  await expect(
    panel.getByText(/ended after \d+ rounds?: it reached its round limit/),
  ).toBeVisible({
    timeout: 60_000,
  });
  await expect(transcript.getByText("From the note:")).toBeVisible();

  if (!wasOn) {
    await page.goto("/settings");
    const off = page.getByRole("switch", { name: "Rooms" });
    await off.click();
    await expect(off).toHaveAttribute("aria-checked", "false");
  }
});

test("schedule a room: Run now starts a room run that the schedule follows", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  test.setTimeout(120_000);
  await signIn(page);
  await createPersona(page, "Sched Keeper");
  await createPersona(page, "Sched Gardener");
  await page.goto("/settings");
  const toggle = page.getByRole("switch", { name: "Rooms" });
  await expect(toggle).toBeEnabled();
  const wasOn = (await toggle.getAttribute("aria-checked")) === "true";
  if (!wasOn) await toggle.click();
  await expect(page.getByText("Rooms are on.")).toBeVisible();

  await page.goto("/rooms");
  await page.getByRole("button", { name: "New room" }).click();
  const create = page.getByRole("dialog", { name: "New room" });
  await create.getByLabel("Name").fill("Scheduled room");
  await create.getByLabel("Sched Keeper").check();
  await create.getByLabel("Sched Gardener").check();
  await create.getByRole("button", { name: "Create room" }).click();
  await expect(page).toHaveURL(/\/rooms\/[0-9a-f-]{36}$/);

  // 003 US4: the room's own schedules.
  await openRoomPanel(page, "Schedules");
  const schedules = page.getByRole("region", { name: "Room schedules" });
  await expect(schedules.getByText("No schedules yet.")).toBeVisible();
  await schedules.getByRole("button", { name: "New schedule" }).click();
  const dialog = page.getByRole("dialog", { name: "New schedule" });
  await dialog.getByLabel("Name").fill("Weekly priorities");
  await dialog.getByLabel("Goal").fill("Agree this week's lamp priorities");
  await dialog.getByRole("radio", { name: "Weekdays" }).check();
  await dialog.getByLabel("Time", { exact: true }).fill("08:00");
  await dialog.getByLabel("Time zone").selectOption("Europe/London");
  await expect(dialog.getByLabel("Repeat until a goal is met")).toHaveCount(0);
  await dialog.getByLabel("Rounds (1–20)").fill("1");
  await noSeriousViolations(page, "room schedule dialog", '[role="dialog"]');
  await dialog.getByRole("button", { name: "Save schedule" }).click();
  await expect(dialog).toBeHidden();
  const schedule = page.getByRole("region", {
    name: "Schedule Weekly priorities",
  });
  await expect(schedule).toContainText(
    "Goal: Agree this week's lamp priorities · up to 1 rounds",
  );
  await noSeriousViolations(page, "room with its schedule");

  await schedule.getByRole("button", { name: "Run now" }).click();
  const run = schedule.getByRole("listitem").first();
  await expect(run).toContainText("Run 1 · Completed", { timeout: 60_000 });
  await page.reload();
  await openRoomPanel(page, "Room run");
  const panel = page.getByRole("region", { name: "Room run" });
  await expect(
    panel.getByText(/ended after \d+ rounds?: it reached its round limit/),
  ).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "Room conversation" })
      .getByText("Agree this week's lamp priorities", { exact: true }),
  ).toBeVisible();

  if (!wasOn) {
    await page.goto("/settings");
    const off = page.getByRole("switch", { name: "Rooms" });
    await off.click();
    await expect(off).toHaveAttribute("aria-checked", "false");
  }
});
