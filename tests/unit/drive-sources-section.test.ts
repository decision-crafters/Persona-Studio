import { describe, expect, it } from "vitest";
import { buildSourcesSection } from "@/lib/server/drive/document-format";

/**
 * 006 T043 (FR-022): a created document ends with its sources, in marker order,
 * deduplicated by source and location, with each link when there is one. It never
 * carries ids, tokens or internal URLs.
 */
describe("Sources section", () => {
  it("lists citations in marker order with links and locations", () => {
    expect(
      buildSourcesSection([
        {
          n: "2",
          sourceTitle: "Harbor map.pdf",
          location: "p. 3",
          link: "https://drive.google.com/file/d/pdfLighthouseMap01/view",
        },
        { n: "1", sourceTitle: "Lighthouse log", location: "¶ 1–6" },
      ]),
    ).toBe(
      [
        "## Sources",
        "",
        "1. Lighthouse log — ¶ 1–6",
        "2. Harbor map.pdf — https://drive.google.com/file/d/pdfLighthouseMap01/view — p. 3",
      ].join("\n"),
    );
  });

  it("deduplicates the same source and location", () => {
    const section = buildSourcesSection([
      { n: "1", sourceTitle: "Log", location: "¶ 2" },
      { n: "3", sourceTitle: "Log", location: "¶ 2" },
      { n: "2", sourceTitle: "Log", location: "¶ 4" },
    ]);
    expect(section.split("\n").filter((l) => /^\d+\./.test(l))).toEqual([
      "1. Log — ¶ 2",
      "2. Log — ¶ 4",
    ]);
  });

  it("orders tool markers after numbered ones", () => {
    const section = buildSourcesSection([
      { n: "T1", sourceTitle: "Cloudflare Docs", location: "Tool result" },
      { n: "1", sourceTitle: "Log", location: "¶ 2" },
    ]);
    expect(section).toContain("1. Log — ¶ 2\n2. Cloudflare Docs — Tool result");
  });

  it("drops anything that isn't an https link", () => {
    const section = buildSourcesSection([
      {
        n: "1",
        sourceTitle: "Internal",
        location: "¶ 1",
        link: "http://10.0.0.5/admin?token=abc",
      },
      {
        n: "2",
        sourceTitle: "Blob",
        location: "¶ 1",
        link: "drive/owner/persona/source/v1.txt",
      },
    ]);
    expect(section).not.toContain("10.0.0.5");
    expect(section).not.toContain("token");
    expect(section).not.toContain("drive/owner");
    expect(section).toContain("1. Internal — ¶ 1");
  });

  it("is empty when there are no citations", () => {
    expect(buildSourcesSection([])).toBe("");
  });
});
