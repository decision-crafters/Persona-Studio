import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createPersona, signIn } from "./helpers";

/**
 * 001 T111 (SC-010, V15; constitution VIII): zero serious or critical axe violations on
 * the library, chat (with a cited answer), every editor tab and settings, at desktop and
 * at 360 px; plus a keyboard-only pass through the core flow.
 */
async function serious(page: Page, where: string) {
  // Next.js streams page metadata, so the <title> can land just after the content;
  // a page that never gets one still fails here.
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveTitle(/\S/);
  // 360 px (and every width): nothing scrolls sideways (T110, constitution VIII).
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(
    overflow,
    `${where} scrolls sideways by ${overflow}px`,
  ).toBeLessThanOrEqual(0);
  const r = await new AxeBuilder({ page }).analyze();
  const bad = r.violations
    .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
    .map((v) => ({
      where,
      id: v.id,
      impact: v.impact,
      targets: v.nodes
        .slice(0, 5)
        .map(
          (n) =>
            `${n.target.join(" ")} :: ${n.html.slice(0, 160)} :: ${n.failureSummary?.slice(0, 200)}`,
        ),
    }));
  expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
}

test.describe.configure({ mode: "serial" });
// Measure final colours, not mid-transition ones; this also exercises the reduced-motion
// rules in app/globals.css (T110).
test.use({
  contextOptions: { reducedMotion: "reduce" },
  // T113: a zone far from UTC, so local times are visibly not UTC.
  timezoneId: "Asia/Tokyo",
});

test("the public landing page shows the product and passes axe (#188)", async ({
  page,
}) => {
  // Signed out: a fresh context has no session.
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: /Good company/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", {
      name: /answers a question with a numbered citation/,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "See how it works" }),
  ).toHaveAttribute("href", "#how-title");
  await expect(page.getByText("Each studio has one owner")).toBeVisible();
  await serious(page, "landing page");
});

test("axe: primary screens have no serious or critical violations", async ({
  page,
}, testInfo) => {
  await signIn(page);
  const editor = await createPersona(
    page,
    `A11y Keeper ${testInfo.project.name}`,
  );
  await page
    .getByLabel("Upload knowledge files")
    .setInputFiles("tests/fixtures/lighthouse.txt");
  await expect(page.getByText(/Ready · \d+ passages?/)).toBeVisible({
    timeout: 30_000,
  });
  const base = editor.replace(/\?tab=knowledge$/, "");

  await page.goto("/studio");
  await serious(page, "library");

  for (const tab of [
    "soul",
    "knowledge",
    "memory",
    "tools",
    "schedules",
    "boundaries",
    "versions",
  ]) {
    await page.goto(`${base}?tab=${tab}`);
    await expect(
      page.getByRole("tab", { name: new RegExp(tab, "i") }),
    ).toBeVisible();
    await serious(page, `editor ${tab}`);
  }

  // 012 SC-008: the Runs inbox, at both widths.
  await page.goto("/runs");
  await expect(page.getByRole("heading", { name: "Runs" })).toBeVisible();
  await serious(page, "runs inbox");

  await page.goto("/settings");
  await expect(
    page.getByRole("region", { name: "Model providers" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Save", exact: true }),
  ).toBeEnabled();
  await serious(page, "settings");

  await page.goto(base.replace(/\/edit$/, ""));
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await page
    .getByRole("textbox", { name: "Message" })
    .fill("When was the lamp relit?");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("button", { name: /^Citation 1:/ })).toBeVisible({
    timeout: 30_000,
  });
  await serious(page, "chat");
  // T113: message times are in the viewer's zone; the UTC time stays in the title.
  const time = page.locator(".message-name time").first();
  await expect(time).toHaveAttribute("title", /UTC$/);
  await expect(time).not.toContainText("UTC");
  await page.getByRole("button", { name: /^Citation 1:/ }).click();
  await expect(
    page.getByRole("complementary", { name: "Source passage" }),
  ).toBeVisible();
  await serious(page, "chat with source panel");
});

test("keyboard only: create a persona and ask a question", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "keyboard pass on desktop");
  await signIn(page);
  await page.goto("/studio");
  // Quick create, by keyboard.
  const quick = page.getByRole("button", { name: "Quick create", exact: true });
  await quick.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.type("Keyboard Wren");
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/edit\?tab=knowledge/);
  // Tabs move with the arrow keys and show focus.
  const knowledge = page.getByRole("tab", { name: "Knowledge" });
  await knowledge.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("tab", { name: "Soul" })).toBeFocused();
  // The chat composer can be reached and used without a mouse.
  const personaUrl = page.url().replace(/\/edit\?tab=knowledge$/, "");
  await page.goto(personaUrl);
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  const box = page.getByRole("textbox", { name: "Message" });
  await box.focus();
  await page.keyboard.type("Hello");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Hello", { exact: true }).first()).toBeVisible();
});
