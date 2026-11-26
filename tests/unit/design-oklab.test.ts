import { describe, expect, it } from "vitest";
import { chromaDelta, classifyDistance, deltaE } from "@/lib/design/oklab";

/** 015 T005 (research R6): perceptual distance for the audit. */
describe("oklab", () => {
  it("gives 0 for identical colours and is symmetric", () => {
    expect(deltaE("#c6db9d", "#c6db9d")).toBe(0);
    expect(deltaE("#131515", "#c6db9d")).toBeCloseTo(
      deltaE("#c6db9d", "#131515"),
      10,
    );
  });

  it("measures the difference in tint (chroma)", () => {
    expect(chromaDelta("#30332e", "#30332e")).toBe(0);
    // An olive-tinted dark fill against a neutral grey surface.
    expect(chromaDelta("#242c1d", "#282b27")).toBeGreaterThan(0.015);
  });

  it("sorts distances into equal, close and far", () => {
    expect(classifyDistance(deltaE("#30332e", "#30332e"))).toBe("equal");
    expect(classifyDistance(deltaE("#30332e", "#30342e"))).toBe("equal");
    expect(classifyDistance(deltaE("#30332e", "#30352c"))).toBe("close");
    expect(classifyDistance(deltaE("#131515", "#c6db9d"))).toBe("far");
  });
});
