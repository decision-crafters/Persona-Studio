import "server-only";
import { z } from "zod";
import type { Db } from "./db/client";
import { fail, ok, type ActionResult } from "./actions/result";
import {
  ALLOWED_UPLOAD_TYPES,
  getBlobStore,
  maxSourcesPerPersona,
  maxUploadBytes,
  tooLargeMessage,
  tooManySourcesMessage,
  UPLOAD_PATH,
} from "./blob";
import { consumeRateLimit, rateLimitMessage } from "./rate-limit";
import { enqueueIngest } from "./queue";
import { getPersona } from "./repos/personas";
import {
  getSource,
  getSourceVersion,
  insertSource,
  kindForFile,
  listSources,
  markSourceDeleted,
  requeueSource,
  type SourceRow,
} from "./repos/knowledge";
import { assertPublicHttpsUrl, UrlRefusedError } from "./ssrf";
import type { KnowledgeIngestMessage } from "./ingestion/ingest";
import { listDriveFiles } from "./repos/drive";

/** Knowledge actions' core logic (contracts/server-actions.md › Knowledge), owner passed in. */
export type KnowledgeSourceDTO = {
  id: string;
  personaId: string;
  kind: SourceRow["kind"];
  title: string;
  status: SourceRow["status"];
  error?: string;
  passageCount: number;
  version: number;
  createdAt: string;
  lastFetchedAt?: string;
  url?: string;
  /** 006: a Drive source's link to the file. */
  driveViewUrl?: string;
};

export function toSourceDTO(r: SourceRow): KnowledgeSourceDTO {
  return {
    id: r.id,
    personaId: r.personaId,
    kind: r.kind,
    title: r.title,
    status: r.status,
    error: r.error ?? undefined,
    passageCount: r.passageCount,
    version: r.version,
    createdAt: r.createdAt.toISOString(),
    lastFetchedAt: r.lastFetchedAt?.toISOString(),
    url: r.url ?? undefined,
  };
}

const enqueue = (r: SourceRow, reason: KnowledgeIngestMessage["reason"]) =>
  enqueueIngest({
    v: 1,
    ownerId: r.ownerId,
    personaId: r.personaId,
    sourceId: r.id,
    sourceVersion: r.version,
    reason,
  });

/**
 * 009 U3/U4: a new source must fit the persona's source limit and the owner's ingestion
 * rate limit. Returns a failed result, or null when the source may be added.
 */
export async function newSourceRefusal(
  db: Db,
  ownerId: string,
  personaId: string,
): Promise<ActionResult<never> | null> {
  if (
    (await listSources(db, ownerId, personaId)).length >= maxSourcesPerPersona()
  )
    return fail("limit_exceeded", tooManySourcesMessage());
  return ingestRefusal(db, ownerId);
}

async function ingestRefusal(
  db: Db,
  ownerId: string,
): Promise<ActionResult<never> | null> {
  const limited = await consumeRateLimit(db, ownerId, "source_ingest");
  return limited.ok
    ? null
    : fail(
        "rate_limited",
        rateLimitMessage("source_ingest", limited.retryAfterSeconds),
      );
}

const uploadInput = z.object({
  personaId: z.string().min(1),
  blobPathname: z.string().min(1),
  title: z.string().min(1).max(300),
  contentType: z.enum(ALLOWED_UPLOAD_TYPES as [string, ...string[]]),
  size: z.number().int().positive(),
});

function checkUploadPath(
  ownerId: string,
  personaId: string,
  pathname: string,
): boolean {
  const m = UPLOAD_PATH.exec(pathname);
  return !!m && m[1] === ownerId && m[2] === personaId;
}

export async function registerUploadedSource(
  db: Db,
  ownerId: string,
  raw: unknown,
) {
  const p = uploadInput.safeParse(raw);
  if (!p.success)
    return fail("invalid_input", "Invalid upload", p.error.issues);
  const input = p.data;
  if (!(await getPersona(db, ownerId, input.personaId)))
    return fail("not_found", "Persona not found");
  if (!checkUploadPath(ownerId, input.personaId, input.blobPathname))
    return fail("invalid_input", "Upload path does not belong to this persona");
  if (input.size > maxUploadBytes())
    return fail("limit_exceeded", tooLargeMessage());
  const kind = kindForFile(input.title, input.contentType);
  if (!kind)
    return fail("invalid_input", "Choose a PDF, text or Markdown file");
  const refused = await newSourceRefusal(db, ownerId, input.personaId);
  if (refused) return refused;
  const row = await insertSource(db, ownerId, {
    personaId: input.personaId,
    kind,
    title: input.title,
    blobPath: input.blobPathname,
    byteSize: input.size,
  });
  await enqueue(row, "upload");
  return ok({ sourceId: row.id, status: "queued" as const });
}

export async function addUrlSource(db: Db, ownerId: string, raw: unknown) {
  const p = z
    .object({ personaId: z.string(), url: z.string().max(2000) })
    .safeParse(raw);
  if (!p.success) return fail("invalid_input", "Invalid URL", p.error.issues);
  if (!(await getPersona(db, ownerId, p.data.personaId)))
    return fail("not_found", "Persona not found");
  let url: URL;
  try {
    url = await assertPublicHttpsUrl(p.data.url.trim());
  } catch (e) {
    if (e instanceof UrlRefusedError)
      return fail(
        "invalid_input",
        e.message,
        e.hint ? { hint: e.hint } : undefined,
      );
    throw e;
  }
  const refused = await newSourceRefusal(db, ownerId, p.data.personaId);
  if (refused) return refused;
  const row = await insertSource(db, ownerId, {
    personaId: p.data.personaId,
    kind: "url",
    title: url.toString(),
    url: url.toString(),
  });
  await enqueue(row, "url_add");
  return ok({ sourceId: row.id, status: "queued" as const });
}

async function requeue(
  db: Db,
  ownerId: string,
  sourceId: string,
  reason: KnowledgeIngestMessage["reason"],
  allowed: (s: SourceRow) => string | null,
  patch?: { blobPath: string; byteSize: number },
): Promise<ActionResult<{ status: "queued"; version: number }>> {
  const source = await getSource(db, ownerId, sourceId);
  if (!source || source.status === "deleted")
    return fail("not_found", "Source not found");
  const why = allowed(source);
  if (why) return fail("conflict", why);
  const refused = await ingestRefusal(db, ownerId);
  if (refused) return refused;
  const row = await requeueSource(db, ownerId, sourceId, patch);
  if (!row) return fail("not_found", "Source not found");
  await enqueue(row, reason);
  return ok({ status: "queued" as const, version: row.version });
}

export const retrySource = (db: Db, ownerId: string, sourceId: string) =>
  requeue(db, ownerId, sourceId, "retry", (s) =>
    s.status === "failed" ? null : "Only failed sources can be retried",
  );

export const refreshUrlSource = (db: Db, ownerId: string, sourceId: string) =>
  requeue(db, ownerId, sourceId, "refresh", (s) =>
    s.kind !== "url"
      ? "Only URL sources can be refreshed"
      : s.status === "processing" || s.status === "queued"
        ? "This source is already processing"
        : null,
  );

export async function replaceSource(db: Db, ownerId: string, raw: unknown) {
  const p = z
    .object({
      sourceId: z.string(),
      blobPathname: z.string(),
      size: z.number().int().positive(),
    })
    .safeParse(raw);
  if (!p.success)
    return fail("invalid_input", "Invalid replacement", p.error.issues);
  const source = await getSource(db, ownerId, p.data.sourceId);
  if (!source || source.status === "deleted")
    return fail("not_found", "Source not found");
  if (!checkUploadPath(ownerId, source.personaId, p.data.blobPathname))
    return fail("invalid_input", "Upload path does not belong to this persona");
  if (p.data.size > maxUploadBytes())
    return fail("limit_exceeded", tooLargeMessage());
  return requeue(
    db,
    ownerId,
    source.id,
    "replace",
    (s) =>
      s.kind === "url"
        ? "Use Refresh for URL sources"
        : s.kind === "drive"
          ? "Drive sources update from Google Drive (Check now)"
          : null,
    { blobPath: p.data.blobPathname, byteSize: p.data.size },
  );
}

export async function removeSource(db: Db, ownerId: string, sourceId: string) {
  const row = await markSourceDeleted(db, ownerId, sourceId);
  if (!row) return fail("not_found", "Source not found");
  // Snapshots stay so old citations still open; the original upload is not needed by them,
  // but replaced originals are also referenced by version rows, so originals are kept too.
  return ok({ sourceId });
}

export async function listSourceDTOs(
  db: Db,
  ownerId: string,
  personaId: string,
) {
  return withDriveLinks(
    (await listSources(db, ownerId, personaId)).map(toSourceDTO),
    await listDriveFiles(db, ownerId, personaId),
  );
}

/** 006: adds each Drive source's file link (FR-006) from its drive_files row. */
export function withDriveLinks(
  dtos: KnowledgeSourceDTO[],
  files: { sourceId: string; viewUrl: string }[],
): KnowledgeSourceDTO[] {
  const links = new Map(files.map((f) => [f.sourceId, f.viewUrl]));
  return dtos.map((d) =>
    d.kind === "drive" && links.has(d.id)
      ? { ...d, driveViewUrl: links.get(d.id) }
      : d,
  );
}

/** getSourceSnapshot (FR-011): works after removal so old citations still open. */
export async function getSourceSnapshot(
  db: Db,
  ownerId: string,
  sourceId: string,
  version: number,
) {
  const source = await getSource(db, ownerId, sourceId);
  if (!source) return null;
  const v = await getSourceVersion(db, ownerId, sourceId, version);
  if (!v) return null;
  const file = await getBlobStore().get(v.snapshotBlobPath);
  if (!file) return null;
  return {
    text: new TextDecoder().decode(file.bytes),
    title: source.title,
    kind: source.kind,
    version,
  };
}
