import { describe, expect, it } from "vitest";
import { shortToolDescription } from "@/lib/tool-short-description";

describe("shortToolDescription", () => {
  it("returns a placeholder when the server sent no description", () => {
    expect(shortToolDescription("  ")).toEqual({
      short: "No description from this server.",
      more: false,
    });
  });
});
