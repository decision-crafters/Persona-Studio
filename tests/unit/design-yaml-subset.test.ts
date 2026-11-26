import { describe, expect, it } from "vitest";
import { parseYamlSubset, YamlSubsetError } from "@/lib/design/yaml-subset";

/** 015 T003 (research R3): the restricted YAML that DESIGN.md's front matter uses. */
describe("parseYamlSubset", () => {
  it("parses nested maps, quoted and bare scalars, numbers and comments", () => {
    const doc = [
      "# tokens",
      "version: alpha",
      "colors:",
      '  primary: "#c6db9d" # the accent',
      "  surface:",
      "    card: '#1b1d1c'",
      "rounded:",
      "  sm: 5px",
      "typography:",
      "  body:",
      "    fontWeight: 400",
      "    fontFamily: Arial, Helvetica, sans-serif",
      "",
    ].join("\n");
    expect(parseYamlSubset(doc)).toEqual({
      version: "alpha",
      colors: { primary: "#c6db9d", surface: { card: "#1b1d1c" } },
      rounded: { sm: "5px" },
      typography: {
        body: { fontWeight: 400, fontFamily: "Arial, Helvetica, sans-serif" },
      },
    });
  });

  it("keeps a # inside quotes and a reference in braces", () => {
    expect(
      parseYamlSubset('a: "#123 # not a comment"\nb: "{colors.primary}"'),
    ).toEqual({ a: "#123 # not a comment", b: "{colors.primary}" });
  });

  it.each([
    ["a list", "colors:\n  - red", 2],
    ["an anchor", "a: &x 1", 1],
    ["an alias", "a: *x", 1],
    ["a flow map", "a: { b: 1 }", 1],
    ["a flow list", "a: [1, 2]", 1],
    ["a block string", "a: |\n  text", 1],
    ["a folded string", "a: >\n  text", 1],
    ["odd indentation", "a:\n   b: 1", 2],
    ["a tab", "a:\n\tb: 1", 2],
    ["a line without a key", "a: 1\njust text", 2],
  ])("refuses %s with its line number", (_name, doc, line) => {
    try {
      parseYamlSubset(doc);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(YamlSubsetError);
      expect((e as YamlSubsetError).line).toBe(line);
    }
  });

  it("refuses a duplicate key in one map", () => {
    expect(() => parseYamlSubset("a: 1\nb: 2\na: 3")).toThrow(
      /duplicate key "a"/,
    );
    expect(() => parseYamlSubset("c:\n  x: 1\nd:\n  x: 2")).not.toThrow();
  });

  it("refuses a nested block under a key that already has a value", () => {
    expect(() => parseYamlSubset("a: 1\n  b: 2")).toThrow(YamlSubsetError);
  });
});
