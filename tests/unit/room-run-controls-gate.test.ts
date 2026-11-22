import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ROOM_RUN_CONTROLS_REVIEWED } from "@/lib/server/mcp/policy";

/** 003 US2 (Q14): the typing pause and goal-met signal are on only while its review record says passed. */
describe("room run controls gate", () => {
  it("is a literal, on only while the review record says passed", () => {
    const src = readFileSync("lib/server/mcp/policy.ts", "utf8");
    expect(src).toMatch(
      /^export const ROOM_RUN_CONTROLS_REVIEWED = (true|false);$/m,
    );
    const record = readFileSync(
      "specs/003-persona-runs/reviews/run-controls.md",
      "utf8",
    );
    const passed = /^\| Outcome\s*\|\s*\*\*passed\*\*\s*\|/m.test(record);
    expect(ROOM_RUN_CONTROLS_REVIEWED).toBe(passed);
  });
});
