import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

/**
 * #189: the sign-in page has a way back, validates in the site's style instead of the
 * browser's pop-ups, and shows a failed sign-in with an icon and on both fields.
 */
test("sign-in: a way back, inline validation, and a visible failed sign-in", async ({
  page,
  browser,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop runs it",
  );
  // The owner must exist for /sign-in to show (otherwise it redirects to /setup).
  await signIn(page);
  const ctx = await browser.newContext();
  const visitor = await ctx.newPage();
  await visitor.goto("/sign-in");

  await expect(
    visitor.getByRole("link", { name: "Back to Persona Studio" }),
  ).toHaveAttribute("href", "/");

  // Empty submit: our messages, focus on the first problem, no navigation.
  await visitor.getByRole("button", { name: "Sign in" }).click();
  const email = visitor.getByLabel("Email");
  await expect(visitor.getByText("Enter your email address.")).toBeVisible();
  await expect(visitor.getByText("Enter your password.")).toBeVisible();
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(email).toBeFocused();
  await expect(visitor).toHaveURL(/\/sign-in$/);

  // One wrong password (sign-in is rate-limited, and other specs share it).
  await email.fill("owner@example.com");
  await visitor.getByLabel("Password").fill("not-the-password");
  await visitor.getByRole("button", { name: "Sign in" }).click();
  await expect(visitor.getByRole("alert")).toBeVisible();
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(visitor.getByLabel("Password")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(visitor).toHaveURL(/\/sign-in$/);

  // 019 T040: email reset isn't set up here (no key), so sign-in says how to get back in
  // instead, and the recovery pages and routes don't exist for a visitor.
  await expect(
    visitor.getByText("Email reset isn’t set up for this studio"),
  ).toBeVisible();
  await expect(
    visitor.getByRole("link", { name: "Forgot your password?" }),
  ).toHaveCount(0);
  for (const path of ["/sign-in/forgot", "/sign-in/reset"]) {
    await visitor.goto(path);
    await expect(visitor).toHaveURL(/\/sign-in$/);
  }
  for (const path of ["/api/account/reset-request", "/api/account/reset"]) {
    const res = await visitor.request.post(path, {
      data: { email: "owner@example.com" },
    });
    expect(res.status()).toBe(404);
  }
  await visitor.setViewportSize({ width: 360, height: 800 });
  expect(
    await visitor.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);

  const r = await new AxeBuilder({ page: visitor }).analyze();
  const bad = r.violations
    .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
    .map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.html) }));
  expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
  await ctx.close();
});
