import { describe, expect, it } from "vitest";
import { CITATION_STATUS_LABEL } from "@/lib/artifacts/types";

/** What each citation of an artifact says about its source. */
describe("CITATION_STATUS_LABEL", () => {
  it("has different words for every status, and none says removed but removed", () => {
    expect(CITATION_STATUS_LABEL).toEqual({
      current: "Active",
      changed: "Changed",
      removed: "Removed",
      captured: "Captured from the web",
    });
  });
});
