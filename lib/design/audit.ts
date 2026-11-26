import { parseColor } from "./contrast";
import {
  CHROMA_TOLERANCE,
  chromaDelta,
  classifyDistance,
  deltaE,
} from "./oklab";
import { resolveTokens, type Design } from "./tokens";

/**
 * The design audit (015 US2, research R6; data-model.md "Audit finding"). It scans the
 * styles for hardcoded colours, radii and durations and matches each to the nearest
 * token of the same role, so a text colour is never matched to a surface or a persona
 * identity colour.
 */
export type Kind =
  "text" | "bg" | "border" | "shadow" | "other" | "radius" | "duration";

export type Occurrence = {
  file: string;
  line: number;
  value: string;
  kind: Kind;
  selector: string;
};

export type Finding = Occurrence & {
  id: string;
  nearest: string | null;
  distance: number | null;
  class: "equal" | "close" | "far" | "exception";
  fix: "tokenise" | "exception" | "token or exception";
  status: string;
};

const COLOR = /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b/g;

function blankComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
}

function kindOf(prop: string): Kind {
  if (/^(color|fill|stroke|caret-color|-webkit-text-fill-color)$/.test(prop))
    return "text";
  if (/background/.test(prop)) return "bg";
  if (/^(border|outline)/.test(prop) && !/radius/.test(prop)) return "border";
  if (/shadow/.test(prop)) return "shadow";
  return "other";
}

const toMs = (n: string, unit: string) =>
  `${Math.round(Number(n) * (unit === "s" ? 1000 : 1))}ms`;

/** Colours by role, plus `border-radius` and `transition` values, in file order. */
export function scanCss(css: string, file: string): Occurrence[] {
  const text = blankComments(css);
  // Line starts, so any absolute index maps to its 1-based line.
  const starts = [0];
  for (let i = 0; i < text.length; i++)
    if (text[i] === "\n") starts.push(i + 1);
  const lineOf = (index: number) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= index) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
  const out: Occurrence[] = [];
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
        const valueAt = from + m[0].length;
        const value = chunk.slice(m[0].length);
        const selector = selectors[selectors.length - 1] ?? "";
        const add = (value: string, kind: Kind, index: number) =>
          out.push({
            file,
            line: lineOf(valueAt + index),
            value,
            kind,
            selector,
          });
        for (const c of value.matchAll(COLOR))
          add(c[0].toLowerCase(), kindOf(prop), c.index ?? 0);
        if (prop === "border-radius")
          for (const r of value.matchAll(/(\d+(?:\.\d+)?)px/g))
            add(`${r[1]}px`, "radius", r.index ?? 0);
        if (/^transition/.test(prop))
          for (const d of value.matchAll(/(\d*\.?\d+)(ms|s)\b/g))
            add(toMs(d[1], d[2]), "duration", d.index ?? 0);
      }
      if (ch === "}") selectors.pop();
    }
    from = i + 1;
  }
  return out;
}

/**
 * Hex colours in component source. Only string literals count (class names, inline
 * styles), so issue references in comments (`#191`) are skipped.
 */
export function scanTsx(src: string, file: string): Occurrence[] {
  const out: Occurrence[] = [];
  src.split("\n").forEach((text, i) => {
    for (const lit of text.matchAll(/(["'`])((?:\\.|(?!\1).)*)\1/g))
      for (const c of lit[2].matchAll(COLOR))
        out.push({
          file,
          line: i + 1,
          value: c[0].toLowerCase(),
          kind: "other",
          selector: "",
        });
  });
  return out;
}

/** The token groups a value of each role may be matched to. */
const ROLE_GROUPS: Record<Kind, string[]> = {
  text: ["colors.text.", "colors.primary", "colors.danger"],
  bg: [
    "colors.surface.",
    "colors.fill.",
    "colors.primary",
    "colors.danger",
    "colors.overlay.",
    "colors.identity-tint.",
  ],
  border: [
    "colors.border.",
    "colors.primary",
    "colors.danger",
    "colors.overlay.",
  ],
  shadow: ["colors.overlay."],
  other: [
    "colors.text.",
    "colors.surface.",
    "colors.fill.",
    "colors.border.",
    "colors.primary",
    "colors.danger",
    "colors.overlay.",
  ],
  radius: ["rounded."],
  duration: ["motion."],
};

function candidates(
  kind: Kind,
  values: Map<string, string | number>,
): [string, string][] {
  const groups = ROLE_GROUPS[kind];
  const out: [string, string][] = [];
  for (const [path, v] of values) {
    if (typeof v !== "string") continue;
    const inGroup = groups.some((g) =>
      g.endsWith(".") ? path.startsWith(g) : path === g,
    );
    if (!inGroup) continue;
    if (kind === "duration") {
      if (!path.endsWith(".duration")) continue;
      out.push([path.replace(/\.duration$/, ""), v]);
    } else if (kind === "radius") out.push([path, v]);
    else if (parseColor(v)) out.push([path, v]);
  }
  return out;
}

export function auditDesign(occ: Occurrence[], design: Design): Finding[] {
  const { values } = resolveTokens(design);
  const exceptions = new Set(design.exceptions.map((e) => e.value));
  return occ.map((o, i) => {
    const id = `A${String(i + 1).padStart(3, "0")}`;
    const base = { ...o, id, status: "open" };
    if (exceptions.has(o.value))
      return {
        ...base,
        status: "documented in DESIGN.md",
        nearest: null,
        distance: null,
        class: "exception" as const,
        fix: "exception" as const,
      };
    let best: [string | null, number] = [null, Infinity];
    for (const [path, v] of candidates(o.kind, values)) {
      let d: number;
      if (o.kind === "radius" || o.kind === "duration")
        d = Math.abs(parseFloat(o.value) - parseFloat(v));
      else {
        const a = parseColor(o.value)!.a;
        const b = parseColor(v)!.a;
        // Translucent values only match a token with the same opacity.
        if (Math.abs(a - b) > 0.01) continue;
        // A background merge must keep its tint: on a large area, an olive fill turned
        // grey is visible even when the distance is small. Text and borders are thin.
        if (o.kind === "bg" && chromaDelta(o.value, v) >= CHROMA_TOLERANCE)
          continue;
        d = deltaE(o.value, v);
      }
      if (d < best[1]) best = [path, d];
    }
    const [nearest, distance] = best;
    let cls: Finding["class"];
    if (nearest === null) cls = "far";
    else if (o.kind === "radius")
      cls = distance === 0 ? "equal" : distance <= 1 ? "close" : "far";
    else if (o.kind === "duration")
      cls = distance === 0 ? "equal" : distance <= 20 ? "close" : "far";
    else cls = classifyDistance(distance);
    return {
      ...base,
      nearest,
      distance: nearest === null ? null : distance,
      class: cls,
      fix:
        cls === "far" ? ("token or exception" as const) : ("tokenise" as const),
    };
  });
}

export const START = "<!-- design:audit start -->";
export const END = "<!-- design:audit end -->";

const HEADER = [
  "| id | file:line | value | role | selector | nearest token | distance | class | fix | status |",
  "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
];

function row(f: Finding): string {
  const dist =
    f.distance === null
      ? "—"
      : f.kind === "radius"
        ? `${f.distance}px`
        : f.kind === "duration"
          ? `${f.distance}ms`
          : f.distance.toFixed(3);
  const sel = f.selector ? `\`${f.selector.replace(/\|/g, "\\|")}\`` : "—";
  return `| ${f.id} | ${f.file}:${f.line} | \`${f.value}\` | ${f.kind} | ${sel} | ${f.nearest ?? "—"} | ${dist} | ${f.class} | ${f.fix} | ${f.status} |`;
}

/**
 * Writes the findings table between the markers and keeps everything else in the file
 * (the hand-added review items). Rows marked `fixed` that are no longer found are kept.
 */
export function renderAudit(findings: Finding[], previous = ""): string {
  const s = previous.indexOf(START);
  const e = previous.indexOf(END);
  const inside = s >= 0 && e > s ? previous.slice(s, e) : "";
  const keyOf = (line: string) => {
    const cells = line.split(" | ");
    const value = cells[2]?.replace(/`/g, "");
    const selector = cells[4]?.replace(/`/g, "").replace(/\\\|/g, "|");
    return `${value}|${selector === "—" ? "" : selector}`;
  };
  const rows = inside.split("\n").filter((l) => /^\| A\d+ \|/.test(l));
  // Ids stay stable: a finding seen before keeps its id; new ones follow the highest.
  const known = new Map(
    rows.map((l) => [keyOf(l), /^\| (A\d+) \|/.exec(l)![1]]),
  );
  let next = Math.max(0, ...rows.map((l) => Number(/^\| A(\d+)/.exec(l)![1])));
  const numbered = findings.map((f) => {
    const id =
      known.get(`${f.value}|${f.selector}`) ??
      (rows.length ? `A${String(++next).padStart(3, "0")}` : f.id);
    return { ...f, id };
  });
  const found = new Set(numbered.map((f) => `${f.value}|${f.selector}`));
  const kept = rows
    .filter((l) => /\| fixed[^|]*\|\s*$/.test(l))
    .filter((l) => !found.has(keyOf(l)));
  const table = [START, ...HEADER, ...numbered.map(row), ...kept, END].join(
    "\n",
  );
  if (s >= 0 && e > s)
    return previous.slice(0, s) + table + previous.slice(e + END.length);
  return `${previous}${previous && !previous.endsWith("\n") ? "\n" : ""}${table}\n`;
}
