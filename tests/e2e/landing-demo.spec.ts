import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

/**
 * 016 T033, T039, T041 (US1, US3; FR-001, FR-002, FR-013, FR-016; quickstart D14, D15):
 * the landing page's demo video, its Try it entry, and no Deploy or repository link while
 * the public repository's address isn't set (the e2e build has none).
 */
async function axe(page: Page, where: string) {
  const r = await new AxeBuilder({ page }).analyze();
  const bad = r.violations
    .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
    .map((v) => ({ where, id: v.id, nodes: v.nodes.map((n) => n.html) }));
  expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
}

async function setDemo(page: Page, on: boolean) {
  await page.goto("/settings");
  const toggle = page.getByRole("switch", {
    name: "Show a Try it demo on the public landing page",
  });
  await expect(toggle).toBeEnabled();
  if ((await toggle.getAttribute("aria-checked")) !== String(on))
    await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", String(on));
}

test("the demo video plays, pauses and is described", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/");
  const video = page.locator("video");
  await expect(video).toHaveAttribute("poster", "/demo/poster.png");
  await expect(video).toHaveAttribute("aria-describedby", "demo-description");
  expect(
    await video.evaluate((v: HTMLVideoElement) => [v.muted, v.loop]),
  ).toEqual([true, true]);
  const description = page.locator("#demo-description");
  await expect(description.getByRole("listitem")).toHaveCount(6);
  await expect(description).toContainText("examples");
  // It plays by itself, and the button pauses and plays it.
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.paused))
    .toBe(false);
  await page.getByRole("button", { name: "Pause the demo video" }).click();
  expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  await page.getByRole("button", { name: "Play the demo video" }).click();
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.paused))
    .toBe(false);
  // No repository or Deploy link without NEXT_PUBLIC_REPO_URL (#215).
  await expect(page.locator('a[href*="github.com"]')).toHaveCount(0);
  await expect(page.locator('a[href*="vercel.com/new"]')).toHaveCount(0);
  await axe(page, "landing with the video");
  await context.close();
});

test("with reduced motion the video doesn't play by itself", async ({
  browser,
}) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Play the demo video" }),
  ).toBeVisible();
  await page.waitForTimeout(500);
  expect(
    await page.locator("video").evaluate((v: HTMLVideoElement) => v.paused),
  ).toBe(true);
  await context.close();
});

test("Try it shows only while the demo is on, and reaches a cited answer in 30 s", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  await signIn(page);
  await setDemo(page, false);
  const visitor = await browser.newContext({
    viewport: page.viewportSize() ?? undefined,
  });
  const v = await visitor.newPage();
  try {
    await v.goto("/");
    await expect(v.getByRole("link", { name: "Try it" })).toHaveCount(0);
    await setDemo(page, true);
    // SC-001: from arriving on the landing page to a cited answer.
    const start = Date.now();
    await v.goto("/");
    await v.getByRole("link", { name: "Try it" }).click();
    await expect(v).toHaveURL(/\/try$/);
    await v
      .getByRole("button", { name: "Does Lanternfly work offline?" })
      .click();
    await expect(v.getByRole("button", { name: /^Citation 1:/ })).toBeVisible();
    expect(Date.now() - start).toBeLessThan(30_000);
  } finally {
    await visitor.close();
    await setDemo(page, false);
  }
});
