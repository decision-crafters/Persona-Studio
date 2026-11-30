import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

/**
 * 019 T045 (US3): change the password in Settings. Only the failures: other specs reuse the
 * owner's password and session, so success is covered in account-change-password.test.ts.
 */
test("change password: rules, a wrong current password, keyboard and axe", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  await page.goto("/settings");
  const account = page.getByRole("region", { name: "Account" });
  const current = account.getByLabel("Current password");
  const next = account.getByLabel("New password", { exact: true });
  const again = account.getByLabel("New password again");
  const submit = account.getByRole("button", { name: "Change password" });
  await expect(current).toHaveAttribute("autocomplete", "current-password");
  await expect(next).toHaveAttribute("autocomplete", "new-password");
  for (const field of [current, next, again])
    await expect(field).toHaveAttribute("type", "password");

  // Empty: our messages, focus on the first problem.
  await submit.click();
  await expect(account.getByText("Enter your current password.")).toBeVisible();
  await expect(current).toBeFocused();

  // Keyboard only: too short, then no match.
  await page.keyboard.type("not-the-password");
  await page.keyboard.press("Tab");
  await expect(next).toBeFocused();
  await page.keyboard.type("short");
  await page.keyboard.press("Enter");
  await expect(account.getByText("Use at least 10 characters.")).toBeVisible();
  await expect(next).toBeFocused();
  await expect(next).toHaveAttribute("aria-invalid", "true");
  await next.fill("long enough now");
  await again.fill("something else");
  await submit.click();
  await expect(account.getByText("The passwords don’t match.")).toBeVisible();
  await expect(again).toBeFocused();

  // A wrong current password: said on its field, and nothing else happens.
  await again.fill("long enough now");
  await submit.click();
  await expect(
    account.getByText("That isn’t your current password."),
  ).toBeVisible();
  await expect(current).toBeFocused();
  await expect(current).toHaveAttribute("aria-invalid", "true");

  await page.waitForLoadState("networkidle");
  await expect(page).toHaveTitle(/Persona Studio/);
  for (const size of [
    { width: 1280, height: 800 },
    { width: 360, height: 800 },
  ]) {
    await page.setViewportSize(size);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
    const r = await new AxeBuilder({ page }).analyze();
    expect(
      r.violations
        .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
        .map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.html) })),
    ).toEqual([]);
  }
});
