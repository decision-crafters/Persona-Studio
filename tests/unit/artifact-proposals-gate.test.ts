import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ARTIFACT_PROPOSALS_REVIEWED,
  PROPOSE_ARTIFACT_REVISION_TOOL,
  PROPOSE_ARTIFACT_TOOL,
  artifactProposalToolNames,
  chatApprovalFor,
} from "@/lib/server/mcp/policy";

/** 011 US2 (Q14): proposal tools are on only while the review record says passed. */
describe("artifact proposal gate", () => {
  it("is a literal, on only while the review record says passed", () => {
    const src = readFileSync("lib/server/mcp/policy.ts", "utf8");
    expect(src).toMatch(
      /^export const ARTIFACT_PROPOSALS_REVIEWED = (true|false);$/m,
    );
    const record = readFileSync(
      "specs/011-artifacts/reviews/artifact-proposals.md",
      "utf8",
    );
    const passed = /^\| Outcome\s*\|\s*\*\*passed\*\*\s*\|/m.test(record);
    expect(ARTIFACT_PROPOSALS_REVIEWED).toBe(passed);
    expect(artifactProposalToolNames()).toEqual(
      passed ? [PROPOSE_ARTIFACT_TOOL, PROPOSE_ARTIFACT_REVISION_TOOL] : [],
    );
  });

  it("treats the proposal tools as cardless: the proposal card is the approval", () => {
    expect(chatApprovalFor(PROPOSE_ARTIFACT_TOOL, undefined)).toBe(
      "not-applicable",
    );
    expect(chatApprovalFor(PROPOSE_ARTIFACT_REVISION_TOOL, undefined)).toBe(
      "not-applicable",
    );
  });
});
