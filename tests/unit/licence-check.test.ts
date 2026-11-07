import { describe, expect, it } from "vitest";
import {
  checkLicences,
  isAllowedExpression,
  renderNotices,
  type LicenceReport,
} from "@/scripts/licence-check";

/** 009 T066 / threat-model L3 (FR-023): dependency licences are checked and listed. */
const report: LicenceReport = {
  MIT: [
    {
      name: "left-pad",
      versions: ["1.3.0"],
      paths: ["/home/someone/project/node_modules/left-pad"],
      license: "MIT",
      homepage: "https://example.com/left-pad",
    },
  ],
  "GPL-3.0": [
    {
      name: "copyleft-lib",
      versions: ["2.0.0"],
      paths: ["/x"],
      license: "GPL-3.0",
    },
  ],
  "(AFL-2.1 OR BSD-3-Clause)": [
    {
      name: "json-schema",
      versions: ["0.4.0"],
      paths: ["/x"],
      license: "(AFL-2.1 OR BSD-3-Clause)",
    },
  ],
  "MPL-2.0": [
    {
      name: "@vercel/analytics",
      versions: ["1.6.1"],
      paths: ["/x"],
      license: "MPL-2.0",
    },
  ],
};

describe("licence check (L3)", () => {
  it("allows plain allow-listed licences and OR expressions with an allowed option", () => {
    expect(isAllowedExpression("MIT")).toBe(true);
    expect(isAllowedExpression("(AFL-2.1 OR BSD-3-Clause)")).toBe(true);
    expect(isAllowedExpression("GPL-3.0")).toBe(false);
    expect(isAllowedExpression("(MIT AND GPL-3.0)")).toBe(false);
    expect(isAllowedExpression("")).toBe(false);
  });

  it("flags anything not allowed or explicitly accepted, with the reason for accepted ones", () => {
    const r = checkLicences(report, {
      "@vercel/analytics": {
        licence: "MPL-2.0",
        reason: "unmodified dependency",
      },
    });
    expect(r.flagged.map((x) => x.name)).toEqual(["copyleft-lib"]);
    expect(r.rows.find((x) => x.name === "@vercel/analytics")).toMatchObject({
      status: "accepted",
      reason: "unmodified dependency",
    });
    expect(r.rows.find((x) => x.name === "json-schema")?.status).toBe(
      "allowed",
    );
  });

  it("an acceptance only covers the licence it names", () => {
    const r = checkLicences(report, {
      "@vercel/analytics": { licence: "Apache-2.0", reason: "wrong licence" },
    });
    expect(r.flagged.map((x) => x.name)).toContain("@vercel/analytics");
  });

  it("writes notices with licence texts and never a local path", () => {
    const r = checkLicences(report, {
      "@vercel/analytics": { licence: "MPL-2.0", reason: "x" },
    });
    const md = renderNotices(r.rows, (name) =>
      name === "left-pad"
        ? "Copyright (c) Someone\n\nPermission is hereby granted…"
        : null,
    );
    expect(md).toContain("## left-pad 1.3.0");
    expect(md).toContain("Permission is hereby granted");
    expect(md).toContain("https://example.com/left-pad");
    expect(md).not.toContain("/home/someone");
  });
});
