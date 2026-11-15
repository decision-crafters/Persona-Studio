import { describe, expect, it } from "vitest";
import { isDriveToolSource } from "@/lib/server/drive/recognize";

/** 006 T008, Q12: Drive is recognized by its tools, never by its URL. */
describe("Drive tool source recognition", () => {
  it("recognizes a source listing the three read tools", () => {
    expect(
      isDriveToolSource([
        "search_files",
        "get_file_metadata",
        "read_file_content",
        "create_file",
      ]),
    ).toBe(true);
  });

  it("needs all three read tools", () => {
    expect(isDriveToolSource(["search_files", "read_file_content"])).toBe(
      false,
    );
    expect(isDriveToolSource(["lookup_note", "create_note"])).toBe(false);
    expect(isDriveToolSource([])).toBe(false);
  });

  it("takes no URL, so a Drive URL alone proves nothing", () => {
    expect(isDriveToolSource.length).toBe(1);
  });
});
