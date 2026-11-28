import { existsSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** 016 T032 (R13, SC-007): the committed demo video and poster, within the size budget. */
describe("demo video assets", () => {
  it("has the video, at most 4 MB, and its poster", () => {
    expect(existsSync("public/demo/demo.webm")).toBe(true);
    expect(statSync("public/demo/demo.webm").size).toBeLessThanOrEqual(
      4 * 1024 * 1024,
    );
    expect(existsSync("public/demo/poster.png")).toBe(true);
  });
});
