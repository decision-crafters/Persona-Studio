import "server-only";
import type { Db } from "../db/client";
import { getBlobStore, snapshotPath } from "../blob";
import { logError } from "../log";
import {
  commitIngest,
  getSource,
  setSourceStatus,
  type SourceRow,
} from "../repos/knowledge";
import { chunkDocument } from "./chunk";
import { checkUploadContent } from "./content-check";
import { embedTexts } from "./embed";
import { fetchUrlDocument } from "./fetch-url";
import { parseMarkdown } from "./parse-markdown";
import { parsePdf } from "./parse-pdf";
import { parseText } from "./parse-text";
import { IngestError, type ParsedDoc } from "./types";

/** Queue payload (contracts/queue-messages.md). */
export type KnowledgeIngestMessage = {
  v: 1;
  ownerId: string;
  personaId: string;
  sourceId: string;
  sourceVersion: number;
  reason: "upload" | "url_add" | "retry" | "refresh" | "replace";
};

export type IngestOutcome = "ready" | "failed" | "stale";

async function parseSource(
  source: SourceRow,
  opts: { inline: boolean },
): Promise<ParsedDoc> {
  if (source.kind === "url") return fetchUrlDocument(source.url!);
  const file = await getBlobStore().get(source.blobPath!);
  if (!file) throw new Error("Uploaded file not found yet"); // transient; no path (009 K4)
  const name = source.title;
  // 006: a Drive version file is the text Drive returned (read_file_content); it is
  // indexed as plain text and its structure is never parsed (research R2).
  checkUploadContent(
    source.kind === "drive" ? "text" : source.kind,
    file.bytes,
  );
  if (source.kind === "pdf")
    return parsePdf(file.bytes, {
      title: name,
      maxPages: opts.inline
        ? Number(process.env.INLINE_MAX_PAGES ?? 200)
        : undefined,
    });
  const text = new TextDecoder("utf-8", { fatal: false }).decode(file.bytes);
  return source.kind === "markdown"
    ? parseMarkdown(text, name)
    : parseText(text, name);
}

/**
 * Idempotent ingest (T046): stale or deleted → drop; parse → snapshot to Blob →
 * chunk → embed (optional) → one transaction writes chunks and marks ready.
 * Deterministic failures mark `failed` and return; transient ones throw for a retry.
 */
export async function ingestSource(
  db: Db,
  msg: KnowledgeIngestMessage,
  opts: { inline?: boolean; finalAttempt?: boolean } = {},
): Promise<IngestOutcome> {
  const source = await getSource(db, msg.ownerId, msg.sourceId);
  if (
    !source ||
    source.status === "deleted" ||
    source.version !== msg.sourceVersion
  )
    return "stale";
  await setSourceStatus(db, msg.ownerId, source.id, source.version, {
    status: "processing",
    error: null,
  });
  try {
    const doc = await parseSource(source, { inline: opts.inline ?? false });
    const chunks = chunkDocument(doc);
    if (!chunks.length) throw new IngestError("No readable text found.");
    const path = snapshotPath(
      msg.ownerId,
      source.personaId,
      source.id,
      source.version,
    );
    await getBlobStore().put(path, doc.text, "text/plain; charset=utf-8");
    const embedded = await embedTexts(chunks.map((c) => c.text));
    const committed = await commitIngest(
      db,
      msg.ownerId,
      source,
      { path, bytes: new TextEncoder().encode(doc.text).byteLength },
      chunks.map((c, i) => ({
        ...c,
        embedding: embedded?.embeddings[i] ?? null,
        embeddingModel: embedded?.model ?? null,
      })),
      source.kind === "url" && doc.title ? doc.title : undefined,
    );
    if (committed && source.kind === "url")
      await setSourceStatus(db, msg.ownerId, source.id, source.version, {
        lastFetchedAt: new Date(),
      });
    return committed ? "ready" : "stale";
  } catch (e) {
    if (e instanceof IngestError || opts.finalAttempt || opts.inline) {
      const reason =
        e instanceof IngestError
          ? e.message
          : opts.finalAttempt
            ? "Processing kept failing; try again."
            : // 009 K5: a fixed message; the cause (which can name storage paths)
              // goes only to the redacting log below.
              "Processing failed. Try again, or upload the file again.";
      if (!(e instanceof IngestError))
        logError("ingest", e, { sourceId: msg.sourceId });
      await setSourceStatus(db, msg.ownerId, source.id, source.version, {
        status: "failed",
        error: reason,
      });
      return "failed";
    }
    throw e;
  }
}
