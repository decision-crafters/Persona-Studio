import { contrastRatio, isLargeText, parseColor } from "./contrast";
import {
  DesignError,
  loadDesign,
  renderTokensCss,
  renderTokenValuesTs,
  resolveTokens,
  toCssVariables,
  type Design,
  type RuleName,
} from "./tokens";
import type { YamlMap } from "./yaml-subset";
import {
  checkMockupColours,
  checkMockupCss,
  checkMockupTsx,
  isMockupPath,
} from "./mockup-rules";

/**
 * The design check's rules (015 FR-007, FR-008; contracts/commands.md). Each issue is
 * reported as `file:line rule — message`.
 */
export type CheckInput = {
  designMd: string;
  tokensCss: string;
  globalsCss: string;
  /** The `hardcoded` rule is enabled once the stylesheet is on the tokens (T027). */
  hardcoded: boolean;
  /** lib/design/token-values.ts, when present (015 PR3). */
  tokensTs?: string;
  /** Component and mockup sources scanned for hardcoded colours. */
  sources?: { file: string; text: string; kind: "css" | "tsx" }[];
};

export type Issue = {
  file: string;
  line: number;
  rule: RuleName;
  message: string;
  text: string;
};

export const FILES = {
  design: "DESIGN.md",
  tokens: "app/design-tokens.css",
  tokenValues: "lib/design/token-values.ts",
  globals: "app/globals.css",
} as const;

function issue(
  file: string,
  line: number,
  rule: RuleName,
  message: string,
): Issue {
  return {
    file,
    line,
    rule,
    message,
    text: `${file}:${line} ${rule} — ${message}`,
  };
}

/** The format's sections, in order, with their other accepted names. */
export const SECTION_ORDER: string[][] = [
  ["Overview", "Brand & Style"],
  ["Colors"],
  ["Typography"],
  ["Layout", "Layout & Spacing"],
  ["Elevation & Depth", "Elevation"],
  ["Shapes"],
  ["Motion & Micro-interaction", "Motion"],
  ["Voice & Content Strategy"],
  ["Components"],
  ["Do's and Don'ts"],
];

function checkSections(design: Design): Issue[] {
  const out: Issue[] = [];
  const indexOf = (title: string) =>
    SECTION_ORDER.findIndex((names) => names.includes(title));
  const seen = new Map<number, number>();
  let last = -1;
  for (const s of design.sections) {
    const i = indexOf(s.title);
    if (i < 0) continue;
    if (seen.has(i)) {
      out.push(
        issue(
          FILES.design,
          s.line,
          "sections",
          `"${s.title}" appears twice (first on line ${seen.get(i)})`,
        ),
      );
      continue;
    }
    seen.set(i, s.line);
    if (i < last)
      out.push(
        issue(
          FILES.design,
          s.line,
          "sections",
          `"${s.title}" is out of order; the format's order is ${SECTION_ORDER.map((n) => n[0]).join(", ")}`,
        ),
      );
    last = Math.max(last, i);
  }
  SECTION_ORDER.forEach((names, i) => {
    if (!seen.has(i))
      out.push(
        issue(
          FILES.design,
          1,
          "sections",
          `the "${names[0]}" section is missing`,
        ),
      );
  });
  return out;
}

function group(design: Design, path: string): string[] {
  let cur: unknown = design.tokens;
  for (const p of path.split(".")) cur = (cur as YamlMap | undefined)?.[p];
  if (!cur || typeof cur !== "object") return [];
  return Object.entries(cur as YamlMap)
    .filter(([, v]) => typeof v !== "object")
    .map(([k]) => `${path}.${k}`);
}

/** Role-based pairs (research R4, analyze C1). */
function checkContrast(
  design: Design,
  values: Map<string, string | number>,
): Issue[] {
  const out: Issue[] = [];
  const color = (path: string) => {
    const v = values.get(path);
    return typeof v === "string" && parseColor(v) ? v : null;
  };
  const pair = (fgPath: string, bgPath: string, min: number, at: string) => {
    const fg = color(fgPath);
    const bg = color(bgPath);
    if (!fg || !bg || parseColor(bg)!.a < 1) return;
    const ratio = contrastRatio(fg, bg);
    if (ratio + 1e-9 < min)
      out.push(
        issue(
          FILES.design,
          design.lineOf(at),
          "contrast",
          `${fgPath} on ${bgPath} is ${ratio.toFixed(2)}:1; it needs ${min}:1`,
        ),
      );
  };

  const surfaces = group(design, "colors.surface");
  for (const role of ["default", "muted", "danger"]) {
    const fg = `colors.text.${role}`;
    if (!values.has(fg)) continue;
    for (const bg of surfaces) pair(fg, bg, 4.5, fg);
  }
  pair(
    "colors.text.on-primary",
    "colors.primary",
    4.5,
    "colors.text.on-primary",
  );
  // Other text shades (light, soft, subtle, …) are for the reading surfaces only.
  for (const fg of group(design, "colors.text")) {
    const role = fg.slice("colors.text.".length);
    if (["default", "muted", "danger", "on-primary"].includes(role)) continue;
    for (const bg of ["colors.surface.background", "colors.surface.card"])
      if (values.has(bg)) pair(fg, bg, 4.5, fg);
  }
  for (const bg of surfaces)
    pair("colors.border.focus", bg, 3, "colors.border.focus");

  const components = design.tokens.components;
  if (components && typeof components === "object") {
    for (const name of Object.keys(components)) {
      const base = `components.${name}`;
      const fg = color(`${base}.textColor`);
      const bg = color(`${base}.backgroundColor`);
      if (!fg || !bg || parseColor(bg)!.a < 1) continue;
      let min = 4.5;
      const type = values.get(`${base}.typography`);
      const ref =
        typeof type === "string" ? /^\{(.+)\}$/.exec(type)?.[1] : null;
      if (ref) {
        const size = parseFloat(String(values.get(`${ref}.fontSize`) ?? ""));
        const weight = Number(values.get(`${ref}.fontWeight`) ?? 400);
        if (size && isLargeText(size, weight)) min = 3;
      }
      const ratio = contrastRatio(fg, bg);
      if (ratio + 1e-9 < min)
        out.push(
          issue(
            FILES.design,
            design.lineOf(`${base}.textColor`),
            "contrast",
            `${base}: textColor on backgroundColor is ${ratio.toFixed(2)}:1; it needs ${min}:1`,
          ),
        );
    }
  }
  return out;
}

/** Replaces CSS comments with spaces, keeping line numbers and columns. */
function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
}

const lineAt = (text: string, index: number) =>
  text.slice(0, index).split("\n").length;

const COLOR_LITERAL =
  /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b|\b(?:rgba?|hsla?)\([^)]*\)/g;

function checkHardcoded(design: Design, globalsCss: string): Issue[] {
  const allowed = new Set(design.exceptions.map((e) => e.value.toLowerCase()));
  const css = stripCssComments(globalsCss);
  const out: Issue[] = [];
  for (const m of css.matchAll(COLOR_LITERAL)) {
    const value = m[0].toLowerCase();
    if (allowed.has(value)) continue;
    out.push(
      issue(
        FILES.globals,
        lineAt(css, m.index ?? 0),
        "hardcoded",
        `${m[0]} isn't a token; use a var(--…) token or document it under DESIGN.md "### Exceptions"`,
      ),
    );
  }
  return out;
}

/** Ranges of `@theme … { … }` blocks, which map Tailwind names to the tokens. */
function themeBlocks(css: string): [number, number][] {
  const out: [number, number][] = [];
  for (const m of css.matchAll(/@theme\b[^{]*\{/g)) {
    let depth = 1;
    let i = (m.index ?? 0) + m[0].length;
    for (; i < css.length && depth > 0; i++) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}") depth--;
    }
    out.push([m.index ?? 0, i]);
  }
  return out;
}

function checkRedefined(design: Design, globalsCss: string): Issue[] {
  const owned = new Set(toCssVariables(design).map(([name]) => name));
  const css = stripCssComments(globalsCss);
  const blocks = themeBlocks(css);
  const out: Issue[] = [];
  for (const m of css.matchAll(/(--[A-Za-z0-9-]+)\s*:/g)) {
    const at = m.index ?? 0;
    if (blocks.some(([a, b]) => at >= a && at < b)) continue;
    if (!owned.has(m[1])) continue;
    out.push(
      issue(
        FILES.globals,
        lineAt(css, at),
        "redefined",
        `${m[1]} is generated from DESIGN.md; change the token there instead of redefining it here`,
      ),
    );
  }
  return out;
}

export function checkDesign(input: CheckInput): Issue[] {
  let design: Design;
  try {
    design = loadDesign(input.designMd);
  } catch (e) {
    if (e instanceof DesignError)
      return [issue(FILES.design, e.line, e.rule, e.message)];
    throw e;
  }
  const { values, errors } = resolveTokens(design);
  const out: Issue[] = [
    ...checkSections(design),
    ...errors.map((e) => issue(FILES.design, e.line, "references", e.message)),
    ...checkContrast(design, values),
  ];
  if (input.tokensCss !== renderTokensCss(design))
    out.push(
      issue(
        FILES.tokens,
        1,
        "generated",
        "differs from DESIGN.md; run pnpm design:tokens (never edit this file by hand)",
      ),
    );
  if (
    input.tokensTs !== undefined &&
    input.tokensTs !== renderTokenValuesTs(design)
  )
    out.push(
      issue(
        FILES.tokenValues,
        1,
        "generated",
        "differs from DESIGN.md; run pnpm design:tokens (never edit this file by hand)",
      ),
    );
  if (input.hardcoded) out.push(...checkHardcoded(design, input.globalsCss));
  out.push(...checkRedefined(design, input.globalsCss));
  if (!values.has("layout.content"))
    out.push(
      issue(
        FILES.design,
        1,
        "layout",
        "layout.content is missing; new screens need one content width token",
      ),
    );
  for (const src of input.sources ?? []) {
    if (src.kind === "tsx")
      out.push(...checkMockupColours(design, src.file, src.text, "tsx"));
    if (isMockupPath(src.file)) {
      if (src.kind === "css") {
        out.push(...checkMockupColours(design, src.file, src.text, "css"));
        out.push(...checkMockupCss(src.file, src.text));
      } else {
        out.push(...checkMockupTsx(src.file, src.text));
      }
    }
  }
  return out;
}
