import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { TOKEN_VALUES } from "../../lib/design/token-values";
import { nearPrimary } from "../../lib/persona-context";
import { createPersona, signIn } from "./helpers";

/**
 * 015 T029 (US3, FR-010, FR-011, SC-003): a persona's colour marks identity only.
 * Primary buttons, sliders and the focus ring use the site primary in the library,
 * the editor and chat, whatever the persona's colour; the library has one primary action.
 */
const rgb = (hex: string) => {
  const h = hex.replace("#", "");
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return `rgb(${n(0)}, ${n(2)}, ${n(4)})`;
};
const PRIMARY = TOKEN_VALUES["--primary"];

async function scopeVars(page: Page, selector: string) {
  return page.locator(selector).evaluate((el) => {
    const s = getComputedStyle(el);
    return {
      accent: s.getPropertyValue("--persona-accent").trim(),
      primary: s.getPropertyValue("--primary").trim(),
      ring: s.getPropertyValue("--ring").trim(),
    };
  });
}

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).analyze();
  const bad = r.violations
    .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
    .map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.html) }));
  expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
}

test("persona colour is identity only; one primary creation action", async ({
  page,
}, info) => {
  await signIn(page);

  // A persona whose colour is clearly not the primary (presets are assigned in turn).
  let edit = "";
  let accent = "";
  for (let i = 0; i < 4; i++) {
    edit = await createPersona(page, `Accent Sample ${info.project.name} ${i}`);
    accent = (await scopeVars(page, ".editor-page")).accent;
    if (accent && !nearPrimary(accent)) break;
  }
  expect(nearPrimary(accent), `picked accent ${accent}`).toBe(false);

  // Editor: the persona's colour doesn't replace the primary or the ring.
  await page.goto(edit.replace("?tab=knowledge", "?tab=soul"));
  const editor = await scopeVars(page, ".editor-page");
  expect(editor.primary).toBe(PRIMARY);
  expect(editor.ring).toBe(PRIMARY);
  await expect(page.getByRole("button", { name: "Save persona" })).toHaveCSS(
    "background-color",
    rgb(PRIMARY),
  );
  const slider = page.locator('.editor-page input[type="range"]').first();
  await expect(slider).toHaveCSS("accent-color", rgb(PRIMARY));
  // The identity mark keeps the persona's colour.
  await expect(page.locator(".editor-page .portrait").first()).toHaveCSS(
    "outline-color",
    rgb(accent),
  );
  await axe(page);

  // Chat.
  await page.goto(edit.replace(/\/edit.*$/, ""));
  await page.waitForURL(/\/chat\/[^/]+$/);
  const chat = await scopeVars(page, ".chat-layout");
  expect(chat.primary).toBe(PRIMARY);
  expect(chat.ring).toBe(PRIMARY);
  await page.getByLabel("Message", { exact: true }).fill("Hello");
  await expect(page.getByRole("button", { name: "Send message" })).toHaveCSS(
    "background-color",
    rgb(PRIMARY),
  );
  await axe(page);

  // Library: one primary button; Quick create says what it does; Rooms is a link.
  await page.goto("/studio");
  const actions = page.locator(".heading-actions");
  await expect(
    actions.locator('[data-slot="button"], a').filter({ hasText: /\S/ }),
  ).not.toHaveCount(0);
  const primaries = await actions
    .locator("a, button")
    .evaluateAll(
      (els, bg) =>
        els
          .filter((e) => getComputedStyle(e).backgroundColor === bg)
          .map((e) => e.textContent?.trim()),
      rgb(PRIMARY),
    );
  expect(primaries).toEqual(["New persona"]);
  const quick = page.getByRole("button", { name: "Quick create", exact: true });
  await expect(quick).toHaveAccessibleDescription(
    "Quick create starts a persona from just a name.",
  );
  await expect(page.getByRole("link", { name: "New room" })).toHaveCount(0);
  await axe(page);
});
