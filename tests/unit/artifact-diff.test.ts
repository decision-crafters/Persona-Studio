import { describe, expect, it } from "vitest";
import { computeLineDiff } from "@/lib/artifacts/diff";
import type { ArtifactCitationDTO } from "@/lib/artifacts/types";
import type { CitationDTO } from "@/lib/types";

const KB = 1024;

describe("artifact types", () => {
  it("uses the same citation kind as lib/types chat citations", () => {
    const kind: ArtifactCitationDTO["kind"] = "tool_result";
    const shared: CitationDTO["kind"] = kind;
    const back: ArtifactCitationDTO["kind"] = shared;
    expect(back).toBe("tool_result");
  });
});

describe("computeLineDiff", () => {
  it("marks added lines and keeps the unchanged lines as context", () => {
    const diff = computeLineDiff("alpha\nomega", "alpha\nbeta\nomega");
    expect(diff.tooLargeToDiff).toBe(false);
    expect(diff.lines).toEqual([
      { kind: "context", text: "alpha", leftLine: 1, rightLine: 1 },
      { kind: "add", text: "beta", rightLine: 2 },
      { kind: "context", text: "omega", leftLine: 2, rightLine: 3 },
    ]);
  });

  it("marks deleted lines and keeps the unchanged lines as context", () => {
    const diff = computeLineDiff("alpha\nbeta\nomega", "alpha\nomega");
    expect(diff.tooLargeToDiff).toBe(false);
    expect(diff.lines).toEqual([
      { kind: "context", text: "alpha", leftLine: 1, rightLine: 1 },
      { kind: "remove", text: "beta", leftLine: 2 },
      { kind: "context", text: "omega", leftLine: 3, rightLine: 2 },
    ]);
  });

  it("reports an unchanged document as context lines only", () => {
    const diff = computeLineDiff("same\nline", "same\nline");
    expect(diff.lines).toEqual([
      { kind: "context", text: "same", leftLine: 1, rightLine: 1 },
      { kind: "context", text: "line", leftLine: 2, rightLine: 2 },
    ]);
  });

  it("shows a replaced line as a deletion and an addition", () => {
    const diff = computeLineDiff("a\nb\nc", "a\nB\nc");
    expect(diff.lines).toEqual([
      { kind: "context", text: "a", leftLine: 1, rightLine: 1 },
      { kind: "remove", text: "b", leftLine: 2 },
      { kind: "add", text: "B", rightLine: 2 },
      { kind: "context", text: "c", leftLine: 3, rightLine: 3 },
    ]);
  });

  it("treats an empty side as only additions or only deletions", () => {
    expect(computeLineDiff("", "only").lines).toEqual([
      { kind: "add", text: "only", rightLine: 1 },
    ]);
    expect(computeLineDiff("only", "").lines).toEqual([
      { kind: "remove", text: "only", leftLine: 1 },
    ]);
  });

  it("returns tooLargeToDiff for a text over 500 KB and still diffs exactly 500 KB", () => {
    const edge = "x".repeat(500 * KB);
    const over = "x".repeat(500 * KB + 1);
    expect(computeLineDiff(edge, edge).tooLargeToDiff).toBe(false);
    expect(computeLineDiff(edge, edge).lines).toHaveLength(1);
    expect(computeLineDiff(over, "a")).toEqual({
      tooLargeToDiff: true,
      lines: [],
    });
    expect(computeLineDiff("a", over)).toEqual({
      tooLargeToDiff: true,
      lines: [],
    });
  });

  it("returns tooLargeToDiff for more than 10,000 lines and still diffs exactly 10,000", () => {
    const edge = Array.from({ length: 10_000 }, (_, i) => `l${i}`).join("\n");
    const over = Array.from({ length: 10_001 }, () => "a").join("\n");
    const same = computeLineDiff(edge, edge);
    expect(same.tooLargeToDiff).toBe(false);
    expect(same.lines).toHaveLength(10_000);
    expect(same.lines[0]).toMatchObject({
      kind: "context",
      text: "l0",
      leftLine: 1,
      rightLine: 1,
    });
    expect(same.lines[9_999]).toMatchObject({
      kind: "context",
      text: "l9999",
      leftLine: 10_000,
      rightLine: 10_000,
    });
    expect(computeLineDiff(over, "a")).toEqual({
      tooLargeToDiff: true,
      lines: [],
    });
    expect(computeLineDiff("a", over).lines).toEqual([]);
  });
});
