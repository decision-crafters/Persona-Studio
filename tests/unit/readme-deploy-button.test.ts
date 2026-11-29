import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { deployUrl } from "@/lib/repo-url";

/**
 * 018 T004, T009 (FR-001–FR-005, FR-007; SC-004): the README's Deploy button is the same
 * one-click link the landing page uses (one source, lib/repo-url.ts), it carries no secret,
 * and the deploy guide has the section the button links to.
 */
const README = readFileSync("README.md", "utf8");
const GUIDE = readFileSync("docs/deploy.md", "utf8");
const REPO = "https://github.com/decision-crafters/Persona-Studio";

function readmeButtons(): string[] {
  return [
    ...README.matchAll(
      /\[!\[Deploy with Vercel\]\(https:\/\/vercel\.com\/button\)\]\(([^)\s]+)\)/g,
    ),
  ].map((m) => m[1]);
}

describe("the README's Deploy button", () => {
  it("is the one-click link from deployUrl(), everywhere it appears", () => {
    const buttons = readmeButtons();
    expect(buttons.length).toBeGreaterThanOrEqual(1);
    for (const b of buttons) expect(b).toBe(deployUrl(REPO));
  });

  it("holds no value for any requested key (FR-007)", () => {
    for (const key of [
      "OLLAMA_API_KEY",
      "BETTER_AUTH_SECRET",
      "APP_ENCRYPTION_KEY",
      "OWNER_EMAIL",
    ])
      expect(README).not.toMatch(new RegExp(`${key}=[^\\s|\`,]{8,}`));
  });
});

describe("the deploy guide", () => {
  it("has the section the button links to", () => {
    expect(GUIDE).toMatch(/^## Deploy with the button$/m);
  });

  it("is summarised in the README: the Pro plan and a link to the section", () => {
    const section = README.slice(
      README.indexOf("### Deploy with Vercel"),
      README.indexOf("## Environment variables"),
    );
    expect(section).toMatch(/Pro plan/);
    expect(section).toContain("docs/deploy.md#deploy-with-the-button");
  });
});
