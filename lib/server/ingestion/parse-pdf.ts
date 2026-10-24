import { IngestError, type ParsedDoc, type ParsedSection } from "./types";

/** PDF via unpdf, one section per page (location `p. N`). No OCR. */
export async function parsePdf(
  bytes: Uint8Array,
  opts: { maxPages?: number; title?: string } = {},
): Promise<ParsedDoc> {
  const { getDocumentProxy, extractText } = await import("unpdf");
  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(bytes));
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    throw new IngestError(
      /password|encrypt/i.test(msg)
        ? "This PDF is encrypted."
        : "This file could not be read as a PDF.",
    );
  }
  if (opts.maxPages && pdf.numPages > opts.maxPages)
    throw new IngestError(
      `This PDF has ${pdf.numPages} pages; the limit here is ${opts.maxPages}.`,
    );
  const { text: pages } = await extractText(pdf, { mergePages: false });
  let text = "";
  const sections: ParsedSection[] = [];
  pages.forEach((page, i) => {
    const clean = page.replace(/\u0000/g, "").trim();
    if (!clean) return;
    if (text) text += "\n\n";
    sections.push({
      start: text.length,
      end: text.length + clean.length,
      page: i + 1,
    });
    text += clean;
  });
  if (!text.trim())
    throw new IngestError("No extractable text (scanned PDF?).");
  return { title: opts.title, text, sections };
}
