import {
  parseYamlSubset,
  YamlSubsetError,
  type YamlMap,
  type YamlValue,
} from "./yaml-subset";

/**
 * DESIGN.md loading, token resolution and the generated CSS (015 research R1, R2;
 * data-model.md). The tokens in the front matter are the single source; the app's CSS
 * variables in `app/design-tokens.css` are generated from them.
 */
export type RuleName =
  | "syntax"
  | "sections"
  | "references"
  | "contrast"
  | "generated"
  | "hardcoded"
  | "redefined"
  | "layout"
  | "scale"
  | "words";

export class DesignError extends Error {
  constructor(
    message: string,
    readonly line: number,
    readonly rule: RuleName = "syntax",
  ) {
    super(message);
  }
}

export type Section = { title: string; line: number };
export type DesignException = { value: string; reason: string; line: number };

export type Design = {
  tokens: YamlMap;
  sections: Section[];
  exceptions: DesignException[];
  /** The file line of a token path (the front matter starts on line 2). */
  lineOf: (path: string) => number;
};

export function loadDesign(md: string): Design {
  const all = md.split("\n");
  if (all[0]?.trim() !== "---")
    throw new DesignError(
      "DESIGN.md must start with a --- front matter block",
      1,
    );
  const end = all.indexOf("---", 1);
  if (end < 0)
    throw new DesignError("the front matter block has no closing ---", 1);
  const lines = new Map<string, number>();
  let tokens: YamlMap;
  try {
    tokens = parseYamlSubset(all.slice(1, end).join("\n"), lines);
  } catch (e) {
    if (e instanceof YamlSubsetError)
      throw new DesignError(e.message.replace(/^line \d+: /, ""), e.line + 1);
    throw e;
  }

  const sections: Section[] = [];
  const exceptions: DesignException[] = [];
  let fenced = false;
  let current = "";
  let sub = "";
  for (let i = end + 1; i < all.length; i++) {
    const text = all[i];
    if (/^\s*(```|~~~)/.test(text)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    const h2 = /^##\s+(.+?)\s*$/.exec(text);
    if (h2 && !text.startsWith("###")) {
      current = h2[1];
      sub = "";
      sections.push({ title: current, line: i + 1 });
      continue;
    }
    const h3 = /^###\s+(.+?)\s*$/.exec(text);
    if (h3) {
      sub = h3[1];
      continue;
    }
    if (current === "Colors" && sub === "Exceptions") {
      const ex = /^-\s+`([^`]+)`\s+—\s+(.+)$/.exec(text.trim());
      if (ex)
        exceptions.push({
          value: ex[1].toLowerCase(),
          reason: ex[2].trim(),
          line: i + 1,
        });
    }
  }
  return {
    tokens,
    sections,
    exceptions,
    // The front matter's first line is file line 2; 0 when the path doesn't exist.
    lineOf: (path) => {
      const n = lines.get(path);
      return n === undefined ? 0 : n + 1;
    },
  };
}

const REF = /^\{([A-Za-z0-9_.-]+)\}$/;

/** Every leaf, by dotted path, in document order. */
function leaves(map: YamlMap, prefix = ""): [string, string | number][] {
  const out: [string, string | number][] = [];
  for (const [k, v] of Object.entries(map)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "object") out.push(...leaves(v, path));
    else out.push([path, v]);
  }
  return out;
}

function lookup(map: YamlMap, path: string): YamlValue | undefined {
  let cur: YamlValue | undefined = map;
  for (const part of path.split(".")) {
    if (typeof cur !== "object" || cur === null) return undefined;
    cur = (cur as YamlMap)[part];
  }
  return cur;
}

export type TokenError = { path: string; line: number; message: string };

/**
 * Resolves `{path}` references to primitive values. A component may reference a
 * typography group, which stays a reference. Missing targets, group targets elsewhere,
 * cycles and flat/grouped name collisions are errors.
 */
export function resolveTokens(design: Design): {
  values: Map<string, string | number>;
  errors: TokenError[];
} {
  const values = new Map<string, string | number>();
  const errors: TokenError[] = [];
  const all = leaves(design.tokens);

  const seen = new Map<string, string>();
  for (const [path] of all) {
    const flat = path.replace(/\./g, "-");
    const other = seen.get(flat);
    if (other)
      errors.push({
        path,
        line: design.lineOf(path),
        message: `"${path}" collides with "${other}" (both flatten to ${flat})`,
      });
    else seen.set(flat, path);
  }

  const resolve = (
    path: string,
    value: string | number,
    chain: string[],
  ): string | number | null => {
    if (typeof value !== "string") return value;
    const m = REF.exec(value);
    if (!m) return value;
    const target = m[1];
    if (chain.includes(target)) {
      errors.push({
        path: chain[0],
        line: design.lineOf(chain[0]),
        message: `reference cycle: ${[...chain, target].join(" → ")}`,
      });
      return null;
    }
    const t = lookup(design.tokens, target);
    if (t === undefined) {
      errors.push({
        path: chain[0],
        line: design.lineOf(chain[0]),
        message: `"${value}" doesn't resolve: there is no token ${target}`,
      });
      return null;
    }
    if (typeof t === "object") {
      if (
        chain[0].startsWith("components.") &&
        target.startsWith("typography.")
      )
        return value;
      errors.push({
        path: chain[0],
        line: design.lineOf(chain[0]),
        message: `"${value}" points to a group, not a value`,
      });
      return null;
    }
    return resolve(target, t, [...chain, target]);
  };

  for (const [path, value] of all) {
    const v = resolve(path, value, [path]);
    if (v !== null) values.set(path, v);
  }
  return { values, errors };
}

/** Colour tokens with the app's established variable names (data-model.md). */
const COLOR_NAMES: Record<string, string> = {
  "colors.surface.background": "--background",
  "colors.text.default": "--foreground",
  "colors.surface.card": "--card",
  "colors.surface.popover": "--popover",
  "colors.primary": "--primary",
  "colors.text.on-primary": "--primary-foreground",
  "colors.surface.secondary": "--secondary",
  "colors.text.muted": "--muted-foreground",
  "colors.border.default": "--border",
  "colors.border.focus": "--ring",
  "colors.danger": "--destructive",
};

const TYPE_PROPS: Record<string, string> = {
  fontFamily: "family",
  fontSize: "size",
  fontWeight: "weight",
  lineHeight: "line-height",
  letterSpacing: "letter-spacing",
};
const MOTION_PROPS: Record<string, string> = {
  duration: "duration",
  timingFunction: "easing",
  delay: "delay",
};

/** The CSS variables a token path generates (empty for components and metadata). */
export function variableNames(path: string): string[] {
  const parts = path.split(".");
  const [group, ...rest] = parts;
  switch (group) {
    case "colors": {
      if (COLOR_NAMES[path]) return [COLOR_NAMES[path]];
      // The old --sage, --blue, --rose and --amber aliases were retired in 015 PR3.
      if (rest[0] === "identity" && rest.length === 2)
        return [`--identity-${rest[1]}`];
      return [`--${rest.join("-")}`];
    }
    // `--radius-*` is Tailwind's theme name; @theme inline maps it to these.
    case "rounded":
      return [`--rounded-${rest.join("-")}`];
    case "spacing":
      return [`--space-${rest.join("-")}`];
    case "motion": {
      const prop = MOTION_PROPS[rest[rest.length - 1]];
      return prop ? [`--motion-${rest.slice(0, -1).join("-")}-${prop}`] : [];
    }
    case "typography": {
      const prop = TYPE_PROPS[rest[rest.length - 1]];
      return prop ? [`--font-${rest.slice(0, -1).join("-")}-${prop}`] : [];
    }
    case "layout":
      return [`--layout-${rest.join("-")}`];
    default:
      return [];
  }
}

/** The generated CSS variables, in token order. */
export function toCssVariables(design: Design): [string, string][] {
  const { values } = resolveTokens(design);
  const out: [string, string][] = [];
  for (const [path, value] of values)
    for (const name of variableNames(path)) out.push([name, String(value)]);
  return out;
}

export const GENERATED_HEADER =
  "/* GENERATED from DESIGN.md — do not edit. Change the tokens in DESIGN.md and run pnpm design:tokens. (015) */";

export function renderTokensCss(design: Design): string {
  const body = toCssVariables(design)
    .map(([name, value]) => `  ${name}: ${value};`)
    .join("\n");
  return `${GENERATED_HEADER}\n:root {\n${body}\n}\n`;
}

/**
 * The same values as a typed module, for code that needs a token's value (015 PR3: the
 * readable text colour on a persona colour). Generated with the CSS and checked with it.
 */
export function renderTokenValuesTs(design: Design): string {
  const quote = (v: string) =>
    v.includes('"') && !v.includes("'") ? `'${v}'` : JSON.stringify(v);
  const body = toCssVariables(design)
    .map(([name, value]) => `  ${JSON.stringify(name)}: ${quote(value)},`)
    .join("\n");
  return `${GENERATED_HEADER.replace("/*", "//").replace(/ \*\/$/, "")}\nexport const TOKEN_VALUES = {\n${body}\n} as const;\n`;
}
