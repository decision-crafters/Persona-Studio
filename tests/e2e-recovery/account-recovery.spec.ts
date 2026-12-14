import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Request } from "@playwright/test";

/**
 * 019 T056 (US1, US2): password reset by email in a browser, on the recovery test server
 * (playwright.recovery.config.ts: its own database, a fake email key, an https site
 * address). The server must never reach the email provider: a request that names the
 * owner's address is answered here and never sent, and the reset route only sees links
 * that don't work. Success is answered here too, as the server would answer it; the
 * integration tests cover the server side of a real reset.
 */
const site = process.env.E2E_RECOVERY_SITE ?? "https://studio.recovery.test";
const owner = {
  name: "Recovery Owner",
  email: "owner@recovery.test",
  password: "correct-horse-battery-staple",
};
const TOKEN = "Tk9UX0FfUkVBTF9UT0tFTl9lMmVfcmVjb3ZlcnlfMDE";
const UNIFORM =
  "If that’s the owner’s address, a link is on its way. It works once, for 30 minutes. Check your spam folder too.";

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ request }) => {
  // A synthetic owner, through the sign-up API. The first run creates it; later
  // projects find sign-up closed. Either way the owner must then be able to sign in.
  await request.post("/api/auth/sign-up/email", { data: owner });
  const r = await request.post("/api/auth/sign-in/email", {
    data: { email: owner.email, password: owner.password },
    headers: { origin: site },
  });
  expect(r.status(), "the synthetic owner signs in").toBe(200);
});

/**
 * Answers every account-email request that could send mail, and lets the rest through.
 * Records each request's address and Referer, so the spec can check the token appears in
 * neither.
 */
async function guard(page: Page, opts: { resetOk?: boolean } = {}) {
  const seen: { url: string; referer: string; body: string }[] = [];
  page.on("request", (r: Request) =>
    seen.push({
      url: r.url(),
      referer: r.headers()["referer"] ?? "",
      body: r.postData() ?? "",
    }),
  );
  await page.route("**/api/account/reset-request", async (route) => {
    const body = route.request().postData() ?? "";
    // The owner's address would send a real message: answer as the server does.
    if (body.toLowerCase().includes(owner.email))
      return route.fulfill({ status: 202, body: "" });
    return route.continue();
  });
  await page.route("**/api/account/reset", async (route) => {
    // A reset that succeeds sends "your password changed": answer it here.
    if (opts.resetOk)
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true }),
      });
    return route.continue();
  });
  // Settings' test message would send too: this spec never presses it.
  return seen;
}

async function axe(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.filter((v) => ["serious", "critical"].includes(v.impact ?? "")),
  ).toEqual([]);
}

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test("the sign-in page offers the reset", async ({ page }) => {
  await guard(page);
  await page.goto("/sign-in");
  await page.getByRole("link", { name: "Forgot your password?" }).click();
  await expect(page).toHaveURL(/\/sign-in\/forgot$/);
  await expect(
    page.getByRole("heading", { name: "Forgot your password?" }),
  ).toBeVisible();
});

test("asking for a link: the same answer for every address, by keyboard", async ({
  page,
}) => {
  const seen = await guard(page);
  await page.goto("/sign-in/forgot");
  const email = page.getByLabel("Email");
  const status = page.getByRole("status");

  // Empty: our message, focus stays on the field.
  await page.getByRole("button", { name: "Send a reset link" }).click();
  await expect(email).toBeFocused();
  await expect(email).toHaveAttribute("aria-invalid", "true");

  // Another address goes to the server (nothing to send); the owner's is answered here.
  for (const address of ["nobody@recovery.test", owner.email.toUpperCase()]) {
    await email.focus();
    await email.fill("");
    await page.keyboard.type(address);
    await page.keyboard.press("Enter");
    await expect(status).toHaveText(UNIFORM);
    // No error in the form (Next.js's route announcer is an alert of its own).
    await expect(page.locator("form").getByRole("alert")).toHaveCount(0);
  }
  const sent = seen.filter((r) => r.url.endsWith("/api/account/reset-request"));
  expect(sent).toHaveLength(2);

  await noHorizontalScroll(page);
  await axe(page);
});

test("a link that doesn't work: the token leaves the address bar and every request", async ({
  page,
}) => {
  const seen = await guard(page);
  await page.goto(`/sign-in/reset#token=${TOKEN}`);
  const password = page.getByLabel("New password", { exact: true });
  await expect(password).toBeVisible();
  // Taken out of the address at once, and from history.
  await expect.poll(() => page.url()).toMatch(/\/sign-in\/reset$/);
  expect(await page.evaluate(() => window.location.hash)).toBe("");

  // By keyboard: the real server refuses the made-up token, and nothing changes.
  await password.focus();
  await page.keyboard.type("a-new-long-password");
  await page.keyboard.press("Tab");
  await page.keyboard.type("a-new-long-password");
  await page.keyboard.press("Enter");
  const heading = page.getByRole("heading", { name: "This link doesn’t work" });
  await expect(heading).toBeFocused();
  await expect(page.locator(".auth-card").getByRole("alert")).toContainText(
    "Nothing was changed.",
  );
  await expect(
    page.getByRole("link", { name: "Send a new link" }),
  ).toBeVisible();

  // The token went only in the reset request's body.
  const reset = seen.filter((r) => r.url.endsWith("/api/account/reset"));
  expect(reset).toHaveLength(1);
  expect(reset[0].body).toContain(TOKEN);
  expect(reset[0].referer).toBe("");
  for (const r of seen) {
    expect(r.url).not.toContain(TOKEN);
    expect(r.referer).not.toContain(TOKEN);
  }
  // Analytics isn't loaded on this page at all.
  expect(seen.filter((r) => /\/_vercel\/insights/.test(r.url))).toEqual([]);

  await noHorizontalScroll(page);
  await axe(page);
});

test("a link that works: the success message, and no token left behind", async ({
  page,
}) => {
  const seen = await guard(page, { resetOk: true });
  await page.goto(`/sign-in/reset#token=${TOKEN}`);
  await expect.poll(() => page.url()).toMatch(/\/sign-in\/reset$/);

  // The form's own checks first.
  const password = page.getByLabel("New password", { exact: true });
  await password.focus();
  await page.keyboard.type("short");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Use at least 10 characters.")).toBeVisible();
  await expect(password).toBeFocused();

  await password.fill("a-new-long-password");
  await page.getByLabel("New password again").fill("a-new-long-password");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Your password changed" }),
  ).toBeFocused();
  await expect(page.getByRole("status")).toHaveText(
    "Every session was signed out. Sign in with your new password.",
  );

  for (const r of seen) {
    expect(r.url).not.toContain(TOKEN);
    expect(r.referer).not.toContain(TOKEN);
  }
  await noHorizontalScroll(page);
  await axe(page);

  // Leaving the page: the next page's requests and analytics carry no token either.
  await page
    .locator(".auth-card")
    .getByRole("link", { name: "Sign in", exact: true })
    .click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.waitForLoadState("networkidle");
  for (const r of seen) {
    expect(r.url).not.toContain(TOKEN);
    expect(r.referer).not.toContain(TOKEN);
  }
  const analytics = seen.filter((r) => /\/_vercel\/insights/.test(r.url));
  for (const r of analytics) expect(r.body).not.toContain(TOKEN);
});

test("Settings → Account shows email as set up", async ({ page, request }) => {
  await guard(page);
  // Sign in through the API from the site's own https origin: the browser here is on
  // http://localhost, and the app keeps its origin check rather than allow http.
  const r = await request.post("/api/auth/sign-in/email", {
    data: { email: owner.email, password: owner.password },
    headers: { origin: site },
  });
  expect(r.status()).toBe(200);
  const state = await request.storageState();
  await page.context().addCookies(state.cookies);

  await page.goto("/settings");
  const account = page.getByRole("region", { name: "Account" });
  await expect(
    account.getByText(
      "Email is set up. Messages go only to your sign-in address.",
    ),
  ).toBeVisible();
  await expect(account.getByText(/Resend’s shared sender/)).toBeVisible();
  await expect(
    account.getByRole("button", { name: "Send a test message" }),
  ).toBeEnabled();
  await expect(account.getByText("Not available for this studio")).toHaveCount(
    0,
  );
  await noHorizontalScroll(page);
  await axe(page);
});
