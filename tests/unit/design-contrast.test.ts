import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  isLargeText,
  parseColor,
  composite,
} from "@/lib/design/contrast";

/** 015 T004 (research R4): WCAG 2.x contrast for the design check. */
describe("contrast", () => {
  it.each([
    ["#92958e", "#131515", 6.03],
    ["#222b18", "#c6db9d", 9.83],
    ["#92958e", "#282b27", 4.72],
    ["#ffffff", "#000000", 21],
    ["#777777", "#777777", 1],
  ])("%s on %s is %s:1", (fg, bg, ratio) => {
    expect(contrastRatio(fg, bg)).toBeCloseTo(ratio, 2);
  });

  it("parses #rgb, #rgba, #rrggbb and #rrggbbaa", () => {
    expect(parseColor("#fff")).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColor("#0008")?.a).toBeCloseTo(0x88 / 255, 5);
    expect(parseColor("#c6db9d44")).toEqual({
      r: 0xc6,
      g: 0xdb,
      b: 0x9d,
      a: 0x44 / 255,
    });
    expect(parseColor("red")).toBeNull();
  });

  it("composites a translucent colour on its surface before measuring", () => {
    expect(composite("#ffffff80", "#000000")).toBe("#808080");
    expect(contrastRatio("#ffffff80", "#000000")).toBeCloseTo(
      contrastRatio("#808080", "#000000"),
      5,
    );
  });

  it("detects large text: 24px, or 18.66px at weight 700", () => {
    expect(isLargeText(24, 400)).toBe(true);
    expect(isLargeText(19, 700)).toBe(true);
    expect(isLargeText(19, 400)).toBe(false);
    expect(isLargeText(14, 700)).toBe(false);
  });
});
