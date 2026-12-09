import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

/**
 * 016 T026 (US2; contracts/try-page.md; quickstart D1–D8, D13): the public Try it sandbox,
 * off by default, then turned on in Settings, at desktop and 360 px. The demo's tool points
 * at the fake Microsoft Learn server (playwright.config.ts). The switch is turned off again
 * at the end, so later specs see the default.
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
  if ((await toggle.getAttribute("aria-checked")) !== String(on)) {
    await toggle.click();
    await expect(
      page.getByText(
        on ? "The public demo is on." : "The public demo is off.",
        {
          exact: false,
        },
      ),
    ).toBeVisible();
  }
  await expect(toggle).toHaveAttribute("aria-checked", String(on));
}

test("try it: off by default, then a cited answer, an approval card and nothing kept", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  await signIn(page);
  await setDemo(page, false);

  // A visitor with no session.
  const visitor = await browser.newContext({
    viewport: page.viewportSize() ?? undefined,
  });
  const v = await visitor.newPage();
  try {
    // D1: off, so no chat, and the API refuses.
    await v.goto("/try");
    await expect(v).toHaveURL(/\/try$/);
    await expect(
      v.getByRole("heading", { name: "The demo isn't available right now" }),
    ).toBeVisible();
    await expect(
      v.getByRole("link", { name: "Back to Persona Studio" }),
    ).toBeVisible();
    await expect(v.getByRole("textbox", { name: "Message" })).toHaveCount(0);
    await axe(v, "try (off)");

    // D2: on in Settings.
    await setDemo(page, true);
    const start = Date.now();
    await v.goto("/try");
    await expect(
      v.getByRole("heading", { name: /Lanternfly Guide/ }),
    ).toBeVisible();
    await expect(v.getByText("Demo", { exact: true })).toBeVisible();
    await expect(
      v.getByText(
        "Scripted replies and synthetic content. Nothing you type is kept.",
      ),
    ).toBeVisible();
    const starters = v.getByRole("button", { name: /\?$/ });
    await expect(starters).toHaveCount(4);
    await axe(v, "try (on)");

    // D3: a starter gives a cited answer; its chip opens the passage (SC-001: under 30 s;
    // the landing page's Try it entry arrives in PR3).
    await v
      .getByRole("button", { name: "Does Lanternfly work offline?" })
      .click();
    const chip = v.getByRole("button", { name: /^Citation 1:/ });
    await expect(chip).toBeVisible();
    expect(Date.now() - start).toBeLessThan(30_000);
    await chip.click();
    const dialog = v.getByRole("dialog");
    await expect(dialog.locator("mark")).toContainText(/offline/i);
    // Check contrast once the dialog has finished fading in.
    await expect(dialog).toHaveCSS("opacity", "1");
    await axe(v, "try citation");
    await v.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // D4: not covered.
    const box = v.getByRole("textbox", { name: "Message" });
    await box.fill("What's the capital of France?");
    await v.getByRole("button", { name: "Send" }).click();
    await expect(v.getByText(/My sources don't cover that/)).toBeVisible();

    // D5: the tool card, approved.
    await box.fill("How do I create a storage account in Azure?");
    await box.press("Enter");
    const card = v
      .getByRole("group", { name: "Search Microsoft Learn" })
      .last();
    await expect(card).toContainText(
      "How do I create a storage account in Azure?",
    );
    await axe(v, "try approval card");
    await card.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(card).toContainText("Searched with your approval.");
    await expect(
      v.getByRole("button", { name: /^Citation T1:/ }),
    ).toBeVisible();

    // D6: declined: nothing runs, and the guide says so.
    await box.fill("How do I install Windows Server?");
    await v.getByRole("button", { name: "Send" }).click();
    const second = v
      .getByRole("group", { name: "Search Microsoft Learn" })
      .last();
    await second.getByRole("button", { name: "Decline" }).click();
    await expect(second).toContainText("Declined. Nothing was looked up.");
    await expect(v.getByText(/I didn't look it up/)).toBeVisible();

    // D8: a reload starts over.
    await v.reload();
    await expect(v.getByText(/My sources don't cover that/)).toHaveCount(0);
    await expect(starters).toHaveCount(4);

    // Keyboard only: a starter and the composer are reachable and work.
    await v.keyboard.press("Tab");
    let reached = false;
    for (let i = 0; i < 12 && !reached; i++) {
      reached = await v.evaluate(
        () =>
          document.activeElement?.textContent === "How do I export my notes?",
      );
      if (!reached) await v.keyboard.press("Tab");
    }
    expect(reached).toBe(true);
    await v.keyboard.press("Enter");
    await expect(v.getByRole("button", { name: /^Citation 1:/ })).toBeVisible();

    // The owner signed in on the same browser sees the sandbox, not the studio (G2).
    await page.goto("/try");
    await expect(
      page.getByRole("heading", { name: /Lanternfly Guide/ }),
    ).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0);
    await expect(page.getByText("YOUR PERSONAS")).toHaveCount(0);
  } finally {
    await visitor.close();
    await setDemo(page, false);
  }
});
