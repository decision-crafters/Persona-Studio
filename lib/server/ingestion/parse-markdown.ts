import { IngestError, type ParsedDoc, type ParsedSection } from "./types";

/** Markdown: one section per heading, labelled with the heading path (§ A › B). */
export function parseMarkdown(
  input: string,
  fallbackTitle?: string,
): ParsedDoc {
  const text = input.replace(/\r\n?/g, "\n").replace(/\u0000/g, "");
  if (!text.trim()) throw new IngestError("No readable text in this file.");
  const sections: ParsedSection[] = [];
  const path: { level: number; title: string }[] = [];
  let title: string | undefined;
  let start = 0;
  let current: string[] = [];
  let inFence = false;
  const flush = (end: number) => {
    if (text.slice(start, end).trim())
      sections.push({
        start,
        end,
        headingPath: current.length ? [...current] : undefined,
      });
  };
  let offset = 0;
  for (const line of text.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    const m = !inFence && /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (m) {
      flush(offset);
      const level = m[1].length;
      const heading = m[2].trim();
      if (level === 1 && !title) title = heading;
      while (path.length && path.at(-1)!.level >= level) path.pop();
      path.push({ level, title: heading });
      current = path.map((p) => p.title);
      start = offset;
    }
    offset += line.length + 1;
  }
  flush(text.length);
  return { title: title ?? fallbackTitle, text, sections };
}
