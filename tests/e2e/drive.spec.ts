import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  addFakeDriveSource,
  createPersona,
  fakeDrive,
  signIn,
} from "./helpers";

/**
 * 006 US1 (T019; quickstart D1–D3): with no Drive source the Knowledge tab says to
 * connect one; with the fake Drive server connected, the owner adds two files, they
 * become ready, and a cited answer's source panel links back to the file in Drive.
 */
test.describe.configure({ mode: "serial" });

/** Set by the first test, used by the US2 test (serial). */
let editorUrl = "";
let chatUrl = "";

/** The fake Drive's test-only control (tests/fake-mcp/server.ts `/__drive`). */
async function driveControl(
  body: Record<string, unknown>,
): Promise<{ created: string[] }> {
  const res = await fetch(fakeDrive.url.replace(/\/mcp$/, "/__drive"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(res.ok).toBe(true);
  return (await res.json()) as { created: string[] };
}

const READ_TOOLS = [
  "search_files",
  "get_file_metadata",
  "read_file_content",
  "list_recent_files",
];

async function noSeriousViolations(page: Page, where: string) {
  // Let refreshes and streams finish first: Next.js streams page metadata, and axe once
  // caught a page mid-refresh with no <title> (document-title, CI on #209, #210, #215).
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveTitle(/Persona Studio/);
  const r = await new AxeBuilder({ page }).analyze();
  const bad = r.violations
    .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
    .map((v) => ({ where, id: v.id, nodes: v.nodes.map((n) => n.html) }));
  expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
}

test("add Drive files as knowledge and open a citation in Drive", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  const editor = await createPersona(page, "Drive Keeper");
  editorUrl = editor;

  // D1: no Drive source yet.
  await page.getByRole("button", { name: "Add from Google Drive" }).click();
  const hint = page
    .getByRole("note")
    .filter({ hasText: "Connect Google Drive" });
  await expect(hint).toBeVisible();
  await expect(hint.getByRole("link", { name: "Tools tab" })).toHaveAttribute(
    "href",
    /\/edit\?tab=tools$/,
  );

  // Connect the fake Drive and turn its read tools on.
  await page.goto(editor.replace("tab=knowledge", "tab=tools"));
  await addFakeDriveSource(page);
  const source = page.getByRole("region", { name: "Tool source Fake Drive" });
  for (const name of READ_TOOLS)
    await source
      .getByLabel(`Fake Drive · ${name} permission`)
      .selectOption("approval");
  await page.reload();
  for (const name of READ_TOOLS)
    await expect(
      page.getByLabel(`Fake Drive · ${name} permission`),
    ).toHaveValue("approval");

  // D2: pick two files; the spreadsheet can't be ticked.
  await page.goto(editor);
  await page.getByRole("button", { name: "Add from Google Drive" }).click();
  const dialog = page.getByRole("dialog", { name: "Add from Google Drive" });
  await expect(dialog.getByRole("list", { name: "Drive files" })).toBeVisible();
  await expect(dialog.getByLabel("Keeper's log")).toBeVisible({
    timeout: 20_000,
  });
  await expect(dialog.getByLabel("Visitor counts")).toBeDisabled();
  await expect(dialog.getByText("Not supported yet").first()).toBeVisible();
  await noSeriousViolations(page, "Drive picker");
  await dialog.getByLabel("Keeper's log").check();
  await dialog.getByLabel("Orchard notes.txt").check();
  await dialog.getByRole("button", { name: "Add 2 files" }).click();
  await expect(dialog).toBeHidden({ timeout: 20_000 });

  for (const title of ["Keeper's log", "Orchard notes.txt"]) {
    const row = page.locator(".source-row").filter({ hasText: title });
    await expect(row.getByText(/^Ready/)).toBeVisible({ timeout: 30_000 });
    await expect(
      row.getByRole("link", { name: `Open ${title} in Google Drive` }),
    ).toHaveAttribute("href", /^https:\/\/drive\.google\.com\//);
    await expect(row.getByRole("button", { name: "Replace" })).toHaveCount(0);
  }
  await noSeriousViolations(page, "Knowledge tab with Drive sources");

  // D3: the same file shows as already added.
  await page.getByRole("button", { name: "Add from Google Drive" }).click();
  await expect(dialog.getByLabel("Keeper's log")).toBeDisabled({
    timeout: 20_000,
  });
  await expect(dialog.getByText("Already added").first()).toBeVisible();
  // Searching stays in the dialog: it never submits the persona editor's form around it
  // (live check, 2026-11-16: a search saved the persona and left the page).
  const searchBox = dialog.getByLabel("Search Drive by file name");
  await searchBox.fill("Orchard");
  await searchBox.press("Enter");
  await expect(dialog.getByLabel("Orchard notes.txt")).toBeVisible({
    timeout: 20_000,
  });
  await dialog.getByRole("button", { name: "Search", exact: true }).click();
  await expect(dialog.getByLabel("Orchard notes.txt")).toBeVisible();
  await expect(page).toHaveURL(/\/edit\?tab=knowledge$/);
  await dialog.getByRole("button", { name: "Cancel" }).click();

  // A cited answer links back to Drive (FR-006).
  await page.goto(editor.replace(/\/edit\?tab=knowledge$/, ""));
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await page
    .getByRole("textbox", { name: "Message" })
    .fill("When was the lamp relit?");
  await page.getByRole("button", { name: "Send message" }).click();
  const chip = page.getByRole("button", { name: /^Citation 1: Keeper's log/ });
  await expect(chip).toBeVisible({ timeout: 30_000 });
  await chip.click();
  await expect(
    page.getByRole("link", { name: "Open in Google Drive" }),
  ).toHaveAttribute(
    "href",
    "https://drive.google.com/file/d/docLighthouseLog01/view",
  );
  chatUrl = page.url();
});

/**
 * 006 US2 (T029; quickstart D4–D5): Check now picks up a change (the old citation says
 * the source was updated), a file that lost access is removed with its reason and can be
 * dismissed, an expired sign-in pauses without removing anything, and the daily check
 * switch works by keyboard.
 */
test("keep Drive knowledge in step", async ({ page }, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  test.skip(!editorUrl, "needs the persona from the first test");
  await signIn(page);
  await page.goto(editorUrl);
  const drive = page.getByRole("region", { name: "Google Drive" });
  await expect(drive.getByRole("button", { name: "Check now" })).toBeVisible();

  // D4: a changed file becomes a new version.
  await driveControl({
    fileId: "docLighthouseLog01",
    patch: {
      text: "The keeper's log records that the lamp was relit on 9 June 1924.",
      modifiedTime: "2026-11-03T09:00:00.000Z",
    },
  });
  await drive.getByRole("button", { name: "Check now" }).click();
  await expect(drive.getByRole("status")).toHaveText("Drive check finished.", {
    timeout: 30_000,
  });
  await expect(drive.getByText(/1 updated/)).toBeVisible();
  await page.goto(chatUrl);
  await page
    .getByRole("button", { name: /^Citation 1: Keeper's log/ })
    .first()
    .click();
  await expect(
    page.getByText("Source updated since this answer."),
  ).toBeVisible();

  // D5: an expired sign-in pauses; nothing is removed.
  await page.goto(editorUrl);
  await driveControl({ requireAuth: "Bearer rotated" });
  try {
    await drive.getByRole("button", { name: "Check now" }).click();
    await expect(
      drive.getByRole("alert").filter({ hasText: "sign in again" }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      drive.getByRole("link", { name: "Open the Tools tab" }),
    ).toBeVisible();
    await expect(
      page.locator(".source-row").filter({ hasText: "Orchard notes.txt" }),
    ).toBeVisible();
  } finally {
    await driveControl({ requireAuth: "Bearer e2e-drive-token" });
  }

  // D5: a file that lost access is removed with its reason, then dismissed.
  await driveControl({
    fileId: "txtOrchardNotes01",
    patch: { accessRemoved: true },
  });
  await drive.getByRole("button", { name: "Check now" }).click();
  const removed = drive.getByRole("list", {
    name: "Removed from Google Drive",
  });
  await expect(
    removed.getByText(
      /Orchard notes\.txt was removed: deleted in Drive or no longer shared/,
    ),
  ).toBeVisible({ timeout: 30_000 });
  await expect(
    page.locator(".source-row").filter({ hasText: "Orchard notes.txt" }),
  ).toHaveCount(0);
  await noSeriousViolations(page, "Drive status");
  await removed
    .getByRole("button", { name: "Dismiss Orchard notes.txt" })
    .click();
  await expect(removed).toBeHidden();

  // The daily check switch, by keyboard.
  const daily = drive.getByRole("switch");
  await daily.focus();
  await page.keyboard.press("Space");
  await expect(drive.getByRole("status")).toHaveText("Daily Drive check off.");
  await expect(daily).not.toBeChecked();
});

/**
 * 006 US3 (T037; quickstart D6): a folder is previewed (add and skip) and added; a new
 * file in it waits for the owner; one confirmed, one declined, and the declined one
 * isn't offered again.
 */
test("add a Drive folder and review new files", async ({ page }, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  test.skip(!editorUrl, "needs the persona from the first test");
  await signIn(page);
  await page.goto(editorUrl);

  await page.getByRole("button", { name: "Add from Google Drive" }).click();
  const dialog = page.getByRole("dialog", { name: "Add from Google Drive" });
  await dialog
    .getByRole("button", { name: "Open folder Lighthouse research" })
    .click({ timeout: 20_000 });
  await dialog.getByRole("button", { name: "Add this folder" }).click();
  const preview = dialog.getByRole("region", {
    name: "Add folder Lighthouse research",
  });
  await expect(
    preview.getByRole("list", { name: "Files to add" }).getByRole("listitem"),
  ).toHaveCount(3);
  await expect(
    preview.getByRole("list", { name: "Files skipped" }),
  ).toContainText("Visitor counts: Not supported yet");
  await noSeriousViolations(page, "Folder preview");
  await preview.getByRole("button", { name: "Add folder" }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect(
    page.locator(".source-row").filter({ hasText: "Notes.md" }),
  ).toBeVisible();

  // Two new files appear in the folder; Check now proposes them.
  for (const [id, title] of [
    ["txtE2eFogNotes01", "Fog notes.txt"],
    ["txtE2eBellNotes1", "Bell notes.txt"],
  ])
    await driveControl({
      create: {
        id,
        title,
        mimeType: "text/plain",
        parentId: "folderLighthouse01",
        modifiedTime: "2026-11-07T10:00:00.000Z",
        text: `${title}: the fog horn sounded twice in 1951.`,
      },
    });
  const drive = page.getByRole("region", { name: "Google Drive" });
  await drive.getByRole("button", { name: "Check now" }).click();
  const waiting = page.getByRole("region", {
    name: "New in your Drive folders",
  });
  await expect(
    waiting.getByRole("list", { name: "Files waiting for you" }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(
    page.locator(".source-row").filter({ hasText: "Fog notes.txt" }),
  ).toHaveCount(0);
  await noSeriousViolations(page, "Pending Drive files");

  await waiting.getByLabel(/Fog notes\.txt/).check();
  await waiting.getByRole("button", { name: "Add 1 selected" }).click();
  await expect(waiting.getByRole("status")).toHaveText("Added 1 file.");
  await expect(
    page.locator(".source-row").filter({ hasText: "Fog notes.txt" }),
  ).toBeVisible();
  await waiting.getByRole("button", { name: "Decline all" }).click();
  await expect(waiting.getByRole("status")).toHaveText("Declined 1 file.");

  // The declined file isn't offered again.
  await drive.getByRole("button", { name: "Check now" }).click();
  await expect(drive.getByRole("status")).toHaveText("Drive check finished.", {
    timeout: 30_000,
  });
  await expect(
    page.getByRole("list", { name: "Files waiting for you" }),
  ).toHaveCount(0);
});

/**
 * 006 US5 (T046; quickstart D7): Save to Drive from a cited reply shows the name, folder
 * and full content with its Sources section, then creates one new file. The same title
 * twice makes two files; a failure says why and isn't retried. "New Drive document" saves
 * the owner's own text.
 */
test("save a reply and owner text to Drive", async ({ page }, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  test.skip(!editorUrl || !chatUrl, "needs the persona from the first test");
  await signIn(page);
  await page.goto(editorUrl.replace("tab=knowledge", "tab=tools"));
  await page
    .getByLabel("Fake Drive · create_file permission")
    .selectOption("approval");
  await page.reload();
  await expect(
    page.getByLabel("Fake Drive · create_file permission"),
  ).toHaveValue("approval");

  const before = (await driveControl({})).created.length;
  await page.goto(chatUrl);
  const saveReply = async () => {
    await page.getByRole("button", { name: "Save to Drive" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Save to Drive" });
    await expect(dialog.getByLabel("Name")).not.toHaveValue("", {
      timeout: 20_000,
    });
    return dialog;
  };

  const dialog = await saveReply();
  const content = dialog.getByRole("region", { name: "Document content" });
  await expect(content).toContainText("## Sources");
  await expect(content).toContainText(
    "https://drive.google.com/file/d/docLighthouseLog01/view",
  );
  await noSeriousViolations(page, "Save to Drive dialog");
  await dialog.getByLabel("Name").fill("Lamp answer");
  await dialog
    .getByLabel("Folder")
    .selectOption({ label: "Lighthouse research" });
  await dialog.getByRole("button", { name: "Save to Drive" }).click();
  await expect(dialog.getByRole("status")).toContainText(
    "Saved to Google Drive as a Google Doc",
    { timeout: 20_000 },
  );
  await expect(
    dialog.getByRole("link", { name: "Open in Google Drive" }),
  ).toHaveAttribute("href", /^https:\/\/drive\.google\.com\//);
  await dialog.getByRole("button", { name: "Done" }).click();

  // The same name again makes a second, new file.
  const again = await saveReply();
  await again.getByLabel("Name").fill("Lamp answer");
  await again.getByRole("button", { name: "Save to Drive" }).click();
  await expect(again.getByRole("status")).toContainText(
    "Saved to Google Drive",
    {
      timeout: 20_000,
    },
  );
  await again.getByRole("button", { name: "Done" }).click();
  const after = (await driveControl({})).created;
  expect(after.length - before).toBe(2);
  expect(after.filter((t) => t === "Lamp answer")).toHaveLength(2);

  // A failure says why and isn't retried.
  await driveControl({ fail: "unavailable" });
  try {
    const failing = await saveReply();
    await failing.getByRole("button", { name: "Save to Drive" }).click();
    await expect(failing.getByRole("alert")).toContainText(
      "didn't confirm the file",
      { timeout: 20_000 },
    );
    // Not retried: Save is off until a new save starts.
    await expect(
      failing.getByRole("button", { name: "Save to Drive" }),
    ).toBeDisabled();
    await failing.getByRole("button", { name: "Cancel" }).click();
  } finally {
    await driveControl({ fail: null });
  }
  expect((await driveControl({})).created.length - before).toBe(2);

  // The owner's own text, from the Knowledge tab.
  await page.goto(editorUrl);
  await page.getByRole("button", { name: "New Drive document" }).click();
  const own = page.getByRole("dialog", { name: "New Drive document" });
  await own.getByLabel("Text").fill("Meeting notes: check the lamp on Friday.");
  await own.getByRole("button", { name: "Preview" }).click();
  await expect(own.getByLabel("Name")).toHaveValue(
    "Meeting notes: check the lamp on Friday.",
    { timeout: 20_000 },
  );
  await own.getByRole("button", { name: "Save to Drive" }).click();
  await expect(own.getByRole("status")).toContainText("Saved to Google Drive", {
    timeout: 20_000,
  });
  expect((await driveControl({})).created.length - before).toBe(3);
});

/**
 * 006 US5-3 (T053; quickstart L10 offline): the persona proposes a Drive document as a card with
 * the full content and its Sources. Approving opens the save dialog, where one confirm
 * creates one file; declining creates nothing. The decisions survive a reload.
 */
test("approve and decline a persona's Drive document proposal", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  test.skip(!chatUrl, "needs the conversation from the first test");
  await signIn(page);
  const before = (await driveControl({})).created.length;
  await page.goto(chatUrl);
  const propose = async (title: string) => {
    await page
      .getByRole("textbox", { name: "Message" })
      .fill(`Propose a Drive document titled ${title}.`);
    await page.getByRole("button", { name: "Send message" }).click();
    const card = page
      .getByRole("region", { name: /proposes a Drive document/ })
      .filter({ hasText: title });
    await expect(card).toBeVisible({ timeout: 30_000 });
    return card;
  };

  const kept = await propose("Lamp history");
  const content = kept.getByLabel("Proposed document content");
  await expect(content).toContainText("The keeper relit the lamp");
  await expect(content).toContainText("## Sources");
  await noSeriousViolations(page, "Drive document proposal card");
  // Nothing is created by the proposal itself.
  expect((await driveControl({})).created.length).toBe(before);

  await kept.getByRole("button", { name: "Approve", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Save to Drive" });
  await expect(dialog.getByLabel("Name")).toHaveValue("Lamp history", {
    timeout: 20_000,
  });
  await expect(
    dialog.getByRole("region", { name: "Document content" }),
  ).toContainText("## Sources");
  await dialog.getByRole("button", { name: "Save to Drive" }).click();
  await expect(dialog.getByRole("status")).toContainText(
    "Saved to Google Drive",
    { timeout: 20_000 },
  );
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(kept).toContainText("Saved to Google Drive.");
  const created = (await driveControl({})).created;
  expect(created.length - before).toBe(1);
  expect(created.at(-1)).toBe("Lamp history");

  const dropped = await propose("Lamp summary");
  await dropped.getByRole("button", { name: "Decline" }).click();
  await expect(dropped).toContainText("Declined. Nothing was created.");
  expect((await driveControl({})).created.length - before).toBe(1);

  // The decisions show after a reload, with no buttons left to press.
  await page.reload();
  const cards = page.getByRole("region", { name: /Drive document/ });
  await expect(cards.filter({ hasText: "Lamp history" })).toContainText(
    "Saved to Google Drive.",
    { timeout: 20_000 },
  );
  await expect(cards.filter({ hasText: "Lamp summary" })).toContainText(
    "Declined. Nothing was created.",
  );
  await expect(cards.getByRole("button", { name: "Approve" })).toHaveCount(0);
});
