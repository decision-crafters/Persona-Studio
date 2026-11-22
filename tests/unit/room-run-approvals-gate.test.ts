import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ROOM_RUN_APPROVALS_REVIEWED } from "@/lib/server/mcp/policy";

/** 003 US2 (Q14): the approval pause is on only while its review record says passed. */
describe("room run approval gate", () => {
  it("is a literal, on only while the review record says passed", () => {
    const src = readFileSync("lib/server/mcp/policy.ts", "utf8");
    expect(src).toMatch(
      /^export const ROOM_RUN_APPROVALS_REVIEWED = (true|false);$/m,
    );
    const record = readFileSync(
      "specs/003-persona-runs/reviews/run-approvals.md",
      "utf8",
    );
    const passed = /^\| Outcome\s*\|\s*\*\*passed\*\*\s*\|/m.test(record);
    expect(ROOM_RUN_APPROVALS_REVIEWED).toBe(passed);
  });
});
