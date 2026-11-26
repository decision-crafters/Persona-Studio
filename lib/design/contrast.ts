/**
 * WCAG 2.x contrast for the design check (015 research R4). Translucent colours are
 * composited on their surface before measuring.
 */
export type Rgba = { r: number; g: number; b: number; a: number };

export function parseColor(value: string): Rgba | null {
  const m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value.trim());
  if (!m) return null;
  let hex = m[1];
  if (hex.length <= 4) hex = [...hex].map((c) => c + c).join("");
  const n = (i: number) => parseInt(hex.slice(i, i + 2), 16);
  return {
    r: n(0),
    g: n(2),
    b: n(4),
    a: hex.length === 8 ? n(6) / 255 : 1,
  };
}

const toHex = (n: number) => Math.round(n).toString(16).padStart(2, "0");

/** A colour over an opaque surface, as an opaque #rrggbb. */
export function composite(color: string, surface: string): string {
  const c = parseColor(color);
  const s = parseColor(surface);
  if (!c || !s) throw new Error(`not a hex colour: ${!c ? color : surface}`);
  const mix = (x: number, y: number) => x * c.a + y * (1 - c.a);
  return `#${toHex(mix(c.r, s.r))}${toHex(mix(c.g, s.g))}${toHex(mix(c.b, s.b))}`;
}

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(color: string): number {
  const c = parseColor(color);
  if (!c) throw new Error(`not a hex colour: ${color}`);
  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

/** The contrast ratio of a foreground (composited on the background) and a background. */
export function contrastRatio(foreground: string, background: string): number {
  const fg = composite(foreground, background);
  const [hi, lo] = [relativeLuminance(fg), relativeLuminance(background)].sort(
    (a, b) => b - a,
  );
  return (hi + 0.05) / (lo + 0.05);
}

/** WCAG large text: at least 24px, or at least 18.66px (14pt) bold. */
export function isLargeText(sizePx: number, weight: number): boolean {
  return sizePx >= 24 || (sizePx >= 18.66 && weight >= 700);
}
