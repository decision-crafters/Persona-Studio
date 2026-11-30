import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createPersona, signIn } from "./helpers";

/**
 * 015 T043 (US5, #194; research R10, audit R10–R24): navigation, tabs, empty states and
 * wording. Research (Delete column, the disabled Start hint), rooms (Send and Discuss
 * help) and Artifacts (filters without an Apply button) are checked in their own specs,
 * which already reach those pages.
 */
async function axe(page: Page, where: string) {
  // A finished reply calls router.refresh(), which can briefly clear the page's <title>
  // while axe runs (document-title; 1 run in 16 on main, 2026-11-30). As in
  // schedules.spec.ts: scan again until clean. A violation that lasts 10 s still fails.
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

const TAGLINE = "Persona Studio — Grounded conversations with AI personas";

test("polish: navigation, tabs, empty states and wording", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  const mobile = info.project.name === "mobile";
  const openNav = async () => {
    if (mobile)
      await page.getByRole("button", { name: "Open navigation" }).click();
  };
  const topbar = page.locator("header.topbar");

  // One tagline in the landing page's and the studio's titles (R24).
  await page.goto("/");
  await expect(page).toHaveTitle(TAGLINE);
  await signIn(page);
  await page.goto("/studio");
  await expect(page).toHaveTitle(TAGLINE);

  // "With updates" with none says so, not "No personas found" (R13).
  await page.getByRole("button", { name: /With updates/ }).click();
  await expect(
    page.getByRole("heading", { name: "No personas have updates" }),
  ).toBeVisible();
  await expect(page.getByText("No personas found")).toHaveCount(0);
  await axe(page, "library, updates empty");

  // Help describes what's there now (R15).
  await openNav();
  await page.getByRole("button", { name: /Help & getting started/ }).click();
  const help = page.getByRole("dialog", { name: "A good place to start" });
  await expect(help).toBeVisible();
  await expect(help).not.toContainText(/coming in a later phase/i);
  await page.keyboard.press("Escape");
  await expect(help).toBeHidden();

  // The workspace block is a label, not a switcher; Account details is the one entry (R22).
  await openNav();
  const workspace = page.locator(".sidebar .workspace");
  await expect(workspace).toBeVisible();
  expect(await workspace.evaluate((el) => el.tagName)).toBe("DIV");
  await expect(workspace.locator("svg")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Account details" }),
  ).toHaveCount(1);
  await page.getByRole("button", { name: "Account details" }).click();
  await expect(
    page.getByRole("dialog", { name: "Your personal studio" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  // The new-persona form: hints, and a neutral placeholder avatar (R20).
  await page.goto("/personas/new");
  await expect(
    page.getByLabel("One-line identity"),
  ).toHaveAccessibleDescription(/Shown under the name/);
  await expect(page.getByLabel("Core values")).toHaveAccessibleDescription(
    "Separate values with commas.",
  );
  await expect(page.getByLabel("Behavior guide")).toHaveAttribute(
    "placeholder",
    /.+/,
  );
  const placeholder = page.locator(".editor-avatar .portrait");
  await expect(placeholder).toHaveAttribute("data-initials", "+");
  await expect(placeholder).toHaveCSS("background-image", "none");
  await expect(
    page.getByRole("button", { name: "Change persona avatar" }),
  ).toHaveCount(0);
  await axe(page, "new persona form");

  // A long name: one line in the sidebar, ellipsis, fixed row height (R16).
  const long = `Polish ${info.project.name} Wandering Cartographer of Distant Lighthouses`;
  const edit = await createPersona(page, long);
  const personaId = /personas\/([0-9a-f-]{36})/.exec(edit)![1];
  await openNav();
  const row = page.locator(`.persona-nav[href="/personas/${personaId}"]`);
  const name = row.locator(".persona-nav-name");
  await expect(name).toHaveAttribute("title", long);
  await expect(name).toHaveCSS("text-overflow", "ellipsis");
  await expect(name).toHaveCSS("white-space", "nowrap");
  const [rowHeight, otherHeight] = await page
    .locator(".persona-nav")
    .evaluateAll((els) => [
      els.find((e) => e.textContent?.includes("Distant Lighthouses"))!
        .clientHeight,
      els.find((e) => !e.textContent?.includes("Distant Lighthouses"))
        ?.clientHeight,
    ]);
  expect(rowHeight).toBe(43);
  if (otherHeight !== undefined) expect(otherHeight).toBe(rowHeight);
  if (mobile) await page.keyboard.press("Escape");

  // Editor tabs: after five quick switches, exactly the last one is selected (R12).
  await page.goto(edit.replace("tab=knowledge", "tab=soul"));
  for (const tab of ["Knowledge", "Memory", "Tools", "Boundaries", "Soul"])
    await page.getByRole("tab", { name: tab }).click();
  await expect(page).toHaveURL(/tab=soul$/);
  await expect(page.getByRole("tab", { name: "Soul" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.locator('[role="tab"][data-active]')).toHaveCount(1);
  await expect
    .poll(() =>
      page
        .getByRole("tab")
        .evaluateAll(
          (els) =>
            els.filter((el) => getComputedStyle(el, "::after").opacity !== "0")
              .length,
        ),
    )
    .toBe(1);
  // Back returns to the previous tab without a reload.
  await page.goBack();
  await expect(page).toHaveURL(/tab=boundaries$/);
  await expect(page.getByRole("tab", { name: "Boundaries" })).toHaveAttribute(
    "aria-selected",
    "true",
  );

  // Versions: a first version says "Created" once (R14).
  await page.getByRole("tab", { name: "Versions" }).click();
  const versions = page.getByRole("list", { name: "Saved versions" });
  await expect(versions.getByRole("listitem")).toHaveCount(1);
  const first = (await versions.getByRole("listitem").innerText()) ?? "";
  expect(first.match(/Created/g)).toHaveLength(1);

  // Artifacts and research pages are named in the top bar (R10).
  await page.goto("/artifacts");
  await expect(topbar).toContainText("Artifacts");
  await expect(topbar).not.toContainText("Not found");
  await page.goto(`/personas/${personaId}/research`);
  await expect(topbar).toContainText("Research");
  await expect(topbar).not.toContainText("Not found");

  // Opening a persona shows a skeleton while its conversation starts (R21). Server
  // actions are POSTs; holding them keeps the loading state on screen.
  await page.route(
    (url) => url.pathname === `/personas/${personaId}`,
    async (route) => {
      if (route.request().method() === "POST")
        await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    },
  );
  await page.goto(`/personas/${personaId}`);
  const opening = page.getByRole("status", { name: "Opening conversation" });
  await expect(opening.locator('[data-slot="skeleton"]').first()).toBeVisible();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/, { timeout: 15_000 });
  await page.unrouteAll();

  // One name per owner message (R11), and a clear name for the portrait button (R19).
  await page.getByRole("textbox", { name: "Message" }).fill("Hello there");
  await page.getByRole("button", { name: "Send message" }).click();
  const mine = page.locator(".human-message").last();
  await expect(mine).toContainText("Hello there");
  const visible = await mine.evaluate((el) => (el as HTMLElement).innerText);
  expect(visible.match(/\bYou\b/g)).toHaveLength(1);
  await expect(
    page
      .getByRole("button", {
        name: /^Open .+'s context: soul, sources and memory$/,
      })
      .first(),
  ).toBeVisible({ timeout: 30_000 });
  await axe(page, "chat");
});
