import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  RESEARCH_RUN_GRANT_REVIEWED,
  researchSearchTool,
  runGrantApplies,
  type PolicyTool,
} from "@/lib/server/mcp/policy";
import { grantConsentText } from "@/lib/server/runs/research/grant";

/**
 * 007 T031 (research R4; amends C-11; Q14): a research run may use one search tool. A read
 * or unknown tool needs the owner's run grant (up to N calls, this run only); a write tool
 * is never offered. The grant holds only while the tool's definition is unchanged and the
 * review literal is on.
 */
const tool = (over: Partial<PolicyTool> = {}): PolicyTool => ({
  kind: "read",
  permission: "approval",
  drifted: false,
  sourceEnabled: true,
  ...over,
});

describe("research run grant", () => {
  it("offers read and unknown tools that are exposed; never write, off or drifted", () => {
    expect(researchSearchTool(tool())).toEqual({
      eligible: true,
      needsGrant: true,
    });
    expect(researchSearchTool(tool({ kind: "unknown" }))).toEqual({
      eligible: true,
      needsGrant: true,
    });
    for (const t of [
      tool({ kind: "write" }),
      tool({ permission: "off" }),
      tool({ drifted: true }),
      tool({ sourceEnabled: false }),
    ])
      expect(researchSearchTool(t).eligible).toBe(false);
  });

  it("only a stored read+auto tool skips the grant (auto is never offered today)", () => {
    expect(researchSearchTool(tool({ permission: "auto" }))).toEqual({
      eligible: true,
      needsGrant: false,
    });
  });

  it("a grant applies only to an unchanged, eligible tool while reviewed", () => {
    expect(runGrantApplies(tool(), "fp1", "fp1", true)).toBe(true);
    expect(runGrantApplies(tool(), "fp1", "fp2", true)).toBe(false);
    expect(runGrantApplies(tool(), "", "", true)).toBe(false);
    expect(runGrantApplies(tool({ kind: "write" }), "fp1", "fp1", true)).toBe(
      false,
    );
    expect(runGrantApplies(tool(), "fp1", "fp1", false)).toBe(false);
  });

  it("asks for consent in plain words, naming the tool and the limit", () => {
    expect(grantConsentText("web_search", 5)).toBe(
      "Allow up to 5 calls to web_search in this run. It doesn't change the tool's saved setting.",
    );
  });

  it("the review switch is a literal, on only while the review record says passed", () => {
    const src = readFileSync("lib/server/mcp/policy.ts", "utf8");
    expect(src).toMatch(
      /^export const RESEARCH_RUN_GRANT_REVIEWED = (true|false);$/m,
    );
    const record = readFileSync(
      "specs/007-research-runs/reviews/run-grant.md",
      "utf8",
    );
    const passed = /^\| Outcome\s*\|\s*\*\*passed\*\*\s*\|/m.test(record);
    expect(RESEARCH_RUN_GRANT_REVIEWED).toBe(passed);
  });
});
