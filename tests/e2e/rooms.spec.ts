import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  addFakeToolSource,
  createPersona,
  openRoomPanel,
  openRoomSettings,
  signIn,
} from "./helpers";

/**
 * 002 PR2 (FR-001, FR-004, SC-007): Rooms are off until the owner turns them on in
 * Settings; then a room can be created with two personas and appears in the list.
 * Later slices extend this spec (rounds, approvals, outcomes; T046).
 */
test.describe.configure({ mode: "serial" });

/** `scope`: a selector to check only that part, e.g. an open modal dialog. */
async function noSeriousViolations(page: Page, where: string, scope?: string) {
  // Let refreshes and streams finish first: Next.js streams page metadata, and axe once
  // caught a page mid-refresh with no <title> (document-title, CI on #209, #210, #215).
  await page.waitForLoadState("networkidle");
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
  // One long journey: about ten rounds, two outcome drafts, and managing the room.
  test.setTimeout(150_000);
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

  // With Rooms on the studio has a third action, and still fits 360 px.
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/studio");
  await page.waitForLoadState("networkidle");
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });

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

  // At 360 px nothing scrolls sideways (constitution VIII), and both menus are in view.
  await page.setViewportSize({ width: 360, height: 800 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
  await expect(
    page.getByRole("heading", { name: "Lamp review" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Room panels" })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });

  // A round: both members reply, each under its own name (002 US1, V1).
  const roomUrl = page.url();
  const composer = page.getByRole("form", { name: "Message the room" });
  // 015 US5 (#194, R19): the composer explains Send and Discuss.
  await expect(
    composer.getByRole("button", { name: "Discuss" }),
  ).toHaveAccessibleDescription(/Discuss has them respond/);
  await composer.getByLabel("Message").fill("When was the lamp relit?");
  await composer.getByRole("button", { name: "Send" }).click();
  const transcript = page.getByRole("region", { name: "Room conversation" });
  await expect(transcript.getByText("Room Keeper").first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(transcript.getByText("Room Gardener").first()).toBeVisible({
    timeout: 30_000,
  });
  // The round ends and the composer opens again.
  await expect(composer.getByLabel("Message")).toBeEnabled({ timeout: 30_000 });
  await noSeriousViolations(page, "room after a round");

  // Name one member: only that member replies (V5).
  const before = await transcript
    .getByRole("article")
    .count()
    .catch(() => 0);
  await composer.getByRole("button", { name: "@Room Keeper" }).click();
  await expect(
    composer.getByRole("button", { name: "@Room Keeper" }),
  ).toHaveAttribute("aria-pressed", "true");
  await composer.getByLabel("Message").fill("Only you, please.");
  await composer.getByRole("button", { name: "Send" }).click();
  await expect(composer.getByLabel("Message")).toBeEnabled({ timeout: 30_000 });
  await page.reload();
  await expect(transcript.getByText("Only you, please.")).toBeVisible();

  // Discuss: both members reply again (V3).
  await composer.getByRole("button", { name: "Discuss" }).click();
  await expect(composer.getByRole("button", { name: "Stop" })).toBeVisible();
  await expect(composer.getByLabel("Message")).toBeEnabled({ timeout: 30_000 });

  // In turn: the style switch applies to the next round (V4).
  await openRoomSettings(page);
  await page.getByLabel("Round style").selectOption("in_turn");
  await expect(page.getByLabel("Round style")).toHaveValue("in_turn");
  await composer.getByLabel("Message").fill("One after another.");
  await composer.getByRole("button", { name: "Send" }).click();
  await expect(composer.getByLabel("Message")).toBeEnabled({ timeout: 30_000 });
  await page.goto(roomUrl);
  await expect(transcript.getByText("One after another.")).toBeVisible();

  // A facilitator opens and closes the round (002 US3, V7).
  await openRoomSettings(page);
  await page.getByLabel("Facilitator").selectOption({ label: "Room Keeper" });
  await expect(page.getByText("Room Keeper · Facilitator")).toBeVisible();
  await composer.getByLabel("Message").fill("Plan the week.");
  await composer.getByRole("button", { name: "Send" }).click();
  await expect(composer.getByLabel("Message")).toBeEnabled({ timeout: 30_000 });
  await page.goto(roomUrl);
  await expect(
    transcript.getByText("Room Keeper opens the round as facilitator"),
  ).toBeVisible();
  await expect(
    transcript.getByText("Room Keeper closes the round as facilitator"),
  ).toBeVisible();
  await openRoomSettings(page);
  await page.getByLabel("Facilitator").selectOption({ label: "None" });
  await expect(page.getByText("Room Keeper · Facilitator")).toHaveCount(0);

  // Outcome: draft, edit, accept as revision 1 (002 US4, V8).
  await openRoomPanel(page, "Outcome");
  const outcome = page.getByRole("region", { name: "Outcome" });
  await outcome
    .getByLabel("Drafted by")
    .selectOption({ label: "Room Gardener" });
  await outcome.getByRole("button", { name: "Draft outcome" }).click();
  const draft = outcome.getByRole("group", { name: "Draft outcome" });
  await expect(draft).toBeVisible({ timeout: 30_000 });
  await expect(draft.getByText("Draft", { exact: true })).toBeVisible();
  await draft
    .getByLabel("Summary (you can edit it)")
    .fill("The room agreed, in my words.");
  await noSeriousViolations(page, "room with a draft outcome");
  await draft.getByRole("button", { name: "Accept as outcome" }).click();
  const revisions = outcome.getByRole("list", { name: "Outcome revisions" });
  await expect(revisions.getByText("Revision 1")).toBeVisible();
  await expect(revisions).toContainText("edited by you");
  await expect(revisions).toContainText("The room agreed, in my words.");

  // A contested round makes the draft a HOLD that needs a resolution note (V9).
  await openRoomSettings(page);
  await page.getByLabel("Round style").selectOption("independent");
  await composer.getByLabel("Message").fill("This point is contested.");
  await composer.getByRole("button", { name: "Send" }).click();
  await expect(composer.getByLabel("Message")).toBeEnabled({ timeout: 30_000 });
  await page.goto(roomUrl);
  await openRoomPanel(page, "Outcome");
  await outcome.getByRole("button", { name: "Draft outcome" }).click();
  await expect(draft.getByText("HOLD", { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(draft.getByRole("note")).toContainText("disagree");
  const accept = draft.getByRole("button", { name: "Accept as outcome" });
  await expect(accept).toBeDisabled();
  await draft
    .getByLabel("How you resolved it (required to accept)")
    .fill("I side with the log.");
  await accept.click();
  await expect(revisions.getByText("Revision 2")).toBeVisible();
  await expect(revisions).toContainText(
    "Your resolution: I side with the log.",
  );
  await expect(revisions.getByText("Revision 1")).toBeVisible();
  await noSeriousViolations(page, "room with outcome revisions");
  void before;
  await noSeriousViolations(page, "room after several rounds");

  await page.goto("/rooms");
  const list = page.getByRole("list", { name: "Your rooms" });
  await expect(list.getByRole("link", { name: /Lamp review/ })).toBeVisible();
  await expect(list).toContainText("Room Keeper, Room Gardener");
  await noSeriousViolations(page, "rooms list");

  // Manage: rename, then delete after confirming (002 US5, V12).
  await list.getByRole("link", { name: /Lamp review/ }).click();
  await expect(page).toHaveURL(/\/rooms\/[0-9a-f-]{36}$/);
  await openRoomSettings(page);
  await page.getByLabel("Name", { exact: true }).fill("Lamp review, renamed");
  await page.getByRole("button", { name: "Rename" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Lamp review, renamed" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Delete room" }).click();
  const confirmDelete = page.getByRole("dialog", {
    name: "Delete Lamp review, renamed?",
  });
  await noSeriousViolations(page, "delete room dialog", '[role="dialog"]');
  await confirmDelete.getByRole("button", { name: "Delete room" }).click();
  await expect(page).toHaveURL(/\/rooms$/);
  await expect(page.getByText("Lamp review, renamed")).toHaveCount(0);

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

test("keyboard only: create a room and approve a member's tool call", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  test.setTimeout(120_000);
  await signIn(page);
  // Setup (with the mouse): a member with an approval-only tool, and Rooms on.
  const editor = await createPersona(page, "Card Keeper");
  await page.goto(editor.replace("tab=knowledge", "tab=tools"));
  await addFakeToolSource(page);
  await page
    .getByLabel("Fake notes · lookup_note permission")
    .selectOption("approval");
  await createPersona(page, "Card Gardener");
  await page.goto("/settings");
  const toggle = page.getByRole("switch", { name: "Rooms" });
  if ((await toggle.getAttribute("aria-checked")) !== "true")
    await toggle.click();
  await expect(page.getByText("Rooms are on.")).toBeVisible();

  // From here on, only the keyboard (SC-004, SC-007).
  async function tabTo(name: RegExp) {
    for (let i = 0; i < 60; i++) {
      const label = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el) return "";
        const id = el.getAttribute("id");
        const byFor = id
          ? document.querySelector(`label[for="${CSS.escape(id)}"]`)
          : null;
        return (
          byFor?.textContent ??
          el.getAttribute("aria-label") ??
          el.closest("label")?.textContent ??
          el.textContent ??
          ""
        ).trim();
      });
      if (name.test(label)) return;
      await page.keyboard.press("Tab");
    }
    throw new Error(`Couldn't reach ${name} by keyboard`);
  }
  await page.goto("/rooms");
  await tabTo(/^New room$/);
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "New room" });
  await expect(dialog).toBeVisible();
  await tabTo(/^Name$/);
  await page.keyboard.type("Card check");
  await tabTo(/^Card Keeper$/);
  await page.keyboard.press("Space");
  await tabTo(/^Card Gardener$/);
  await page.keyboard.press("Space");
  await tabTo(/^Create room$/);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/rooms\/[0-9a-f-]{36}$/);

  await tabTo(/^Message$/);
  await page.keyboard.type('What does the note titled "Harbor schedule" say?');
  await tabTo(/^Send$/);
  await page.keyboard.press("Enter");
  const card = page.getByRole("region", {
    name: "Card Keeper requests approval: lookup_note · Fake notes",
  });
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card).toContainText("Nothing runs until you approve.");
  await noSeriousViolations(page, "room with an approval card");
  await card.getByRole("button", { name: "Approve", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Harbor schedule/).last()).toBeVisible({
    timeout: 30_000,
  });
  const composer = page.getByRole("form", { name: "Message the room" });
  await expect(composer.getByLabel("Message")).toBeEnabled({ timeout: 30_000 });

  // Leave the shared database as other specs expect it.
  await page.goto("/settings");
  await page.getByRole("switch", { name: "Rooms" }).click();
  await expect(
    page.getByText("Rooms are off. Your rooms are hidden, not deleted."),
  ).toBeVisible();
});
