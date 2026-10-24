import type { ParsedDoc, ParsedSection } from "./types";

/**
 * Chunker (research R6): about 900 tokens (~3,600 chars) per chunk with ~15% overlap.
 * Chunks never cross a section (page or heading) boundary. Offsets point into the snapshot.
 */
export type Chunk = {
  ordinal: number;
  text: string;
  location: string;
  page?: number;
  headingPath?: string[];
  charStart: number;
  charEnd: number;
};
export type ChunkOptions = {
  maxChars?: number;
  overlap?: number;
  maxChunks?: number;
};

export const DEFAULT_MAX_CHARS = 3600;

export function maxChunksFromEnv(env = process.env): number {
  const n = Number(env.KNOWLEDGE_MAX_CHUNKS);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 2000;
}

function sectionLabel(s: ParsedSection): string | null {
  if (s.page != null) return `p. ${s.page}`;
  if (s.headingPath?.length) return `§ ${s.headingPath.join(" › ")}`;
  return null;
}

/** Paragraph number (1-based) at `offset`, counting blank-line separated blocks. */
function paragraphAt(text: string, offset: number): number {
  const before = text.slice(0, offset).trim();
  if (!before) return 1;
  return before.split(/\n\s*\n/).length;
}

/** Prefer to end a window at a paragraph break, then a sentence end, then a space. */
function breakPoint(
  text: string,
  start: number,
  hardEnd: number,
  sectionEnd: number,
): number {
  if (hardEnd >= sectionEnd) return sectionEnd;
  const min = start + Math.floor((hardEnd - start) * 0.5);
  const window = text.slice(min, hardEnd);
  const para = window.lastIndexOf("\n\n");
  if (para >= 0) return min + para + 2;
  let sentence = -1;
  for (const m of window.matchAll(/[.!?]["')\]]?\s/g))
    sentence = m.index + m[0].length;
  if (sentence >= 0) return min + sentence;
  const space = window.lastIndexOf(" ");
  return space >= 0 ? min + space + 1 : hardEnd;
}

export function chunkDocument(
  doc: ParsedDoc,
  opts: ChunkOptions = {},
): Chunk[] {
  const maxChars = opts.maxChars ?? DEFAULT_MAX_CHARS;
  const overlap = opts.overlap ?? Math.floor(maxChars * 0.15);
  const maxChunks = opts.maxChunks ?? maxChunksFromEnv();
  const out: Chunk[] = [];
  for (const section of doc.sections) {
    let start = section.start;
    // Skip leading whitespace so offsets land on content.
    while (start < section.end && /\s/.test(doc.text[start])) start++;
    while (start < section.end) {
      if (out.length >= maxChunks) return out;
      const end = breakPoint(
        doc.text,
        start,
        Math.min(start + maxChars, section.end),
        section.end,
      );
      const raw = doc.text.slice(start, end);
      const text = raw.trim();
      if (text) {
        const charStart = start + (raw.length - raw.trimStart().length);
        const charEnd = charStart + text.length;
        const label =
          sectionLabel(section) ??
          (() => {
            const a = paragraphAt(doc.text, charStart);
            const b = paragraphAt(doc.text, charEnd);
            return a === b ? `¶ ${a}` : `¶ ${a}–${b}`;
          })();
        out.push({
          ordinal: out.length,
          text,
          location: label,
          page: section.page,
          headingPath: section.headingPath,
          charStart,
          charEnd,
        });
      }
      if (end >= section.end) break;
      let next = Math.max(end - overlap, start + 1);
      // Start the overlap on a word boundary.
      while (next < end && !/\s/.test(doc.text[next - 1])) next++;
      start = next;
    }
  }
  return out;
}
