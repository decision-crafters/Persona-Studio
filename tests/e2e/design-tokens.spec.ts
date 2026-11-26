import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { loadDesign, toCssVariables } from "../../lib/design/tokens";
import { createPersona, signIn } from "./helpers";

/**
 * 015 T014 (SC-006, research R11): the live styles come from DESIGN.md. On the library,
 * a persona editor, chat and Settings, every generated variable at the page root equals
 * its token, and the body and the primary button render with the token colours.
 */
const vars = toCssVariables(loadDesign(readFileSync("DESIGN.md", "utf8")));
const token = new Map(vars);

const rgb = (hex: string) => {
  const h = hex.replace("#", "");
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return `rgb(${n(0)}, ${n(2)}, ${n(4)})`;
};

/** The CSS minifier may rewrite a value (`180ms` → `.18s`); compare what it means. */
function normalize(value: string): string {
  const d = /^(\d*\.?\d+)(ms|s)$/.exec(value.trim());
  if (d) return `${Number(d[1]) * (d[2] === "s" ? 1000 : 1)}ms`;
  return value.trim().toLowerCase();
}

async function rootVariables(page: Page) {
  return page.evaluate(
    (names) => {
      const s = getComputedStyle(document.documentElement);
      return Object.fromEntries(
        names.map((n) => [n, s.getPropertyValue(n).trim()]),
      );
    },
    vars.map(([n]) => n),
  );
}

async function expectTokens(page: Page, label: string) {
  const live = await rootVariables(page);
  for (const [name, value] of vars)
    expect(normalize(live[name]), `${label} ${name}`).toBe(normalize(value));
  const body = await page.evaluate(() => {
    const s = getComputedStyle(document.body);
    return { bg: s.backgroundColor, fg: s.color, font: s.fontFamily };
  });
  expect(body.bg, `${label} body background`).toBe(
    rgb(token.get("--background")!),
  );
  expect(body.fg, `${label} body text`).toBe(rgb(token.get("--foreground")!));
  expect(body.font).toContain("Arial");
}

test("the live styles equal the DESIGN.md tokens", async ({ page }, info) => {
  test.skip(
    info.project.name !== "desktop",
    "styles are the same at every width",
  );
  await signIn(page);
  const edit = await createPersona(page, "Token Sample");

  await page.goto("/studio");
  await expectTokens(page, "library");
  const primary = page.getByRole("link", { name: "New persona" }).first();
  await expect(primary).toHaveCSS(
    "background-color",
    rgb(token.get("--primary")!),
  );
  await expect(primary).toHaveCSS(
    "color",
    rgb(token.get("--primary-foreground")!),
  );

  await page.goto(edit);
  await expectTokens(page, "editor");

  await page.goto(edit.replace(/\/edit.*$/, ""));
  await page.waitForURL(/\/chat\/[^/]+$/);
  await expectTokens(page, "chat");

  await page.goto("/settings");
  await expectTokens(page, "settings");
});
