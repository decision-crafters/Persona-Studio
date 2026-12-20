import { describe, expect, it } from "vitest";
import {
  personaPermissionWord,
  roomSwitchWord,
  roomToolStateWord,
  toolKindWord,
} from "@/lib/tool-permission-words";
import { shortToolDescription } from "@/lib/tool-short-description";
import { toolDisplayName } from "@/lib/tool-name";

describe("tool permission words", () => {
  it("uses the same labels on the persona page, in rooms, and in Settings", () => {
    expect(personaPermissionWord("approval")).toBe("Asks first");
    expect(personaPermissionWord("auto")).toBe("Runs without a card");
    expect(personaPermissionWord("off")).toBe("Off");
    expect(roomToolStateWord("card")).toBe("Asks first");
    expect(roomToolStateWord("no-card")).toBe("Runs without a card");
    expect(roomToolStateWord("off")).toBe("Off");
    expect(roomSwitchWord({ on: false, needsReview: false })).toBe("Off");
    expect(roomSwitchWord({ on: true, needsReview: false })).toBe(
      "Runs without a card",
    );
    expect(
      roomSwitchWord({
        on: true,
        needsReview: false,
        permissions: [{ inThisRoom: "off" }],
      }),
    ).toBe("Needs review");
    expect(toolKindWord("read")).toBe("Read");
    expect(toolKindWord("write")).toBe("Can change data");
  });
});

describe("shortToolDescription", () => {
  it("keeps a short line and flags a long server description", () => {
    expect(shortToolDescription("Find a note by its title.")).toEqual({
      short: "Find a note by its title.",
      more: false,
    });
    const long = `${"Look up a note. ".repeat(20)}Done.`;
    const cut = shortToolDescription(long);
    expect(cut.more).toBe(true);
    expect(cut.short.endsWith("…")).toBe(true);
    expect(cut.short.length).toBeLessThan(long.length);
  });
});

describe("toolDisplayName", () => {
  it("turns a raw id into a readable name", () => {
    expect(toolDisplayName("lookup_note")).toBe("Lookup note");
  });
});
