import { describe, expect, it } from "vitest";
import {
  DesignError,
  loadDesign,
  renderTokensCss,
  renderTokenValuesTs,
  resolveTokens,
  toCssVariables,
} from "@/lib/design/tokens";
import { designMd } from "./fixtures/design-fixture";

/** 015 T009 (research R1, R2; data-model.md): loading DESIGN.md and generating CSS. */
describe("loadDesign", () => {
  it("splits the front matter and lists the ## sections with their lines", () => {
    const d = loadDesign(designMd());
    expect(d.tokens.version).toBe("alpha");
    expect(d.sections.map((s) => s.title)).toHaveLength(10);
    expect(d.sections[0]).toMatchObject({ title: "Overview" });
    const md = designMd();
    const line = md.split("\n").indexOf("## Overview") + 1;
    expect(d.sections[0].line).toBe(line);
  });

  it("gives each token path the line it is on", () => {
    const d = loadDesign(designMd());
    // Line 1 is ---, so the first YAML line is line 2.
    expect(d.lineOf("version")).toBe(2);
    expect(d.lineOf("colors.surface.background")).toBe(6);
  });

  it("reads documented exceptions from the Colors section", () => {
    const d = loadDesign(
      designMd({
        colorsBody:
          "### Exceptions\n\n- `#0006` — the dialog backdrop\n- `#FFFFFF0D` — a faint highlight on hover\n\n### Other\n\n- `#123456` — not an exception",
      }),
    );
    expect(d.exceptions.map((e) => [e.value, e.reason])).toEqual([
      ["#0006", "the dialog backdrop"],
      ["#ffffff0d", "a faint highlight on hover"],
    ]);
  });

  it("refuses a file without front matter, and reports YAML errors on the file's line", () => {
    expect(() => loadDesign("# no front matter")).toThrow(DesignError);
    try {
      loadDesign("---\nversion: alpha\ncolors:\n  - red\n---\n");
      expect.unreachable();
    } catch (e) {
      expect((e as DesignError).line).toBe(4);
      expect((e as DesignError).rule).toBe("syntax");
    }
  });

  it("ignores ## headings inside fenced code blocks", () => {
    const md = designMd() + "\n```md\n## Not a section\n```\n";
    expect(loadDesign(md).sections).toHaveLength(10);
  });
});

describe("resolveTokens", () => {
  it("resolves references to primitive values", () => {
    const r = resolveTokens(loadDesign(designMd()));
    expect(r.errors).toEqual([]);
    expect(r.values.get("colors.border.focus")).toBe("#c6db9d");
    expect(r.values.get("components.button-primary.textColor")).toBe("#222b18");
  });

  it("allows a component to reference a typography group", () => {
    const r = resolveTokens(loadDesign(designMd()));
    expect(r.values.get("components.button-primary.typography")).toBe(
      "{typography.body}",
    );
  });

  const withYaml = (yaml: string) =>
    resolveTokens(loadDesign(designMd({ yaml })));

  it("refuses a missing target", () => {
    const r = withYaml('version: alpha\ncolors:\n  a: "{colors.nope}"');
    expect(r.errors[0]).toMatchObject({
      path: "colors.a",
      line: 4,
    });
    expect(r.errors[0].message).toMatch(/colors\.nope/);
  });

  it("refuses a group target outside components", () => {
    const r = withYaml(
      'version: alpha\ncolors:\n  g:\n    x: "#000000"\n  a: "{colors.g}"',
    );
    expect(r.errors[0].message).toMatch(/group/);
  });

  it("refuses a cycle", () => {
    const r = withYaml(
      'version: alpha\ncolors:\n  a: "{colors.b}"\n  b: "{colors.a}"',
    );
    expect(r.errors.some((e) => /cycle/.test(e.message))).toBe(true);
  });

  it("refuses a flat/grouped name collision", () => {
    const r = withYaml(
      'version: alpha\ncolors:\n  primary-light: "#ffffff"\n  primary:\n    light: "#eeeeee"',
    );
    expect(r.errors.some((e) => /collides/.test(e.message))).toBe(true);
  });
});

describe("renderTokenValuesTs (015 PR3)", () => {
  it("generates a typed map of the same values for code that needs them", () => {
    const ts = renderTokenValuesTs(loadDesign(designMd()));
    expect(ts.split("\n")[0]).toMatch(/GENERATED from DESIGN\.md/);
    expect(ts).toContain('  "--background": "#131515",\n');
    expect(ts).toContain('  "--rounded-md": "7px",\n');
    expect(ts).toMatch(/^export const TOKEN_VALUES = \{$/m);
    expect(ts.endsWith("} as const;\n")).toBe(true);
  });

  it("uses single quotes for a value that contains double quotes, as Prettier does", () => {
    const yaml =
      'version: alpha\ntypography:\n  heading:\n    fontFamily: Georgia, "Times New Roman", serif';
    expect(renderTokenValuesTs(loadDesign(designMd({ yaml })))).toContain(
      `  "--font-heading-family": 'Georgia, "Times New Roman", serif',\n`,
    );
  });
});

describe("toCssVariables and renderTokensCss", () => {
  it("maps tokens to the app's variable names (data-model.md)", () => {
    const vars = new Map(toCssVariables(loadDesign(designMd())));
    expect(vars.get("--background")).toBe("#131515");
    expect(vars.get("--card")).toBe("#1b1d1c");
    expect(vars.get("--foreground")).toBe("#e9e9e4");
    expect(vars.get("--muted-foreground")).toBe("#92958e");
    expect(vars.get("--primary")).toBe("#c6db9d");
    expect(vars.get("--primary-foreground")).toBe("#222b18");
    expect(vars.get("--border")).toBe("#30332e");
    expect(vars.get("--ring")).toBe("#c6db9d");
    expect(vars.get("--destructive")).toBe("#d78d87");
    expect(vars.get("--identity-rose")).toBe("#c0a3b0");
    // The old --rose alias was retired in 015 PR3.
    expect(vars.has("--rose")).toBe(false);
    expect(vars.get("--rounded-md")).toBe("7px");
    expect(vars.get("--space-sm")).toBe("8px");
    expect(vars.get("--motion-fast-duration")).toBe("180ms");
    expect(vars.get("--motion-fast-easing")).toBe("ease");
    expect(vars.get("--font-body-family")).toBe("Arial, Helvetica, sans-serif");
    expect(vars.get("--font-body-size")).toBe("14px");
    expect(vars.get("--font-body-weight")).toBe("400");
    // Never Tailwind's theme namespace (analyze I1).
    expect([...vars.keys()].some((k) => k.startsWith("--color-"))).toBe(false);
    // Components are references, not variables.
    expect([...vars.keys()].some((k) => k.includes("button"))).toBe(false);
  });

  it("names other colours by their path without the group prefix", () => {
    const yaml =
      'version: alpha\ncolors:\n  surface:\n    sidebar: "#101211"\n  border:\n    subtle: "#272a26"';
    const vars = new Map(toCssVariables(loadDesign(designMd({ yaml }))));
    expect(vars.get("--surface-sidebar")).toBe("#101211");
    expect(vars.get("--border-subtle")).toBe("#272a26");
  });

  it("renders deterministic CSS with a generated-file header", () => {
    const d = loadDesign(designMd());
    const css = renderTokensCss(d);
    expect(css).toBe(renderTokensCss(loadDesign(designMd())));
    expect(css.split("\n")[0]).toMatch(/GENERATED from DESIGN\.md/);
    expect(css).toContain(":root {\n  --background: #131515;\n");
    expect(css.endsWith("}\n")).toBe(true);
  });
});
