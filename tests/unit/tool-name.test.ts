import { describe, expect, it } from "vitest";
import { toolDisplayName } from "@/lib/tool-name";

/** 015 US4 (#193): readable tool names in the research form. */
describe("toolDisplayName", () => {
  it.each([
    ["web_search", "Web search"],
    ["deep_research", "Deep research"],
    ["fetchPage", "Fetch page"],
    ["lookup-note", "Lookup note"],
    ["search", "Search"],
  ])("%s → %s", (name, display) => {
    expect(toolDisplayName(name)).toBe(display);
  });

  it("never returns an empty name", () => {
    expect(toolDisplayName("")).toBe("Tool");
    expect(toolDisplayName("__")).toBe("__");
  });
});
