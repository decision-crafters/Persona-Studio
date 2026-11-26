import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/design/contrast";
import { TOKEN_VALUES } from "@/lib/design/token-values";
import { accentText, nearPrimary, personaStyle } from "@/lib/persona-context";
import { presetAccents as PRESET_ACCENTS } from "@/lib/mock-data";
import type { Persona } from "@/lib/types";

/** 015 T028 (FR-010, research R7, analyze U2): persona colour is identity only. */
const persona = (accent: string) => ({ accent }) as Persona;
const dark = TOKEN_VALUES["--background"];
const light = TOKEN_VALUES["--foreground"];
const valueOf = (v: string) => (v === "var(--background)" ? dark : light);

describe("personaStyle", () => {
  it("sets only the identity variables, never the primary or the ring", () => {
    const style = personaStyle(persona("#c0a3b0")) as Record<string, string>;
    expect(Object.keys(style).sort()).toEqual([
      "--persona-accent",
      "--persona-accent-text",
    ]);
    expect(style["--persona-accent"]).toBe("#c0a3b0");
    expect(style).not.toHaveProperty("--primary");
    expect(style).not.toHaveProperty("--ring");
  });
});

describe("accentText", () => {
  it.each([...PRESET_ACCENTS, "#ffffff", "#000000", "#808080", "#ff00ff"])(
    "text on %s reaches 4.5:1",
    (accent) => {
      expect(
        contrastRatio(valueOf(accentText(accent)), accent),
      ).toBeGreaterThanOrEqual(4.5);
    },
  );

  it("returns a token reference, never a raw colour", () => {
    expect(["var(--background)", "var(--foreground)"]).toContain(
      accentText("#123456"),
    );
  });

  it("falls back to dark text for a colour it can't read", () => {
    expect(accentText("not-a-colour")).toBe("var(--background)");
  });
});

describe("nearPrimary", () => {
  it("flags a persona colour close to the primary lime", () => {
    expect(nearPrimary(TOKEN_VALUES["--primary"])).toBe(true);
    expect(nearPrimary("#b5cd91")).toBe(true);
    expect(nearPrimary("#c0a3b0")).toBe(false);
    expect(nearPrimary("#91bce6")).toBe(false);
  });
});
