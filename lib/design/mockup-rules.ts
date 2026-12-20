import type { Design, RuleName } from "./tokens";

export type MockupIssue = {
  file: string;
  line: number;
  rule: RuleName;
  message: string;
  text: string;
};

/**
 * Stricter token checks for the front-end mockup and other new screens
 * (`app/mockup/`, `components/mockup/`). The live studio still has older type
 * sizes and page widths, so these rules do not scan `app/globals.css`.
 */

const COLOR_LITERAL =
  /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b|\b(?:rgba?|hsla?)\([^)]*\)/g;

const TYPE_UTILITY =
  /\b(?:sm:|md:|lg:|xl:)?text-(?:xs|sm|base|lg|xl|[2-9]xl)\b|\btext-\[[^\]]+\]/g;

const SPACE_UTILITY =
  /\b(?:sm:|md:|lg:|xl:)?(?:p|px|py|pt|pr|pb|pl|m|mx|my|mt|mr|mb|ml|gap|gap-x|gap-y|space-x|space-y)-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])/g;

const WIDTH_UTILITY =
  /\b(?:sm:|md:|lg:|xl:)?max-w-(?!full\b|none\b)(?:\[[^\]]+\]|[\w.%-]+)/g;

const RADIUS_UTILITY =
  /\brounded(?:-[trbl]{1,2})?-(?:xs|sm|md|lg|xl|2xl|3xl|4xl|full|\[[^\]]+\])/g;

function tokenArbitrary(util: string, token: RegExp): boolean {
  const inner = /\[(?:length:)?([^\]]+)\]/.exec(util)?.[1];
  return Boolean(inner && token.test(inner));
}

function stripJsComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "))
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function eachLiteral(
  source: string,
  visit: (text: string, line: number) => void,
) {
  const text = stripJsComments(source);
  for (const lit of text.matchAll(/(["`])((?:\\.|(?!\1)[\s\S])*?)\1/g))
    visit(lit[2], lineAt(text, lit.index ?? 0));
}

function issue(
  file: string,
  line: number,
  rule: RuleName,
  message: string,
): MockupIssue {
  return {
    file,
    line,
    rule,
    message,
    text: `${file}:${line} ${rule} — ${message}`,
  };
}

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
}

function lineAt(text: string, index: number) {
  return text.slice(0, index).split("\n").length;
}

function allowedColours(design: Design): Set<string> {
  return new Set(design.exceptions.map((e) => e.value.toLowerCase()));
}

/** Hex and functional colours in a mockup stylesheet or component. */
export function checkMockupColours(
  design: Design,
  file: string,
  source: string,
  kind: "css" | "tsx",
): MockupIssue[] {
  const allowed = allowedColours(design);
  const text =
    kind === "css" ? stripCssComments(source) : stripJsComments(source);
  const out: MockupIssue[] = [];
  if (kind === "tsx") {
    eachLiteral(text, (cls, line) => {
      for (const c of cls.matchAll(COLOR_LITERAL)) {
        const value = c[0].toLowerCase();
        if (allowed.has(value)) continue;
        out.push(
          issue(
            file,
            line,
            "hardcoded",
            `${c[0]} isn't a token; use a var(--…) token or document it under DESIGN.md "### Exceptions"`,
          ),
        );
      }
    });
    return out;
  }
  for (const m of text.matchAll(COLOR_LITERAL)) {
    const value = m[0].toLowerCase();
    if (allowed.has(value)) continue;
    out.push(
      issue(
        file,
        lineAt(text, m.index ?? 0),
        "hardcoded",
        `${m[0]} isn't a token; use a var(--…) token or document it under DESIGN.md "### Exceptions"`,
      ),
    );
  }
  return out;
}

const SPACE_PROPS =
  /^(?:padding|margin|gap|row-gap|column-gap)(?:-(?:top|right|bottom|left|inline|block|inline-start|inline-end|block-start|block-end))?$/;

function tokenOrZero(value: string, prefix: string): boolean {
  const parts = value.split(/\s+/).filter(Boolean);
  return parts.every(
    (p) =>
      p === "0" ||
      p === "auto" ||
      p === "inherit" ||
      new RegExp(`^var\\(--${prefix}[a-z0-9-]+\\)$`).test(p),
  );
}

/** Literal type, spacing, radius and content width in mockup CSS. */
export function checkMockupCss(file: string, css: string): MockupIssue[] {
  const text = stripCssComments(css);
  const out: MockupIssue[] = [];
  const selectors: string[] = [];
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch !== "{" && ch !== "}" && ch !== ";") continue;
    const chunk = text.slice(from, i);
    if (ch === "{") selectors.push(chunk.trim().replace(/\s+/g, " "));
    else {
      const m = /^(\s*)([a-z-]+)\s*:\s*/.exec(chunk);
      if (m) {
        const prop = m[2];
        const value = chunk.slice(m[0].length).trim();
        const line = lineAt(text, from + m[0].length);
        if (
          prop === "font-size" &&
          !/^var\(--font-[a-z0-9-]+-size\)$/.test(value)
        )
          out.push(
            issue(
              file,
              line,
              "scale",
              `font-size ${value} isn't a typography token; use var(--font-*-size)`,
            ),
          );
        if (SPACE_PROPS.test(prop) && !tokenOrZero(value, "space-"))
          out.push(
            issue(
              file,
              line,
              "scale",
              `${prop} ${value} isn't on the spacing scale; use var(--space-*)`,
            ),
          );
        if (
          prop === "border-radius" &&
          value !== "50%" &&
          !tokenOrZero(value, "rounded-")
        )
          out.push(
            issue(
              file,
              line,
              "scale",
              `border-radius ${value} isn't a rounded token; use var(--rounded-*) or 50% for a circle`,
            ),
          );
        if (
          prop === "max-width" &&
          value !== "100%" &&
          value !== "var(--layout-content)" &&
          !/^min\(\s*100%\s*,\s*var\(--layout-content\)\s*\)$/.test(value)
        )
          out.push(
            issue(
              file,
              line,
              "layout",
              `max-width ${value} isn't the content width; use var(--layout-content) or 100%`,
            ),
          );
      }
      if (ch === "}") selectors.pop();
    }
    from = i + 1;
  }
  return out;
}

/** Tailwind type, spacing, radius and width utilities in mockup components. */
export function checkMockupTsx(file: string, source: string): MockupIssue[] {
  const out: MockupIssue[] = [];
  eachLiteral(source, (cls, line) => {
    for (const m of cls.matchAll(TYPE_UTILITY)) {
      if (tokenArbitrary(m[0], /^var\(--font-[a-z0-9-]+-size\)$/)) continue;
      out.push(
        issue(
          file,
          line,
          "scale",
          `${m[0]} isn't a typography token; use a mockup class that sets var(--font-*-size)`,
        ),
      );
    }
    for (const m of cls.matchAll(SPACE_UTILITY)) {
      if (tokenArbitrary(m[0], /^var\(--space-[a-z0-9-]+\)$/)) continue;
      out.push(
        issue(
          file,
          line,
          "scale",
          `${m[0]} isn't on the spacing scale; use a mockup class that sets var(--space-*)`,
        ),
      );
    }
    for (const m of cls.matchAll(WIDTH_UTILITY)) {
      if (tokenArbitrary(m[0], /^var\(--layout-content\)$/)) continue;
      out.push(
        issue(
          file,
          line,
          "layout",
          `${m[0]} isn't the content width; use var(--layout-content)`,
        ),
      );
    }
    for (const m of cls.matchAll(RADIUS_UTILITY)) {
      if (!m[0].includes("[")) continue;
      if (tokenArbitrary(m[0], /^var\(--rounded-[a-z0-9-]+\)$/)) continue;
      out.push(
        issue(
          file,
          line,
          "scale",
          `${m[0]} isn't a rounded token; use var(--rounded-*)`,
        ),
      );
    }
  });
  return out;
}

export function isMockupPath(file: string): boolean {
  return (
    file.startsWith("app/mockup/") || file.startsWith("components/mockup/")
  );
}
