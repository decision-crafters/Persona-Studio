import { describe, expect, test } from "vitest";
import {
  allowedPermissions,
  approvalFor,
  classifyTool,
  isExposed,
  namespacedToolName,
  permissionError,
  slugifySource,
  uniqueSlugs,
  WRITE_TOOLS_REVIEWED,
  type PolicyTool,
} from "@/lib/server/mcp/policy";

/** T071: classification and the R3 approval policy (spec clarification 2026-11-03). */
const tool = (over: Partial<PolicyTool> = {}): PolicyTool => ({
  kind: "read",
  permission: "approval",
  drifted: false,
  sourceEnabled: true,
  ...over,
});

describe("classifyTool", () => {
  test("only an explicit readOnlyHint makes a read tool", () => {
    expect(classifyTool({ readOnlyHint: true })).toBe("read");
    expect(classifyTool({})).toBe("unknown");
    expect(classifyTool(undefined)).toBe("unknown");
    expect(classifyTool({ readOnlyHint: false })).toBe("write");
    expect(classifyTool({ destructiveHint: true })).toBe("write");
  });

  test("contradictory hints are treated as write", () => {
    expect(classifyTool({ readOnlyHint: true, destructiveHint: true })).toBe(
      "write",
    );
  });
});

describe("permissions (R3, extended in R11 after the 009 review passed)", () => {
  test("every tool kind can be needs-approval or off once the review has passed", () => {
    expect(WRITE_TOOLS_REVIEWED).toBe(true);
    expect(allowedPermissions("read")).toEqual(["approval", "off"]);
    expect(allowedPermissions("write")).toEqual(["approval", "off"]);
    expect(allowedPermissions("unknown")).toEqual(["approval", "off"]);
  });

  test("automatic is refused for every tool", () => {
    for (const kind of ["read", "write", "unknown"] as const)
      expect(permissionError(kind, "auto")).toMatch(/approval/);
  });

  test("write and unknown tools can be enabled at needs-approval, never automatic (R11)", () => {
    expect(permissionError("write", "approval")).toBeNull();
    expect(permissionError("unknown", "approval")).toBeNull();
    expect(permissionError("write", "auto")).toMatch(/approval/);
    expect(permissionError("write", "off")).toBeNull();
    expect(permissionError("read", "approval")).toBeNull();
  });
});

describe("exposure and approval", () => {
  test("an enabled read tool is exposed and always needs the user's approval", () => {
    expect(isExposed(tool())).toBe(true);
    expect(approvalFor(tool())).toEqual({ type: "user-approval" });
  });

  test("a stored auto permission still waits for approval", () => {
    const t = tool({ permission: "auto" });
    expect(isExposed(t)).toBe(true);
    expect(approvalFor(t)).toEqual({ type: "user-approval" });
  });

  test.each([
    ["off", tool({ permission: "off" })],
    ["write and off", tool({ kind: "write", permission: "off" })],
    ["unknown and off", tool({ kind: "unknown", permission: "off" })],
    ["drifted", tool({ drifted: true })],
    ["drifted write", tool({ kind: "write", drifted: true })],
    ["disabled source", tool({ sourceEnabled: false })],
  ])("%s tools are not exposed and are denied if called", (_label, t) => {
    expect(isExposed(t)).toBe(false);
    expect(approvalFor(t)).toMatchObject({ type: "denied" });
  });

  test.each([
    ["write", tool({ kind: "write" })],
    ["unknown", tool({ kind: "unknown" })],
  ])(
    "an enabled %s tool is exposed and always needs the user's approval (R11)",
    (_label, t) => {
      expect(isExposed(t)).toBe(true);
      expect(approvalFor(t)).toEqual({ type: "user-approval" });
    },
  );

  test("an unknown tool name is denied", () => {
    expect(approvalFor(undefined)).toMatchObject({ type: "denied" });
  });
});

describe("tool names", () => {
  test("namespaces tools by source and keeps provider-safe names", () => {
    expect(slugifySource("Fake Notes!")).toBe("fake_notes");
    expect(slugifySource("***")).toBe("source");
    expect(namespacedToolName("fake_notes", "lookup_note")).toBe(
      "fake_notes__lookup_note",
    );
    expect(namespacedToolName("a", "x.y z")).toBe("a__x_y_z");
    expect(namespacedToolName("s", "t".repeat(100))).toHaveLength(64);
  });

  test("gives sources with the same name distinct slugs", () => {
    const slugs = uniqueSlugs([
      { id: "1", name: "Notes" },
      { id: "2", name: "notes" },
    ]);
    expect([...slugs.values()]).toEqual(["notes", "notes_2"]);
  });
});
