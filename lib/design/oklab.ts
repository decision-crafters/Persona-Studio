import { composite, parseColor } from "./contrast";

/**
 * Perceptual colour distance for the design audit (015 research R6): Euclidean distance
 * in OKLab (Björn Ottosson's transform). Translucent colours are compared after
 * compositing on the background.
 */
const lin = (v: number) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

export function toOklab(color: string, background = "#131515") {
  const c = parseColor(color);
  if (!c) throw new Error(`not a hex colour: ${color}`);
  const opaque = c.a < 1 ? parseColor(composite(color, background))! : c;
  const r = lin(opaque.r);
  const g = lin(opaque.g);
  const b = lin(opaque.b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

export function deltaE(x: string, y: string, background?: string): number {
  if (x.toLowerCase() === y.toLowerCase()) return 0;
  const p = toOklab(x, background);
  const q = toOklab(y, background);
  return Math.hypot(p.L - q.L, p.a - q.a, p.b - q.b);
}

/**
 * The difference in chroma (how tinted a colour is). OKLab distance alone lets a
 * slightly olive dark fill merge into a neutral grey; on a large area that loss of
 * tint is visible, so a "close" merge must also keep the chroma (015 PR2).
 */
export function chromaDelta(x: string, y: string, background?: string): number {
  if (x.toLowerCase() === y.toLowerCase()) return 0;
  const p = toOklab(x, background);
  const q = toOklab(y, background);
  return Math.abs(Math.hypot(p.a, p.b) - Math.hypot(q.a, q.b));
}

/** The most chroma a "close" merge may change. */
export const CHROMA_TOLERANCE = 0.006;

export const EQUAL_BELOW = 0.005;
export const CLOSE_BELOW = 0.03;

export function classifyDistance(d: number): "equal" | "close" | "far" {
  if (d < EQUAL_BELOW) return "equal";
  if (d < CLOSE_BELOW) return "close";
  return "far";
}
