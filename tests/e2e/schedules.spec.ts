import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { addFakeToolSource, createPersona, fakeMcp, signIn } from "./helpers";

/**
 * 012 PR9a (T049, T050, T080, T082; quickstart Q1–Q4, Q16, Q18, Q20): the Schedules tab,
 * Run now, the Runs inbox and the sidebar count. The e2e server has no CRON_SECRET, so the
 * tab shows the not-configured notice and runs start only with Run now.
 */
test.describe.configure({ mode: "serial" });
test.use({ timezoneId: "Europe/London" });

async function noSeriousViolations(page: Page, where: string) {
  // Next streams the page title after the shell; check once it's there, so axe doesn't
  // race it (CI saw `document-title` here). A page that never gets a title still fails.
  // Let refreshes and streams finish first: Next.js streams page metadata, and axe once
  // caught a page mid-refresh with no <title> (document-title, CI on #209, #210, #215).
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveTitle(/Persona Studio/);
  // A finished chat reply calls router.refresh(), which can briefly clear the title while
  // axe runs (CI, 2026-11-18). Scan again until clean: a violation that persists for 10 s
  // still fails, and the failure shows the last scan's findings.
  await expect
    .poll(
      async () => {
        const r = await new AxeBuilder({ page }).analyze();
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

async function newSchedule(
  page: Page,
  fields: {
    name: string;
    instructions: string;
    repeats?: "Daily" | "Weekdays";
    goal?: { text: string; maxRuns: string };
  },
) {
  await page.getByRole("button", { name: "New schedule" }).click();
  const dialog = page.getByRole("dialog", { name: "New schedule" });
  await dialog.getByLabel("Name").fill(fields.name);
  await dialog.getByLabel("Instructions").fill(fields.instructions);
  await dialog
    .getByRole("radio", { name: fields.repeats ?? "Weekdays" })
    .check();
  await dialog.getByLabel("Time", { exact: true }).fill("08:00");
  await dialog.getByLabel("Time zone").selectOption("Europe/London");
  if (fields.goal) {
    await dialog.getByLabel("Repeat until a goal is met").check();
    await dialog.getByLabel("Goal", { exact: true }).fill(fields.goal.text);
    await dialog.getByLabel("Maximum runs").fill(fields.goal.maxRuns);
  }
  await dialog.getByRole("button", { name: "Save schedule" }).click();
  await expect(dialog).toBeHidden();
  return page.getByRole("region", { name: `Schedule ${fields.name}` });
}

test("create a schedule, run it now, open the run, disable it", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  const editor = await createPersona(page, "Schedule Keeper");
  await page.goto(editor.replace("tab=knowledge", "tab=schedules"));
  await expect(page.getByRole("tab", { name: "Schedules" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  // No CRON_SECRET on the e2e server: only Run now starts runs.
  await expect(
    page.getByText(/Scheduled times won't run until CRON_SECRET is set/),
  ).toBeVisible();
  await expect(page.getByText("No schedules yet.")).toBeVisible();

  const schedule = await newSchedule(page, {
    name: "Morning briefing",
    instructions: "Summarise what you know about the lighthouse.",
  });
  await expect(schedule).toContainText("Weekdays at 08:00 (Europe/London)");
  await expect(schedule).toContainText(/Next run: about /);
  await expect(schedule.getByRole("switch", { name: "Enabled" })).toBeChecked();
  await noSeriousViolations(page, "schedules tab");

  await schedule.getByRole("button", { name: "Run now" }).click();
  await expect(page.getByRole("status")).toContainText("Run started");
  const run = schedule.getByRole("listitem").first();
  await expect(run).toContainText("Run 1 · Completed", { timeout: 30_000 });
  await run.getByRole("link", { name: "Open conversation" }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await expect(
    page.getByText("Summarise what you know about the lighthouse."),
  ).toBeVisible();

  await page.goBack();
  const again = page.getByRole("region", { name: "Schedule Morning briefing" });
  await again.getByRole("switch", { name: "Enabled" }).click();
  await expect(
    again.getByRole("switch", { name: "Enabled" }),
  ).not.toBeChecked();
  await expect(again).toContainText("Disabled");
  await page.reload();
  await expect(
    page
      .getByRole("region", { name: "Schedule Morning briefing" })
      .getByRole("switch", { name: "Enabled" }),
  ).not.toBeChecked();
});

test("a run that waits for an approval shows in the sidebar and the inbox", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  const editor = await createPersona(page, "Inbox Keeper");
  await page.goto(editor.replace("tab=knowledge", "tab=tools"));
  await addFakeToolSource(page);
  await page
    .getByLabel("Fake notes · lookup_note permission")
    .selectOption("approval");
  await expect(
    page.getByLabel("Fake notes · lookup_note permission"),
  ).toHaveValue("approval");

  await page.goto(editor.replace("tab=knowledge", "tab=schedules"));
  // The review literal (SCHEDULE_PREAPPROVAL_REVIEWED) is on since T048: the tab no longer
  // says pre-approval is unavailable, and the form offers the enabled read tools. This
  // schedule pre-approves nothing, so its run still waits for the card below.
  await expect(
    page.getByText(/Pre-approving tools isn't available yet/),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "New schedule" }).click();
  const form = page.getByRole("dialog", { name: "New schedule" });
  await expect(
    form.getByRole("group", {
      name: "Tools this schedule may use without asking",
    }),
  ).toBeVisible();
  await expect(form.getByRole("checkbox")).not.toHaveCount(0);
  await form.getByRole("button", { name: "Cancel" }).click();
  await expect(form).toBeHidden();
  const schedule = await newSchedule(page, {
    name: "Harbor check",
    instructions: 'What does the note titled "Harbor schedule" say?',
  });
  await schedule.getByRole("button", { name: "Run now" }).click();
  await expect(schedule.getByRole("listitem").first()).toContainText(
    "Waiting for you",
    { timeout: 30_000 },
  );

  await page.goto("/runs");
  await expect(
    page.getByRole("link", { name: "Runs 1 waiting for you" }),
  ).toBeVisible();
  const needsYou = page.getByRole("region", { name: "Needs you" });
  const row = needsYou
    .getByRole("listitem")
    .filter({ hasText: "Harbor check" });
  await expect(row).toContainText("Inbox Keeper");
  await expect(row).toContainText(/Waiting for your approval until /);
  await noSeriousViolations(page, "runs inbox");

  await row.getByRole("link", { name: "Open conversation" }).click();
  // PR9b: the run's banner says what it is and what it's waiting for.
  const banner = page.getByRole("region", { name: "Scheduled run" });
  await expect(banner).toContainText("Scheduled run · Harbor check · Run 1");
  await expect(banner).toContainText(/Waiting for your approval until /);
  const card = page.getByRole("region", {
    name: "Inbox Keeper requests approval: lookup_note · Fake notes",
  });
  await card.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByText(/Approved by you .* completed/)).toBeVisible({
    timeout: 20_000,
  });
  await expect(banner).toContainText("Completed", { timeout: 20_000 });
  // The conversation list labels run conversations.
  await page
    .getByRole("button", { name: "Conversations", exact: true })
    .click();
  await expect(
    page
      .getByRole("complementary", { name: "Conversations" })
      .getByText("Scheduled", { exact: true })
      .first(),
  ).toBeVisible();

  await page.goto("/runs");
  await expect(
    page.getByRole("link", { name: "Runs", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: "Needs you" })).toContainText(
    "Nothing is waiting for you.",
  );
  await expect(
    page
      .getByRole("region", { name: "History" })
      .getByRole("listitem")
      .filter({ hasText: "Harbor check" }),
  ).toContainText("Completed");
});

test("goal mode and a webhook", async ({ page }, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  const editor = await createPersona(page, "Goal Keeper");
  await page.goto(editor.replace("tab=knowledge", "tab=schedules"));
  const schedule = await newSchedule(page, {
    name: "Index the archive",
    instructions: "Index a few more notes.",
    repeats: "Daily",
    goal: { text: "Finish the archive index.", maxRuns: "3" },
  });
  await expect(schedule).toContainText(
    "Goal: Finish the archive index. · 0 of 3 runs",
  );

  await schedule.getByRole("button", { name: "Webhook" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Send results to a webhook",
  });
  // The fake MCP server stands in for a receiver (loopback is allowed in e2e).
  const hook = fakeMcp.url.replace(/\/mcp$/, "/hook");
  await dialog.getByLabel("Webhook URL").fill(hook);
  await dialog.getByRole("checkbox", { name: "Completed" }).check();
  await dialog.getByRole("button", { name: "Save webhook" }).click();
  const secret = dialog.getByLabel("Signing secret");
  await expect(secret).toHaveValue(/^whsec_/);
  const value = await secret.inputValue();
  await noSeriousViolations(page, "webhook dialog");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(schedule).toContainText(
    `Webhook: ${new URL(hook).host} · completed`,
  );
  // The secret is shown once and never again: not in the markup, and not in any input's
  // live value (a controlled input keeps it as a property, not an attribute).
  const anywhere = async () =>
    (await page.content()).includes(value) ||
    (await page
      .locator("input, textarea")
      .evaluateAll(
        (els, v) => els.some((e) => (e as HTMLInputElement).value.includes(v)),
        value,
      ));
  expect(await anywhere()).toBe(false);
  await page.reload();
  expect(await anywhere()).toBe(false);

  await page
    .getByRole("region", { name: "Schedule Index the archive" })
    .getByRole("button", { name: "Test webhook" })
    .click();
  await expect(page.getByRole("status")).toContainText(
    /Test (delivered|not delivered)/,
  );
});

// T080 (quickstart Q20, FR-042): a run reports the goal met, the schedule stops and says
// on which run, and the owner can re-enable it.
test("goal met: the schedule stops, then the owner re-enables it", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  const editor = await createPersona(page, "Goal Reporter");
  const tab = editor.replace("tab=knowledge", "tab=schedules");
  await page.goto(tab);
  // The mock model reports the goal met when the instructions ask it to.
  const schedule = await newSchedule(page, {
    name: "Finish the index",
    instructions: "Index the last notes. Report the goal met.",
    repeats: "Daily",
    goal: { text: "Finish the archive index.", maxRuns: "3" },
  });
  await schedule.getByRole("button", { name: "Run now" }).click();
  const run = schedule.getByRole("listitem").first();
  await expect(run).toContainText("Run 1 · Completed", { timeout: 30_000 });

  await run.getByRole("link", { name: "Open conversation" }).click();
  await expect(
    page.getByRole("region", { name: "Scheduled run" }),
  ).toContainText("Run 1 of 3");

  await page.goto(tab);
  const stopped = page.getByRole("region", {
    name: "Schedule Finish the index",
  });
  await expect(stopped).toContainText("Goal met on run 1");
  await expect(stopped).toContainText("1 of 3 runs");
  await expect(stopped).toContainText("No next run");
  const enabled = stopped.getByRole("switch", { name: "Enabled" });
  await expect(enabled).not.toBeChecked();

  // Re-enable: the outcome clears and the run count stays.
  await enabled.click();
  await expect(enabled).toBeChecked();
  await expect(stopped).not.toContainText("Goal met");
  await expect(stopped).toContainText("1 of 3 runs");
  await expect(stopped).toContainText(/Next run: about /);
  await noSeriousViolations(page, "goal met and re-enabled");
});

// A one-time schedule from the form: an empty date is explained plainly (it used to read
// "Invalid cadence"), and a picked date saves.
test("a one-time schedule: an empty date is explained, a picked date saves", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  const editor = await createPersona(page, "Once Keeper");
  await page.goto(editor.replace("tab=knowledge", "tab=schedules"));
  await page.getByRole("button", { name: "New schedule" }).click();
  const dialog = page.getByRole("dialog", { name: "New schedule" });
  await dialog.getByLabel("Name").fill("Ferry check");
  await dialog.getByLabel("Instructions").fill("Check the ferry timetable.");
  await dialog.getByRole("radio", { name: "Once" }).check();
  const when = dialog.getByLabel("Date and time");
  await expect(when).toHaveAttribute("required", "");

  await dialog.getByRole("button", { name: "Save schedule" }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "Choose a date and time for a one-time schedule.",
  );
  await expect(dialog).toBeVisible();

  await when.fill("2027-03-01T09:30");
  await dialog.getByLabel("Time zone").selectOption("Europe/London");
  await dialog.getByRole("button", { name: "Save schedule" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("region", { name: "Schedule Ferry check" }),
  ).toContainText("Once on 2027-03-01 at 09:30");
});

test("keyboard only: create a schedule and reach the inbox", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  const editor = await createPersona(page, "Keyboard Keeper");
  await page.goto(editor.replace("tab=knowledge", "tab=schedules"));
  const trigger = page.getByRole("button", { name: "New schedule" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "New schedule" });
  await expect(dialog).toBeVisible();

  // Tab (never click) to each control.
  async function tabTo(name: RegExp) {
    for (let i = 0; i < 40; i++) {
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
  await tabTo(/^Name$/);
  await page.keyboard.type("Keyboard check");
  await tabTo(/^Instructions$/);
  await page.keyboard.type("Say hello.");
  await tabTo(/^Save schedule$/);
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("region", { name: "Schedule Keyboard check" }),
  ).toBeVisible();
  // Focus goes back to the button that opened the dialog.
  await expect(trigger).toBeFocused();

  // The sidebar's Runs link is reachable and opens the inbox.
  await page.getByRole("link", { name: /^Runs/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/runs$/);
  await expect(page.getByRole("heading", { name: "Runs" })).toBeVisible();
});

test("a proposal card: edit and accept creates the schedule; reject creates none", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  const editor = await createPersona(page, "Proposal Keeper");
  await page.goto(editor.replace(/\/edit\?tab=knowledge$/, ""));
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  const ask = async (text: string) => {
    await page.getByRole("textbox", { name: "Message" }).fill(text);
    await page.getByRole("button", { name: "Send message" }).click();
  };

  await ask("Schedule a check on 2027-01-15T09:00 please.");
  const card = page
    .getByRole("region", { name: "Proposal Keeper proposes a schedule" })
    .last();
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(card).toContainText("Once on 2027-01-15 at 09:00");
  await noSeriousViolations(page, "proposal card");
  await card.getByRole("button", { name: "Edit" }).click();
  await card.getByLabel("Name").fill("Ferry follow-up");
  await card.getByRole("button", { name: "Accept" }).click();
  await expect(card).toContainText("Accepted: the schedule was created.");

  await ask("Schedule a check on 2027-02-01T09:00 please.");
  const second = page
    .getByRole("region", { name: "Proposal Keeper proposes a schedule" })
    .last();
  await expect(second).toContainText("Once on 2027-02-01 at 09:00", {
    timeout: 20_000,
  });
  await second.getByRole("button", { name: "Reject" }).click();
  await expect(second).toContainText("Rejected. Nothing was created.");

  await page.goto(editor.replace("tab=knowledge", "tab=schedules"));
  await expect(
    page.getByRole("region", { name: "Schedule Ferry follow-up" }),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: /^Schedule / })).toHaveCount(1);
});

test("a run's banner shows its summary, and the next-time note can be edited", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  const editor = await createPersona(page, "Note Keeper");
  await page.goto(editor.replace("tab=knowledge", "tab=schedules"));
  const schedule = await newSchedule(page, {
    name: "Daily note",
    instructions: "Say hello to the harbor.",
  });
  await schedule.getByRole("button", { name: "Run now" }).click();
  const run = schedule.getByRole("listitem").first();
  await expect(run).toContainText("Run 1 · Completed", { timeout: 30_000 });
  await run.getByRole("link", { name: "Open conversation" }).click();
  const banner = page.getByRole("region", { name: "Scheduled run" });
  await expect(banner).toContainText("Completed");
  await expect(banner).toContainText("Summary:");
  await banner
    .getByLabel("Note for the next run")
    .fill("Check the ferry first.");
  await banner.getByRole("button", { name: "Save note" }).click();
  await expect(banner.getByRole("status")).toContainText("Note saved.");
  await page.reload();
  await expect(
    page
      .getByRole("region", { name: "Scheduled run" })
      .getByLabel("Note for the next run"),
  ).toHaveValue("Check the ferry first.");
  await noSeriousViolations(page, "run conversation");
});
