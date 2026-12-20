import { describe, expect, it } from "vitest";
import { checkDesign } from "@/lib/design/rules";
import { loadDesign, renderTokensCss } from "@/lib/design/tokens";
import { designMd } from "./fixtures/design-fixture";

const md = designMd();
const base = {
  designMd: md,
  tokensCss: renderTokensCss(loadDesign(md)),
  globalsCss: '@import "tailwindcss";\n',
  hardcoded: true,
};

describe("mockup design rules", () => {
  it("fails when layout.content is missing", () => {
    const bare = designMd({
      yaml: 'version: alpha\ncolors:\n  primary: "#c6db9d"',
    });
    const out = checkDesign({
      ...base,
      designMd: bare,
      tokensCss: renderTokensCss(loadDesign(bare)),
    });
    expect(out.some((i) => i.rule === "layout")).toBe(true);
  });

  it("fails on a hardcoded colour in a component", () => {
    const out = checkDesign({
      ...base,
      sources: [
        {
          file: "components/example.tsx",
          text: 'const x = "text-[#ff0000]";\n',
          kind: "tsx",
        },
      ],
    });
    expect(out.some((i) => i.rule === "hardcoded")).toBe(true);
  });

  it("fails on off-scale type, spacing and width in the mockup", () => {
    const out = checkDesign({
      ...base,
      sources: [
        {
          file: "app/mockup/mockup.css",
          text: ".x { font-size: 15px; padding: 13px; max-width: 720px; }\n",
          kind: "css",
        },
        {
          file: "components/mockup/x.tsx",
          text: 'export const c = "text-sm gap-3 max-w-5xl";\n',
          kind: "tsx",
        },
      ],
    });
    expect(out.some((i) => i.rule === "scale")).toBe(true);
    expect(out.some((i) => i.rule === "layout")).toBe(true);
  });

  it("fails on multiline utilities, vw widths and directional radii", () => {
    const out = checkDesign({
      ...base,
      sources: [
        {
          file: "app/mockup/wide.css",
          text: ".x { max-width: 80vw; }\n",
          kind: "css",
        },
        {
          file: "components/mockup/multi.tsx",
          text: "export const c = `\n  text-sm gap-3 max-w-5xl rounded-t-[13px]\n`;\n",
          kind: "tsx",
        },
      ],
    });
    expect(out.some((i) => i.rule === "scale")).toBe(true);
    expect(out.some((i) => i.rule === "layout")).toBe(true);
  });

  it("allows token arbitrary utilities", () => {
    const out = checkDesign({
      ...base,
      sources: [
        {
          file: "components/mockup/ok.tsx",
          text: 'export const c = "text-[length:var(--font-body-size)] gap-[var(--space-xl)] max-w-[var(--layout-content)] rounded-[var(--rounded-lg)]";\n',
          kind: "tsx",
        },
      ],
    });
    expect(out.filter((i) => i.file.startsWith("components/mockup/"))).toEqual(
      [],
    );
  });

  it("passes token-only mockup CSS", () => {
    const out = checkDesign({
      ...base,
      sources: [
        {
          file: "app/mockup/ok.css",
          text: ".x { font-size: var(--font-body-size); padding: var(--space-xl); max-width: var(--layout-content); }\n",
          kind: "css",
        },
      ],
    });
    expect(out.filter((i) => i.file.startsWith("app/mockup/"))).toEqual([]);
  });
});
