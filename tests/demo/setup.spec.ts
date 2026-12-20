import { writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { createPersona, fakeMcp, openRoomPanel, signIn } from "../e2e/helpers";
import { PERSONA, STATE_FILE, STORAGE_FILE, type DemoState } from "./state";

/**
 * 016 T034, off camera: an example persona with a synthetic document and a note tool
 * behind approval, and a room of three example personas whose run has finished with an
 * outcome draft. Everything is synthetic (C-13, FR-003).
 */
test("prepare the demo's example data", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);

  // Three example personas, each with the example document.
  const editors: Record<string, string> = {};
  for (const [name, role] of [
    [PERSONA, "Example persona: a guide to a fictional lighthouse"],
    ["Harbor Historian", "Example persona: keeps the village records"],
    ["Village Planner", "Example persona: organises village events"],
  ] as const) {
    const editor = await createPersona(page, name);
    editors[name] = editor;
    await page.goto(editor.replace("tab=knowledge", "tab=soul"));
    await page.locator("#persona-role").fill(role);
    await page.getByRole("button", { name: "Save persona" }).click();
    await expect(page).toHaveURL(/\/studio$/);
    await page.goto(editor);
    await page
      .getByLabel("Upload knowledge files")
      .setInputFiles("tests/demo/fixtures/gull-point-lighthouse.txt");
    await expect(page.getByText(/Ready · \d+ passages?/)).toBeVisible({
      timeout: 30_000,
    });
  }
  const editor = editors[PERSONA];

  // A note tool that waits for approval (the fake MCP server, named for the example).
  await page.goto(editor.replace("tab=knowledge", "tab=tools"));
  await page.getByRole("button", { name: "Add a tool server" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Harbor notes");
  await page.getByLabel("Server URL").fill(fakeMcp.url);
  await page.getByLabel("Auth header value (optional)").fill(fakeMcp.auth);
  await page.getByRole("button", { name: "Add and test" }).click();
  await expect(
    page.getByText("Server added. Its tools are off until you enable them."),
  ).toBeVisible({ timeout: 20_000 });
  const permission = page.getByLabel("Harbor notes · lookup_note permission");
  await permission.selectOption("approval");
  await expect(permission).toHaveValue("approval");
  await page.goto(editor.replace(/\/edit\?tab=knowledge$/, ""));
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  const chatUrl = page.url();

  // A room of the three, with a finished one-round run and its draft outcome.
  await page.goto("/settings");
  const rooms = page.getByRole("switch", { name: "Rooms" });
  if ((await rooms.getAttribute("aria-checked")) !== "true")
    await rooms.click();
  await expect(rooms).toHaveAttribute("aria-checked", "true");
  await page.goto("/rooms");
  await page.getByRole("button", { name: "New room" }).click();
  const create = page.getByRole("dialog", { name: "New room" });
  await create.getByLabel("Name").fill("Lighthouse open day");
  for (const name of [PERSONA, "Harbor Historian", "Village Planner"])
    await create.getByLabel(name).check();
  await create.getByRole("button", { name: "Create room" }).click();
  await expect(page).toHaveURL(/\/rooms\/[0-9a-f-]{36}$/);
  const roomUrl = page.url();
  await openRoomPanel(page, "Room run");
  const panel = page.getByRole("region", { name: "Room run" });
  await panel.getByRole("button", { name: "Start a run" }).click();
  const dialog = page.getByRole("dialog", { name: "Start a run" });
  await dialog
    .getByLabel("Goal")
    .fill("When was the lamp relit, and who kept the new light?");
  await dialog.getByLabel("Rounds (1–20)").fill("1");
  await dialog.getByRole("button", { name: "Start the run" }).click();
  await expect(panel.getByText("Its outcome draft is below.")).toBeVisible({
    timeout: 120_000,
  });

  writeFileSync(
    STATE_FILE,
    JSON.stringify({ chatUrl, roomUrl } satisfies DemoState),
  );
  await page.context().storageState({ path: STORAGE_FILE });
});
