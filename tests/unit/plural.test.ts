import { describe, expect, it } from "vitest";
import { plural } from "@/lib/plural";

/** #191: "1 source", never "1 sources". */
describe("plural", () => {
  it("uses the singular for exactly one", () => {
    expect(plural(1, "source")).toBe("1 source");
  });
  it("uses the plural for zero and many", () => {
    expect(plural(0, "source")).toBe("0 sources");
    expect(plural(3, "source")).toBe("3 sources");
  });
  it("takes an irregular plural", () => {
    expect(plural(1, "reply", "replies")).toBe("1 reply");
    expect(plural(2, "reply", "replies")).toBe("2 replies");
  });
});
