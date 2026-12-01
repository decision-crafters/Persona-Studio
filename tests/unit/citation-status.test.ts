import { describe, expect, it } from "vitest";
import { citationStatus } from "@/lib/server/citation-status";

/**
 * 001 FR-013: what a citation says about its source now. A tool result has no knowledge
 * source to lose: its stored text is the result.
 */
const ready = { status: "ready", version: 1 };
describe("citationStatus", () => {
  it.each<[string, Parameters<typeof citationStatus>[0], string]>([
    [
      "a passage as it was",
      { kind: "passage", sourceVersion: 1, source: ready },
      "current",
    ],
    [
      "a passage of unknown version",
      { kind: "passage", sourceVersion: null, source: ready },
      "current",
    ],
    [
      "a passage since edited",
      {
        kind: "passage",
        sourceVersion: 1,
        source: { status: "ready", version: 2 },
      },
      "changed",
    ],
    [
      "a passage whose source was deleted",
      {
        kind: "passage",
        sourceVersion: 1,
        source: { status: "deleted", version: 1 },
      },
      "removed",
    ],
    [
      "deleted and edited",
      {
        kind: "passage",
        sourceVersion: 1,
        source: { status: "deleted", version: 2 },
      },
      "removed",
    ],
    [
      "a passage whose source is gone",
      { kind: "passage", sourceVersion: 1, source: null },
      "removed",
    ],
    [
      "a tool result",
      { kind: "tool_result", sourceVersion: null, source: null },
      "current",
    ],
    [
      "a tool result, whatever source it is given",
      {
        kind: "tool_result",
        sourceVersion: 1,
        source: { status: "deleted", version: 2 },
      },
      "current",
    ],
  ])("%s", (_n, input, want) => {
    expect(citationStatus(input)).toBe(want);
  });
});
