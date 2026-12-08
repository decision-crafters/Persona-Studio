import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  allowedPermissions,
  approvalFor,
  chatApprovalFor,
  scheduleApprovalFor,
  SCHEDULE_PREAPPROVAL_REVIEWED,
  ROOM_READ_PREAPPROVAL_REVIEWED,
  SESSION_READ_GRANT_REVIEWED,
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

describe("schedule pre-approval (012 FR-021, FR-022; SR5)", () => {
  const pre = (over: Partial<{ granted: string; current: string }> = {}) => ({
    scheduleName: "Morning lookups",
    grantedFingerprint: over.granted ?? "fp-1",
    currentFingerprint: over.current ?? "fp-1",
  });

  test("approves only a read, exposed tool with a matching fingerprint, once reviewed", () => {
    expect(scheduleApprovalFor(tool(), pre(), true)).toEqual({
      type: "approved",
      reason: "Pre-approved by schedule Morning lookups",
    });
  });

  test.each([
    ["not reviewed", tool(), pre(), false],
    ["no pre-approval", tool(), undefined, true],
    ["write tool", tool({ kind: "write" }), pre(), true],
    ["unknown tool", tool({ kind: "unknown" }), pre(), true],
    ["changed definition", tool(), pre({ current: "fp-2" }), true],
    ["no fingerprint", tool(), pre({ granted: "", current: "" }), true],
    [
      "stored auto permission",
      tool({ permission: "auto" }),
      pre({ current: "fp-2" }),
      true,
    ],
  ])("%s: falls back to the owner's card", (_label, t, p, reviewed) => {
    expect(scheduleApprovalFor(t, p, reviewed)).toEqual({
      type: "user-approval",
    });
  });

  test.each([
    ["off", tool({ permission: "off" })],
    ["drifted", tool({ drifted: true })],
    ["disabled source", tool({ sourceEnabled: false })],
    ["no policy", undefined],
  ])("%s: denied, pre-approval or not", (_label, t) => {
    expect(scheduleApprovalFor(t, pre(), true)).toMatchObject({
      type: "denied",
    });
  });

  test("approvalFor and chatApprovalFor are unchanged: an exposed tool always waits", () => {
    expect(approvalFor(tool())).toEqual({ type: "user-approval" });
    expect(chatApprovalFor("notes__lookup_note", tool())).toEqual({
      type: "user-approval",
    });
  });

  test("the review switch is a literal, on only while the review record says passed", () => {
    const src = readFileSync("lib/server/mcp/policy.ts", "utf8");
    expect(src).toMatch(
      /^export const SCHEDULE_PREAPPROVAL_REVIEWED = (true|false);$/m,
    );
    const record = readFileSync(
      "specs/012-scheduled-runs/reviews/preapproval.md",
      "utf8",
    );
    const passed = /^\| Outcome\s*\|\s*\*\*passed\*\*\s*\|/m.test(record);
    expect(SCHEDULE_PREAPPROVAL_REVIEWED).toBe(passed);
  });
});

/** 022 T003 (FR-018): the room pre-approval gate, tied to its review record like 012's. */
describe("room read pre-approval gate (022)", () => {
  test("the review switch is a literal, on only while the review record says passed", () => {
    const src = readFileSync("lib/server/mcp/policy.ts", "utf8");
    expect(src).toMatch(
      /^export const ROOM_READ_PREAPPROVAL_REVIEWED = (true|false);$/m,
    );
    const record = readFileSync(
      "specs/022-room-read-preapproval/reviews/preapproval.md",
      "utf8",
    );
    const passed = /^\| Outcome\s*\|\s*\*\*passed\*\*\s*\|/m.test(record);
    expect(ROOM_READ_PREAPPROVAL_REVIEWED).toBe(passed);
  });

  /**
   * 027 T003 (FR-023): the session read grant gate is a literal tied to its review record. It
   * may be true only while specs/027-session-read-grants/reviews/grant.md says passed.
   */
  test("the session read grant gate matches its review record", () => {
    const src = readFileSync("lib/server/mcp/policy.ts", "utf8");
    expect(src).toMatch(
      /^export const SESSION_READ_GRANT_REVIEWED = (true|false);$/m,
    );
    const record = readFileSync(
      "specs/027-session-read-grants/reviews/grant.md",
      "utf8",
    );
    const passed = /^\| Outcome\s*\|\s*\*\*passed\*\*\s*\|/m.test(record);
    expect(SESSION_READ_GRANT_REVIEWED).toBe(passed);
  });

  /**
   * The owner's #105 review (FR-019): the gate may open only once RP-A1, the risk of up to
   * 1,600 characters a round reaching a listed server, is accepted in writing. A signed row
   * ends with the owner and a date, as SR-A2's does ("Owner (…), 2026-11-12, …").
   */
  const riskSigned = (threatModel: string, id: string) => {
    const row = threatModel
      .split("\n")
      .find((l) => new RegExp(`^\\|\\s*${id}\\s*\\|`).test(l));
    if (!row) return false;
    const cells = row.split("|").map((c) => c.trim());
    const signedBy = cells[cells.length - 2] ?? "";
    return /^Owner\b.*\b\d{4}-\d{2}-\d{2}\b/.test(signedBy);
  };
  const rpA1Signed = (threatModel: string) => riskSigned(threatModel, "RP-A1");

  test("reads RP-A1's signature only from a signed row", () => {
    const row = (by: string) => `| RP-A1 | risk | reason | reopens | ${by} |`;
    expect(rpA1Signed(row("Owner (A), 2026-12-04, PR #1 Q14 review"))).toBe(
      true,
    );
    expect(
      rpA1Signed(row("_Not yet accepted: the owner, in writing (FR-019)_")),
    ).toBe(false);
    expect(rpA1Signed(row("Owner, someday"))).toBe(false);
    expect(rpA1Signed("| RP1 | x | y | z | Owner (A), 2026-12-04 |")).toBe(
      false,
    );
  });

  test("the gate stays shut until RP-A1 is accepted in writing", () => {
    const model = readFileSync(
      "specs/009-security-hardening/threat-model.md",
      "utf8",
    );
    if (ROOM_READ_PREAPPROVAL_REVIEWED) expect(rpA1Signed(model)).toBe(true);
    // The row must exist, signed or not, so the gate can't open by its deletion.
    expect(model).toMatch(/^\|\s*RP-A1\s*\|/m);
  });

  /**
   * The owner's #139 reviews: 027's gate may open only while SG-A1, the risk of up to 100
   * calls per persona, per tool, per session under a grant, is accepted in writing (FR-024).
   * The owner signed it on 2026-12-08 (#139), so an unsigned or missing row fails here.
   */
  test("reads SG-A1's signature only from its own signed row", () => {
    const row = (id: string, by: string) =>
      `| ${id} | risk | reason | reopens | ${by} |`;
    expect(
      riskSigned(
        row("SG-A1", "Owner (A), 2026-12-08, #139 acceptance"),
        "SG-A1",
      ),
    ).toBe(true);
    expect(
      riskSigned(
        row("SG-A1", "_Not yet accepted: the owner (FR-024)_"),
        "SG-A1",
      ),
    ).toBe(false);
    expect(
      riskSigned(row("RP-A1", "Owner (A), 2026-12-04, PR #1"), "SG-A1"),
    ).toBe(false);
    expect(riskSigned(row("SG1", "Owner (A), 2026-12-08"), "SG-A1")).toBe(
      false,
    );
  });

  test("the session grant gate needs SG-A1 signed, and the row stays signed", () => {
    const model = readFileSync(
      "specs/009-security-hardening/threat-model.md",
      "utf8",
    );
    expect(model).toMatch(/^\|\s*SG-A1\s*\|/m);
    // Checked whether the gate is open or not, so it holds before PR4 flips the literal.
    expect(riskSigned(model, "SG-A1")).toBe(true);
  });
});
