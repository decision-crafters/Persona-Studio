import { describe, expect, test } from "vitest";
import {
  roomPreapprovalList,
  type RoomToolRow,
  type StoredEntry,
} from "@/lib/server/rooms/preapproval-rules";

/**
 * 022 T005 (FR-001, FR-002, FR-004, research R4): the list a room's switch offers is each
 * member's read tools that are exposed and set to "Needs approval". Write, unknown, disabled,
 * drifted and Off tools never appear. Against the confirmed list, each is covered, new or
 * changed; anything new or changed after a confirmation makes the room "Needs review".
 */
const row = (over: Partial<RoomToolRow> = {}): RoomToolRow => ({
  personaId: "p1",
  personaName: "Ellis",
  toolId: "t1",
  toolName: "search",
  serverName: "Notion",
  serverUrl: "https://mcp.example/notion",
  kind: "read",
  permission: "approval",
  drifted: false,
  sourceEnabled: true,
  fingerprint: "fp1",
  ...over,
});
const stored = (over: Partial<StoredEntry> = {}): StoredEntry => ({
  personaId: "p1",
  toolId: "t1",
  fingerprint: "fp1",
  serverUrl: "https://mcp.example/notion",
  ...over,
});

describe("roomPreapprovalList", () => {
  test("only exposed read tools set to Needs approval are offered", () => {
    const rows = [
      row(),
      row({ toolId: "w", kind: "write" }),
      row({ toolId: "u", kind: "unknown" }),
      row({ toolId: "off", permission: "off" }),
      row({ toolId: "auto", permission: "auto" }),
      row({ toolId: "d", drifted: true }),
      row({ toolId: "x", sourceEnabled: false }),
      row({ toolId: "nofp", fingerprint: null }),
      row({ toolId: "empty", fingerprint: "" }),
    ];
    const list = roomPreapprovalList(rows, [], null);
    expect(list.entries.map((e) => e.toolId)).toEqual(["t1"]);
  });

  test("never confirmed: everything is new, and nothing needs review", () => {
    const list = roomPreapprovalList([row()], [], null);
    expect(list.entries[0].state).toBe("new");
    expect(list.needsReview).toBe(false);
  });

  test("confirmed and unchanged: covered", () => {
    const list = roomPreapprovalList([row()], [stored()], new Date());
    expect(list.entries[0].state).toBe("covered");
    expect(list.needsReview).toBe(false);
  });

  test("a changed fingerprint or server address is changed, and needs review", () => {
    for (const s of [
      stored({ fingerprint: "old" }),
      stored({ serverUrl: "https://elsewhere.example" }),
    ]) {
      const list = roomPreapprovalList([row()], [s], new Date());
      expect(list.entries[0].state).toBe("changed");
      expect(list.needsReview).toBe(true);
    }
  });

  test("a new member's tool or a new tool is new, and needs review", () => {
    const list = roomPreapprovalList(
      [row(), row({ personaId: "p2", personaName: "Ruth" })],
      [stored()],
      new Date(),
    );
    expect(list.entries.map((e) => e.state)).toEqual(["covered", "new"]);
    expect(list.needsReview).toBe(true);
  });

  test("an entry for another persona's tool doesn't cover this one", () => {
    const list = roomPreapprovalList(
      [row({ personaId: "p2" })],
      [stored({ personaId: "p1" })],
      new Date(),
    );
    expect(list.entries[0].state).toBe("new");
  });

  test("a stored entry whose tool is no longer eligible just drops out", () => {
    const list = roomPreapprovalList(
      [row({ permission: "off" })],
      [stored()],
      new Date(),
    );
    expect(list.entries).toEqual([]);
    expect(list.needsReview).toBe(false);
  });
});
