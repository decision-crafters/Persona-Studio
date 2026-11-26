import { describe, expect, it } from "vitest";
import { checkDesign, type CheckInput } from "@/lib/design/rules";
import { loadDesign, renderTokensCss } from "@/lib/design/tokens";
import { designMd, SECTIONS } from "./fixtures/design-fixture";

/** 015 T011 (contracts/commands.md; research R4 and analyze C1, U1). */
const GLOBALS = `@import "tailwindcss";
@import "./design-tokens.css";
@theme inline {
  --color-primary: var(--primary);
  --radius-md: var(--rounded-md);
}
:root {
  color-scheme: dark;
}
/* see #191 and #190 */
.card { background: var(--card); }
`;

function input(over: Partial<CheckInput> = {}): CheckInput {
  const md = over.designMd ?? designMd();
  return {
    designMd: md,
    tokensCss: over.tokensCss ?? renderTokensCss(loadDesign(md)),
    globalsCss: over.globalsCss ?? GLOBALS,
    hardcoded: over.hardcoded ?? true,
  };
}
const rules = (i: CheckInput) => checkDesign(i).map((x) => x.rule);

describe("checkDesign", () => {
  it("passes a valid design", () => {
    expect(checkDesign(input())).toEqual([]);
  });

  it("formats each issue as file:line rule — message", () => {
    const [issue] = checkDesign(
      input({ globalsCss: GLOBALS + ".x { color: #123456; }\n" }),
    );
    expect(issue).toMatchObject({
      file: "app/globals.css",
      line: 12,
      rule: "hardcoded",
    });
    expect(issue.text).toBe(`app/globals.css:12 hardcoded — ${issue.message}`);
  });

  describe("sections", () => {
    it("fails on the wrong order", () => {
      const s = [...SECTIONS];
      [s[1], s[2]] = [s[2], s[1]];
      expect(rules(input({ designMd: designMd({ sections: s }) }))).toContain(
        "sections",
      );
    });
    it("fails on a duplicate", () => {
      const s = [...SECTIONS, "Colors"];
      expect(rules(input({ designMd: designMd({ sections: s }) }))).toContain(
        "sections",
      );
    });
    it("fails on a missing section", () => {
      const s = SECTIONS.filter((x) => x !== "Shapes");
      expect(rules(input({ designMd: designMd({ sections: s }) }))).toContain(
        "sections",
      );
    });
    it("accepts the format's other names", () => {
      const s = SECTIONS.map((x) =>
        x === "Overview"
          ? "Brand & Style"
          : x === "Layout"
            ? "Layout & Spacing"
            : x === "Elevation & Depth"
              ? "Elevation"
              : x === "Motion"
                ? "Motion & Micro-interaction"
                : x,
      );
      expect(
        checkDesign(input({ designMd: designMd({ sections: s }) })),
      ).toEqual([]);
    });
  });

  it("syntax: reports a parse error and stops", () => {
    const md = "---\nversion: alpha\ncolors:\n  - red\n---\n";
    const out = checkDesign(input({ designMd: md, tokensCss: "" }));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      rule: "syntax",
      line: 4,
      file: "DESIGN.md",
    });
  });

  it("references: reports a missing target with its line", () => {
    const yaml = 'version: alpha\ncolors:\n  primary: "{colors.nope}"';
    const md = designMd({ yaml });
    const out = checkDesign(input({ designMd: md }));
    expect(out.find((x) => x.rule === "references")).toMatchObject({ line: 4 });
  });

  describe("contrast (role-based, analyze C1)", () => {
    const base = designMd().split("\n");
    const swap = (from: string, to: string) =>
      base.map((l) => (l.includes(from) ? l.replace(from, to) : l)).join("\n");

    it("checks on-primary only on the primary (dark on the dark surfaces is fine)", () => {
      // #222b18 on #131515 is about 1.1:1, and must not fail.
      expect(rules(input())).not.toContain("contrast");
    });
    it("fails when muted text is too dim on a surface", () => {
      const md = swap('muted: "#92958e"', 'muted: "#3a3d38"');
      const out = checkDesign(input({ designMd: md }));
      const issue = out.find((x) => x.rule === "contrast");
      expect(issue?.message).toMatch(
        /colors\.text\.muted on colors\.surface\.(background|card)/,
      );
      expect(issue?.message).toMatch(/4\.5:1/);
    });
    it("checks other text shades on the reading surfaces (background and card)", () => {
      const lines = designMd().split("\n");
      const at = lines.findIndex((l) => l.includes('muted: "#92958e"'));
      const ok = [...lines];
      ok.splice(at + 1, 0, '    subtle: "#7e8875"');
      // 4.94:1 on the background, 4.57:1 on the card; secondary isn't checked.
      expect(rules(input({ designMd: ok.join("\n") }))).not.toContain(
        "contrast",
      );
      const dim = [...lines];
      dim.splice(at + 1, 0, '    subtle: "#626c51"');
      const out = checkDesign(input({ designMd: dim.join("\n") }));
      expect(
        out.some(
          (x) =>
            x.rule === "contrast" && /colors\.text\.subtle/.test(x.message),
        ),
      ).toBe(true);
    });
    it("fails when on-primary is unreadable on the primary", () => {
      const md = swap('on-primary: "#222b18"', 'on-primary: "#b0c48a"');
      expect(rules(input({ designMd: md }))).toContain("contrast");
    });
    it("fails when a component's text is unreadable on its background", () => {
      const md = swap(
        'textColor: "{colors.text.on-primary}"',
        'textColor: "{colors.primary}"',
      );
      expect(
        checkDesign(input({ designMd: md })).some(
          (x) => x.rule === "contrast" && /button-primary/.test(x.message),
        ),
      ).toBe(true);
    });
    it("needs 3:1 for the focus ring on every surface", () => {
      const md = swap('focus: "{colors.primary}"', 'focus: "#202322"');
      expect(
        checkDesign(input({ designMd: md })).some(
          (x) => x.rule === "contrast" && /border\.focus/.test(x.message),
        ),
      ).toBe(true);
    });
  });

  it("generated: fails when token-values.ts is out of date", () => {
    const out = checkDesign({
      ...input(),
      tokensTs: "export const TOKEN_VALUES = {} as const;\n",
    });
    expect(out.map((x) => x.rule)).toEqual(["generated"]);
    expect(out[0].file).toBe("lib/design/token-values.ts");
  });

  it("generated: fails when design-tokens.css was edited by hand", () => {
    const css = renderTokensCss(loadDesign(designMd())).replace(
      "--primary: #c6db9d",
      "--primary: #ff0000",
    );
    const out = checkDesign(input({ tokensCss: css }));
    expect(out.map((x) => x.rule)).toEqual(["generated"]);
    expect(out[0].file).toBe("app/design-tokens.css");
  });

  describe("hardcoded", () => {
    it("fails on a colour outside var() and the exceptions", () => {
      expect(
        rules(input({ globalsCss: GLOBALS + ".x { color: rgb(1, 2, 3); }\n" })),
      ).toEqual(["hardcoded"]);
    });
    it("allows documented exceptions, case-insensitively", () => {
      const md = designMd({
        colorsBody: "### Exceptions\n\n- `#0006` — the dialog backdrop",
      });
      expect(
        checkDesign(
          input({
            designMd: md,
            globalsCss: GLOBALS + ".b { background: #0006; }\n",
          }),
        ),
      ).toEqual([]);
    });
    it("ignores issue references in comments", () => {
      expect(rules(input())).not.toContain("hardcoded");
    });
    it("is skipped when not enabled", () => {
      expect(
        checkDesign(
          input({
            hardcoded: false,
            globalsCss: GLOBALS + ".x { color: #123456; }\n",
          }),
        ),
      ).toEqual([]);
    });
  });

  describe("redefined (analyze U1)", () => {
    it("fails when globals.css redefines a generated variable", () => {
      const css = GLOBALS + ".editor { --primary: var(--rose); }\n";
      const out = checkDesign(input({ globalsCss: css }));
      expect(out.map((x) => x.rule)).toEqual(["redefined"]);
      expect(out[0].message).toMatch(/--primary/);
    });
    it("allows the @theme inline mappings", () => {
      expect(rules(input())).not.toContain("redefined");
    });
  });
});
