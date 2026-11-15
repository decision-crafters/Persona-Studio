import { describe, expect, it } from "vitest";
import { markdownTableToCsv } from "@/lib/server/drive/document-format";

/** 006 T044 (FR-025): a Markdown table becomes CSV with RFC 4180 quoting. */
describe("Markdown table to CSV", () => {
  it("converts the first table, dropping the separator row", () => {
    const md = [
      "Visitors by year:",
      "",
      "| Year | Visitors |",
      "| ---- | -------: |",
      "| 1950 | 1200 |",
      "| 1951 | 1350 |",
      "",
      "That's all.",
    ].join("\n");
    expect(markdownTableToCsv(md)).toBe(
      "Year,Visitors\r\n1950,1200\r\n1951,1350",
    );
  });

  it("quotes cells with commas, quotes or line breaks", () => {
    const md = [
      "| Name | Note |",
      "| --- | --- |",
      '| Lamp, north | said "relit" |',
    ].join("\n");
    expect(markdownTableToCsv(md)).toBe(
      'Name,Note\r\n"Lamp, north","said ""relit"""',
    );
  });

  it("keeps escaped pipes inside a cell", () => {
    const md = ["| A | B |", "|---|---|", "| x \\| y | z |"].join("\n");
    expect(markdownTableToCsv(md)).toBe("A,B\r\nx | y,z");
  });

  it("returns null for content without a table", () => {
    expect(markdownTableToCsv("Just a paragraph.\n\n- a list")).toBeNull();
    expect(markdownTableToCsv("| only | a header |")).toBeNull();
  });
});
