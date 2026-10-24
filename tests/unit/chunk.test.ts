import { describe, expect, it } from "vitest";
import { chunkDocument } from "@/lib/server/ingestion/chunk";
import type { ParsedDoc } from "@/lib/server/ingestion/types";

const words = (n: number, w = "lamp") =>
  Array.from({ length: n }, (_, i) => `${w}${i}`).join(" ") + ".";

describe("chunkDocument", () => {
  it("never crosses page boundaries and labels pages", () => {
    const p1 = words(30, "a");
    const p2 = words(30, "b");
    const text = `${p1}\n\n${p2}`;
    const doc: ParsedDoc = {
      text,
      sections: [
        { start: 0, end: p1.length, page: 1 },
        { start: p1.length + 2, end: text.length, page: 2 },
      ],
    };
    const chunks = chunkDocument(doc, { maxChars: 10_000 });
    expect(chunks).toHaveLength(2);
    expect(chunks.map((c) => c.location)).toEqual(["p. 1", "p. 2"]);
    expect(chunks[0].text).not.toContain("b0");
    for (const c of chunks)
      expect(text.slice(c.charStart, c.charEnd)).toBe(c.text);
  });

  it("labels heading paths and overlaps long sections", () => {
    const body = words(400);
    const doc: ParsedDoc = {
      text: body,
      sections: [
        { start: 0, end: body.length, headingPath: ["Setting", "Weather"] },
      ],
    };
    const chunks = chunkDocument(doc, { maxChars: 500, overlap: 100 });
    expect(chunks.length).toBeGreaterThan(3);
    expect(chunks[0].location).toBe("§ Setting › Weather");
    for (let i = 1; i < chunks.length; i++) {
      expect(chunks[i].charStart).toBeLessThan(chunks[i - 1].charEnd); // overlap
      expect(chunks[i].charStart).toBeGreaterThan(chunks[i - 1].charStart);
    }
    for (const c of chunks) {
      expect(c.text.length).toBeLessThanOrEqual(500);
      expect(body.slice(c.charStart, c.charEnd)).toBe(c.text);
    }
  });

  it("uses paragraph ranges for unlabelled text", () => {
    const text = "First para.\n\nSecond para.\n\nThird para.";
    const chunks = chunkDocument({
      text,
      sections: [{ start: 0, end: text.length }],
    });
    expect(chunks).toHaveLength(1);
    expect(chunks[0].location).toBe("¶ 1–3");
  });

  it("caps at maxChunks", () => {
    const body = words(2000);
    const chunks = chunkDocument(
      { text: body, sections: [{ start: 0, end: body.length }] },
      { maxChars: 200, overlap: 20, maxChunks: 5 },
    );
    expect(chunks).toHaveLength(5);
  });
});
