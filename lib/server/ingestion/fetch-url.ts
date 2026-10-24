import { guardedFetch, UrlRefusedError, type Resolver } from "../ssrf";
import { IngestError, type ParsedDoc, type ParsedSection } from "./types";

const MAX_BYTES = 5 * 1024 * 1024;

export class TransientFetchError extends Error {}

/** Fetches a public https page (8 s, 5 MB) and extracts readable text with Readability. */
export async function fetchUrlDocument(
  raw: string,
  opts: { resolve?: Resolver; fetchImpl?: typeof fetch } = {},
): Promise<ParsedDoc> {
  let res: Response;
  try {
    ({ response: res } = await guardedFetch(raw, {
      ...opts,
      signal: AbortSignal.timeout(8000),
      headers: {
        "user-agent": "PersonaStudio/1.0 (+knowledge ingestion)",
        accept: "text/html,text/plain,text/markdown;q=0.9,*/*;q=0.1",
      },
    }));
  } catch (e) {
    if (e instanceof UrlRefusedError) throw new IngestError(e.message);
    throw new TransientFetchError(
      `Could not reach the page: ${(e as Error).message}`,
    );
  }
  if (res.status === 401 || res.status === 403)
    throw new IngestError(
      "This page needs sign-in. Connect it as a tool source instead.",
    );
  if (res.status >= 400 && res.status < 500)
    throw new IngestError(`The page returned ${res.status}.`);
  if (res.status >= 500)
    throw new TransientFetchError(`The page returned ${res.status}.`);
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES)
    throw new IngestError("The page is larger than 5 MB.");
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength > MAX_BYTES)
    throw new IngestError("The page is larger than 5 MB.");
  const body = new TextDecoder().decode(buf);
  const type = res.headers.get("content-type") ?? "";
  if (/text\/(plain|markdown)/.test(type)) {
    const text = body.replace(/\r\n?/g, "\n");
    if (!text.trim()) throw new IngestError("The page has no readable text.");
    return { text, sections: [{ start: 0, end: text.length }] };
  }
  if (!/html|xml/.test(type))
    throw new IngestError(`Unsupported content type (${type || "unknown"}).`);
  return htmlToDoc(body, raw);
}

/** Readability over linkedom; headings become locations. */
export async function htmlToDoc(html: string, url: string): Promise<ParsedDoc> {
  const { parseHTML } = await import("linkedom");
  const { Readability } = await import("@mozilla/readability");
  const { document } = parseHTML(html);
  const article = new Readability(document as unknown as Document).parse();
  if (!article?.content)
    throw new IngestError(
      "The page has no readable text (it may need sign-in).",
    );
  const { document: content } = parseHTML(
    `<div id="root">${article.content}</div>`,
  );
  const blocks = content.querySelectorAll(
    "h1,h2,h3,h4,h5,h6,p,li,pre,blockquote,td",
  );
  let text = "";
  const sections: ParsedSection[] = [];
  const path: { level: number; title: string }[] = [];
  let sectionStart = 0;
  let headingPath: string[] | undefined;
  const close = () => {
    if (text.slice(sectionStart).trim())
      sections.push({ start: sectionStart, end: text.length, headingPath });
  };
  for (const el of Array.from(blocks) as Element[]) {
    const value = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!value) continue;
    const h = /^H([1-6])$/.exec(el.tagName);
    if (h) {
      close();
      const level = Number(h[1]);
      while (path.length && path.at(-1)!.level >= level) path.pop();
      path.push({ level, title: value });
      headingPath = path.map((p) => p.title);
    }
    if (text) text += "\n\n";
    if (h) sectionStart = text.length;
    text += value;
  }
  close();
  if (!text.trim())
    throw new IngestError(
      "The page has no readable text (it may need sign-in).",
    );
  return { title: article.title || new URL(url).hostname, text, sections };
}
