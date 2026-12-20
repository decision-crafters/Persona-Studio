import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { createPersona, signIn } from "./helpers";

/**
 * 010 T027 (quickstart scenarios 1 and 2): connect an OAuth-only MCP server through the
 * real browser flow — the provider's consent page, the callback, back to the Tools tab
 * connected with every tool off — then reuse the sign-in from a second persona.
 */
const oauthUrl = `http://127.0.0.1:${process.env.E2E_FAKE_OAUTH_PORT ?? 4111}/mcp`;

async function addOAuthSource(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "Add a tool server" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Fake notes");
  await page.getByLabel("Server URL").fill(oauthUrl);
  await page.getByRole("button", { name: "Add and test" }).click();
}

test("OAuth tool source: sign in, come back connected, reuse in a second persona", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  const editor = await createPersona(page, "OAuth Keeper");
  await page.goto(editor.replace("tab=knowledge", "tab=tools"));

  await addOAuthSource(page);
  await expect(page.getByText(/needs you to sign in/)).toBeVisible({
    timeout: 20_000,
  });
  const source = page.getByRole("region", { name: "Tool source Fake notes" });
  await expect(source.getByText("Not connected · sign in")).toBeVisible();

  // The fake consent page approves at once and redirects to the app's callback.
  await source.getByRole("button", { name: /^Sign in with/ }).click();
  await page.waitForURL(/\/personas\/[^/]+\/edit\?tab=tools/, {
    timeout: 20_000,
  });
  await expect(
    page.getByText(
      "Signed in. This server's tools are off until you enable them.",
    ),
  ).toBeVisible();
  // The outcome is removed from the URL once announced.
  await expect(page).not.toHaveURL(/oauth=/);
  const connected = page.getByRole("region", {
    name: "Tool source Fake notes",
  });
  await expect(connected.getByText("Connected", { exact: true })).toBeVisible();
  await expect(connected.getByTestId("oauth-status")).toContainText(
    "Signed in with 127.0.0.1",
  );
  await expect(
    connected.getByLabel("Fake notes · lookup_note permission"),
  ).toHaveValue("off");
  // No token ever reaches the page.
  expect(await page.content()).not.toMatch(/\b(at|rt)-[A-Za-z0-9_-]{20,}/);

  const a11y = await new AxeBuilder({ page }).analyze();
  expect(
    a11y.violations.filter((v) =>
      ["serious", "critical"].includes(v.impact ?? ""),
    ),
  ).toEqual([]);

  // A second persona connects with the shared sign-in, without a consent page.
  const second = await createPersona(page, "OAuth Second");
  await page.goto(second.replace("tab=knowledge", "tab=tools"));
  await addOAuthSource(page);
  await expect(
    page.getByText("Server added. Its tools are off until you enable them."),
  ).toBeVisible({ timeout: 20_000 });
  const shared = page.getByRole("region", { name: "Tool source Fake notes" });
  await expect(shared.getByText("Connected", { exact: true })).toBeVisible();
  await expect(shared.getByTestId("oauth-status")).toContainText(
    "Shared with: OAuth Keeper, OAuth Second",
  );

  // US3: signing out names both personas, revokes, and disconnects both.
  await shared.getByRole("button", { name: /^Sign out of/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("list", { name: "Personas that will be disconnected" }),
  ).toContainText("OAuth Keeper");
  await expect(dialog).toContainText("OAuth Second");
  await dialog.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByText(/^Signed out\. Access was revoked at/),
  ).toBeVisible();
  await expect(shared.getByText("Not connected · sign in")).toBeVisible();
});

test("OAuth tool source: a provider that needs a registered app (US4)", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  const manualUrl = `http://127.0.0.1:${process.env.E2E_FAKE_MANUAL_PORT ?? 4112}/mcp`;
  await signIn(page);
  const editor = await createPersona(page, "Manual Keeper");
  await page.goto(editor.replace("tab=knowledge", "tab=tools"));
  await page.getByRole("button", { name: "Add a tool server" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Manual notes");
  await page.getByLabel("Server URL").fill(manualUrl);
  await page.getByRole("button", { name: "Add and test" }).click();
  const source = page.getByRole("region", { name: "Tool source Manual notes" });
  await source
    .getByRole("button", { name: /^Sign in with/ })
    .click({ timeout: 20_000 });

  // The server lists three scopes: the owner chooses, starting from the narrowest
  // (006 live check: never every listed scope by default).
  const access = source.getByRole("group", { name: "Access for Manual notes" });
  await expect(access.getByLabel("notes", { exact: true })).not.toBeChecked();
  await expect(access.getByLabel("notes:read")).toBeChecked();
  await expect(access.getByLabel("notes:write")).toBeChecked();
  await access.getByLabel("notes:write").uncheck();
  await access.getByRole("button", { name: "Continue to sign in" }).click();

  const form = source.getByRole("group", { name: /^Registered app for/ });
  await expect(form.getByTestId("oauth-callback-address")).toHaveText(
    new RegExp(`/api/tools/oauth/callback$`),
  );
  await form.getByLabel("Client ID").fill("e2e-manual-client");
  await form
    .getByLabel("Client secret (if the provider gave you one)")
    .fill("e2e-manual-secret");
  await form.getByRole("button", { name: "Save and sign in" }).click();

  await page.waitForURL(/\/personas\/[^/]+\/edit\?tab=tools/, {
    timeout: 20_000,
  });
  await expect(
    page.getByText(
      "Signed in. This server's tools are off until you enable them.",
    ),
  ).toBeVisible();
  const connected = page.getByRole("region", {
    name: "Tool source Manual notes",
  });
  await expect(connected.getByText("Connected", { exact: true })).toBeVisible();
  // Only the chosen scope was requested and granted.
  await expect(connected.getByText("· Access: notes:read")).toBeVisible();
  // The secret never reaches the page again.
  expect(await page.content()).not.toContain("e2e-manual-secret");
});
