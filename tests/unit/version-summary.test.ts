import { describe, expect, it } from "vitest";
import { versionSummary } from "@/lib/persona-format";

/** 001 T120 (FR-005): what changed between a version and its parent, computed when read. */
const base = {
  name: "Wren",
  identity: "Archivist",
  backstory: "",
  values: ["Care"],
  voiceGuide: "",
  warmth: 75,
  directness: 60,
  boundaries: ["Never fabricate sources or citations."],
};

describe("version change summary (T120)", () => {
  it("says how the persona began", () => {
    expect(versionSummary(base, null, "create")).toEqual(["Created"]);
    expect(versionSummary(base, null, "import")).toEqual([
      "Imported from a file",
    ]);
  });

  it("lists the changed fields in a fixed order", () => {
    expect(
      versionSummary(
        { ...base, values: ["Care", "Accuracy"], name: "Wren II", warmth: 80 },
        base,
        "user_edit",
      ),
    ).toEqual(["Name", "Values", "Warmth"]);
  });

  it("says when nothing in the identity changed", () => {
    expect(versionSummary(base, { ...base }, "user_edit")).toEqual([
      "No identity changes",
    ]);
  });
});
