import { describe, expect, it } from "vitest";
import { classifyDistance, deltaE } from "@/lib/design/oklab";

/** 015 T005 (research R6): perceptual distance for the audit. */
describe("oklab", () => {
  it("gives 0 for identical colours and is symmetric", () => {
    expect(deltaE("#c6db9d", "#c6db9d")).toBe(0);
    expect(deltaE("#131515", "#c6db9d")).toBeCloseTo(
      deltaE("#c6db9d", "#131515"),
      10,
    );
  });

  it("sorts distances into equal, close and far", () => {
    expect(classifyDistance(deltaE("#30332e", "#30332e"))).toBe("equal");
    expect(classifyDistance(deltaE("#30332e", "#30342e"))).toBe("equal");
    expect(classifyDistance(deltaE("#30332e", "#30352c"))).toBe("close");
    expect(classifyDistance(deltaE("#131515", "#c6db9d"))).toBe("far");
  });
});
