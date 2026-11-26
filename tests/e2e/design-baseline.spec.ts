import { mkdirSync } from "node:fs";
import { test } from "@playwright/test";
import { createPersona, signIn } from "./helpers";

/**
 * 015 T002, T025 (quickstart P3): before-and-after screenshots for a design change,
 * saved to the gitignored `.design-baseline/`. Opt-in only, so CI skips it:
 * `DESIGN_SHOT=before pnpm exec playwright test tests/e2e/design-baseline.spec.ts --project desktop`,
 * then again with `DESIGN_SHOT=after`, and compare the PNGs.
 */
test("design baseline screenshots", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop" || !process.env.DESIGN_SHOT);
  const tag = process.env.DESIGN_SHOT;
  mkdirSync(".design-baseline", { recursive: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page);
  const edit = await createPersona(page, "Baseline Sample");
  await page.goto("/studio");
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `.design-baseline/library-${tag}.png` });
  await page.goto(edit.replace("?tab=knowledge", "?tab=identity"));
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `.design-baseline/editor-${tag}.png` });
  await page.goto(edit.replace(/\/edit.*$/, ""));
  await page.waitForURL(/\/chat\/[^/]+$/);
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `.design-baseline/chat-${tag}.png` });
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `.design-baseline/settings-${tag}.png` });
});
