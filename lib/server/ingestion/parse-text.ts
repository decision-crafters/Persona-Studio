import { IngestError, type ParsedDoc } from "./types";

/** Plain text: one unlabelled section; the chunker labels paragraph ranges. */
export function parseText(input: string, title?: string): ParsedDoc {
  const text = input.replace(/\r\n?/g, "\n").replace(/\u0000/g, "");
  if (!text.trim()) throw new IngestError("No readable text in this file.");
  return { title, text, sections: [{ start: 0, end: text.length }] };
}
