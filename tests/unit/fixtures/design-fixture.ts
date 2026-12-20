/** A small valid DESIGN.md for the 015 design tests (synthetic values). */
export const SECTIONS = [
  "Overview",
  "Colors",
  "Typography",
  "Layout",
  "Elevation & Depth",
  "Shapes",
  "Motion",
  "Voice & Content Strategy",
  "Components",
  "Do's and Don'ts",
];

export function designMd(
  opts: {
    yaml?: string;
    sections?: string[];
    colorsBody?: string;
  } = {},
): string {
  const yaml =
    opts.yaml ??
    [
      "version: alpha",
      "name: Fixture",
      "colors:",
      "  surface:",
      '    background: "#131515"',
      '    card: "#1b1d1c"',
      "  text:",
      '    default: "#e9e9e4"',
      '    muted: "#92958e"',
      '    on-primary: "#222b18"',
      '  primary: "#c6db9d"',
      "  border:",
      '    default: "#30332e"',
      '    focus: "{colors.primary}"',
      '  danger: "#d78d87"',
      "  identity:",
      '    rose: "#c0a3b0"',
      "typography:",
      "  body:",
      "    fontFamily: Arial, Helvetica, sans-serif",
      "    fontSize: 14px",
      "    fontWeight: 400",
      "rounded:",
      "  md: 7px",
      "spacing:",
      "  sm: 8px",
      "motion:",
      "  fast:",
      "    duration: 180ms",
      "    timingFunction: ease",
      "layout:",
      "  content: 1000px",
      "components:",
      "  button-primary:",
      '    backgroundColor: "{colors.primary}"',
      '    textColor: "{colors.text.on-primary}"',
      '    rounded: "{rounded.md}"',
      '    typography: "{typography.body}"',
    ].join("\n");
  const body = (opts.sections ?? SECTIONS)
    .map((s) =>
      s === "Colors" && opts.colorsBody
        ? `## ${s}\n\n${opts.colorsBody}\n`
        : `## ${s}\n\nText.\n`,
    )
    .join("\n");
  return `---\n${yaml}\n---\n\n# Fixture\n\n${body}`;
}
