import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { fail, ok, type ActionResult } from "../actions/result";
import {
  ARTIFACT_UPLOAD_PATH,
  artifactSaveBlobPath,
  artifactVersionBlobPath,
  getBlobStore,
  isAllowedUpload,
  maxArtifactsPerPersona,
  maxUploadBytes,
  tooLargeMessage,
  tooManyArtifactsMessage,
} from "../blob";
import { buildSourcesSection } from "../drive/document-format";
import { checkUploadContent } from "../ingestion/content-check";
import { IngestError } from "../ingestion/types";
import { READ_COMMITTED } from "../account/isolation";
import { citationStatus } from "../citation-status";
import { drainPendingFileDeletions } from "../persona-delete";
import { consumeRateLimit, rateLimitMessage } from "../rate-limit";
import {
  ArtifactLimitReached,
  appendArtifactVersion,
  collectArtifactBlobPaths,
  getArtifact,
  insertArtifact,
  type ArtifactCitationRow,
  type ArtifactVersionRow,
  type NewArtifactCitation,
} from "../repos/artifacts";
import { getPersona } from "../repos/personas";
import { computeLineDiff } from "@/lib/artifacts/diff";
import type {
  ArtifactCitationDTO,
  ArtifactDetailDTO,
  ArtifactNotionExportSummaryDTO,
  ArtifactOrigin,
  ArtifactSummaryDTO,
  ArtifactType,
  ArtifactVersionDiffDTO,
  ArtifactVersionDTO,
} from "@/lib/artifacts/types";
import { ARTIFACT_PROPOSALS_REVIEWED } from "../mcp/policy";
import {
  artifactCitations,
  artifactNotionExports,
  artifactProposals,
  artifactVersions,
  artifacts,
  citations,
  conversations,
  knowledgeChunks,
  knowledgeSources,
  messages,
  pendingFileDeletions,
  researchBriefs,
  researchCitations,
  researchRuns,
  runs,
  personas,
  type ArtifactCitationSnapshot,
} from "../db/schema";

const MAX_TEXT_BYTES = 200 * 1024;
const PREVIEW_CHARS = 100_000;

const TEXT_MIME = new Set(["text/markdown", "text/plain"]);

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function isTextMime(mime: string): boolean {
  const base = mime.split(";")[0]?.trim().toLowerCase() ?? "";
  return TEXT_MIME.has(base);
}

function safeDownloadType(mime: string): string {
  const base = mime.split(";")[0]?.trim().toLowerCase() ?? "";
  if (base === "text/html" || base === "image/svg+xml" || base === "")
    return "application/octet-stream";
  return base;
}

function titleOk(title: string): string | null {
  const trimmed = title.trim();
  if (trimmed.length < 1 || trimmed.length > 200) return null;
  return trimmed;
}

async function artifactCount(db: Db, ownerId: string, personaId: string) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(artifacts)
    .where(
      and(eq(artifacts.ownerId, ownerId), eq(artifacts.personaId, personaId)),
    );
  return row?.n ?? 0;
}

async function capRefusal(
  db: Db,
  ownerId: string,
  personaId: string,
): Promise<ActionResult<never> | null> {
  if ((await artifactCount(db, ownerId, personaId)) >= maxArtifactsPerPersona())
    return fail("limit_exceeded", tooManyArtifactsMessage());
  return null;
}

/**
 * #41: capRefusal is the early check, before any file is stored. The insert counts again
 * under a per-persona lock, so creates made at once can't all pass the cap.
 */
const withinCap = () => ({ maxPerPersona: maxArtifactsPerPersona() });

function toVersionDTO(
  row: ArtifactVersionRow,
  citationCount: number,
): ArtifactVersionDTO {
  return {
    id: row.id,
    version: row.version,
    origin: row.origin,
    ...(row.summary ? { summary: row.summary } : {}),
    filename: row.filename,
    mimeType: row.mimeType,
    byteSize: row.byteSize,
    sha256: row.sha256,
    ...(row.model ? { model: row.model } : {}),
    createdAt: row.createdAt.toISOString(),
    citationCount,
  };
}

async function citationCounts(db: Db, ownerId: string, versionIds: string[]) {
  const counts = new Map<string, number>();
  if (!versionIds.length) return counts;
  const rows = await db
    .select({
      id: artifactCitations.artifactVersionId,
      n: sql<number>`count(*)::int`,
    })
    .from(artifactCitations)
    .where(
      and(
        eq(artifactCitations.ownerId, ownerId),
        inArray(artifactCitations.artifactVersionId, versionIds),
      ),
    )
    .groupBy(artifactCitations.artifactVersionId);
  for (const row of rows) counts.set(row.id, row.n);
  return counts;
}

/** Newest first, optional persona, type, and title search. */
export async function listArtifacts(
  db: Db,
  ownerId: string,
  input: { personaId?: string; type?: ArtifactType; query?: string } = {},
): Promise<ActionResult<{ artifacts: ArtifactSummaryDTO[] }>> {
  const query = input.query?.trim();
  const rows = await db
    .select({
      artifact: artifacts,
      personaName: personas.name,
      personaAccent: personas.accent,
      mimeType: artifactVersions.mimeType,
      byteSize: artifactVersions.byteSize,
      versionId: artifactVersions.id,
    })
    .from(artifacts)
    .innerJoin(
      personas,
      and(eq(personas.id, artifacts.personaId), eq(personas.ownerId, ownerId)),
    )
    .innerJoin(
      artifactVersions,
      and(
        eq(artifactVersions.ownerId, ownerId),
        eq(artifactVersions.artifactId, artifacts.id),
        eq(artifactVersions.version, artifacts.currentVersion),
      ),
    )
    .where(
      and(
        eq(artifacts.ownerId, ownerId),
        input.personaId ? eq(artifacts.personaId, input.personaId) : undefined,
        input.type ? eq(artifacts.type, input.type) : undefined,
        query
          ? sql`position(lower(${query}) in lower(${artifacts.title})) > 0`
          : undefined,
      ),
    )
    .orderBy(desc(artifacts.updatedAt), desc(artifacts.id));
  const counts = await citationCounts(
    db,
    ownerId,
    rows.map((row) => row.versionId),
  );
  return ok({
    artifacts: rows.map((row) => ({
      id: row.artifact.id,
      personaId: row.artifact.personaId,
      personaName: row.personaName,
      personaAccent: row.personaAccent,
      type: row.artifact.type,
      origin: row.artifact.origin,
      title: row.artifact.title,
      currentVersion: row.artifact.currentVersion,
      mimeType: row.mimeType,
      byteSize: row.byteSize,
      citationCount: counts.get(row.versionId) ?? 0,
      hasLinkedRun: row.artifact.runId != null,
      ...(row.artifact.runId ? { runId: row.artifact.runId } : {}),
      createdAt: row.artifact.createdAt.toISOString(),
      updatedAt: row.artifact.updatedAt.toISOString(),
    })),
  });
}

export async function listArtifactsByPersona(
  db: Db,
  ownerId: string,
  personaId: string,
) {
  return listArtifacts(db, ownerId, { personaId });
}

function citationDTO(
  row: ArtifactCitationRow,
  source: { status: string; version: number } | null,
): ArtifactCitationDTO {
  const status = citationStatus({
    kind: row.kind,
    sourceKind: row.sourceKind,
    sourceVersion: row.sourceVersion,
    source,
  });
  return {
    id: row.id,
    n: row.n,
    kind: row.kind,
    ...(row.sourceId ? { sourceId: row.sourceId } : {}),
    ...(row.sourceVersion != null ? { sourceVersion: row.sourceVersion } : {}),
    sourceTitle: row.sourceTitle,
    sourceKind: row.sourceKind,
    ...(row.sourceLink?.startsWith("https://")
      ? { sourceLink: row.sourceLink }
      : {}),
    location: row.location,
    passage: row.passage,
    contextBefore: row.contextBefore,
    contextAfter: row.contextAfter,
    status,
  };
}

export async function getArtifactDetail(
  db: Db,
  ownerId: string,
  input: { artifactId: string; version?: number },
): Promise<ActionResult<ArtifactDetailDTO>> {
  const loaded = await getArtifact(db, ownerId, input.artifactId, {
    version: input.version,
  });
  if (!loaded) return fail("not_found", "Artifact not found");
  const [persona] = await db
    .select({ name: personas.name, accent: personas.accent })
    .from(personas)
    .where(
      and(
        eq(personas.ownerId, ownerId),
        eq(personas.id, loaded.artifact.personaId),
      ),
    );
  if (!persona) return fail("not_found", "Artifact not found");
  const versionRows = await db
    .select()
    .from(artifactVersions)
    .where(
      and(
        eq(artifactVersions.ownerId, ownerId),
        eq(artifactVersions.artifactId, loaded.artifact.id),
      ),
    )
    .orderBy(asc(artifactVersions.version));
  const counts = await citationCounts(
    db,
    ownerId,
    versionRows.map((row) => row.id),
  );
  const sourceIds = [
    ...new Set(
      loaded.citations
        .map((row) => row.sourceId)
        .filter((id): id is string => !!id),
    ),
  ];
  const sources = sourceIds.length
    ? await db
        .select({
          id: knowledgeSources.id,
          status: knowledgeSources.status,
          version: knowledgeSources.version,
        })
        .from(knowledgeSources)
        .where(
          and(
            eq(knowledgeSources.ownerId, ownerId),
            inArray(knowledgeSources.id, sourceIds),
          ),
        )
    : [];
  const bySource = new Map(sources.map((row) => [row.id, row]));
  const citations = loaded.citations.map((row) =>
    citationDTO(
      row,
      row.sourceId ? (bySource.get(row.sourceId) ?? null) : null,
    ),
  );
  let textContent: string | null = null;
  let previewTruncated = false;
  if (isTextMime(loaded.version.mimeType)) {
    const stored = await getBlobStore().get(loaded.version.blobPath);
    if (stored) {
      const text = new TextDecoder().decode(stored.bytes);
      previewTruncated = text.length > PREVIEW_CHARS;
      textContent = previewTruncated ? text.slice(0, PREVIEW_CHARS) : text;
    }
  }
  const exports = await db
    .select()
    .from(artifactNotionExports)
    .where(
      and(
        eq(artifactNotionExports.ownerId, ownerId),
        eq(artifactNotionExports.artifactId, loaded.artifact.id),
      ),
    )
    .orderBy(desc(artifactNotionExports.createdAt));
  const notionExports: ArtifactNotionExportSummaryDTO[] = exports.map(
    (row) => ({
      id: row.id,
      artifactVersion: row.artifactVersion,
      title: row.title,
      parentTitle: row.parentTitle ?? "",
      status: row.status,
      ...(row.createdPageUrl?.startsWith("https://")
        ? { createdPageUrl: row.createdPageUrl }
        : {}),
      ...(row.error ? { error: row.error } : {}),
      createdAt: row.createdAt.toISOString(),
    }),
  );
  const summary: ArtifactSummaryDTO = {
    id: loaded.artifact.id,
    personaId: loaded.artifact.personaId,
    personaName: persona.name,
    personaAccent: persona.accent,
    type: loaded.artifact.type,
    origin: loaded.artifact.origin,
    title: loaded.artifact.title,
    currentVersion: loaded.artifact.currentVersion,
    mimeType: loaded.version.mimeType,
    byteSize: loaded.version.byteSize,
    citationCount: citations.length,
    hasLinkedRun: loaded.artifact.runId != null,
    ...(loaded.artifact.runId ? { runId: loaded.artifact.runId } : {}),
    createdAt: loaded.artifact.createdAt.toISOString(),
    updatedAt: loaded.artifact.updatedAt.toISOString(),
  };
  return ok({
    artifact: summary,
    version: toVersionDTO(
      loaded.version,
      counts.get(loaded.version.id) ?? citations.length,
    ),
    textContent,
    previewTruncated,
    citations,
    versions: versionRows.map((row) =>
      toVersionDTO(row, counts.get(row.id) ?? 0),
    ),
    notionExports,
  });
}

async function readUpload(
  ownerId: string,
  personaId: string,
  blobPathname: string,
  filename: string,
  contentType: string,
  size: number,
): Promise<
  | {
      ok: true;
      bytes: Uint8Array;
      mime: string;
      kind: "pdf" | "text" | "markdown";
    }
  | { ok: false; result: ActionResult<never> }
> {
  const match = ARTIFACT_UPLOAD_PATH.exec(blobPathname);
  if (!match || match[1] !== ownerId || match[2] !== personaId)
    return {
      ok: false,
      result: fail("invalid_input", "That file isn't yours."),
    };
  if (!isAllowedUpload(filename, contentType))
    return {
      ok: false,
      result: fail(
        "invalid_input",
        "Only PDF, plain text and Markdown files can be added.",
      ),
    };
  if (size > maxUploadBytes())
    return { ok: false, result: fail("limit_exceeded", tooLargeMessage()) };
  const stored = await getBlobStore().get(blobPathname);
  if (!stored)
    return {
      ok: false,
      result: fail("not_found", "The uploaded file is missing."),
    };
  if (
    stored.bytes.byteLength !== size ||
    stored.bytes.byteLength > maxUploadBytes()
  )
    return { ok: false, result: fail("limit_exceeded", tooLargeMessage()) };
  const kind =
    contentType === "application/pdf" || /\.pdf$/i.test(filename)
      ? "pdf"
      : contentType === "text/markdown" || /\.(md|markdown)$/i.test(filename)
        ? "markdown"
        : "text";
  try {
    checkUploadContent(kind, stored.bytes);
  } catch (e) {
    const message =
      e instanceof IngestError ? e.message : "This file can't be saved.";
    return { ok: false, result: fail("invalid_input", message) };
  }
  const mime =
    kind === "pdf"
      ? "application/pdf"
      : kind === "markdown"
        ? "text/markdown"
        : "text/plain";
  return { ok: true, bytes: stored.bytes, mime, kind };
}

function artifactTypeFor(kind: "pdf" | "text" | "markdown"): ArtifactType {
  if (kind === "pdf") return "pdf";
  return "markdown";
}

/** Registers a staged upload as v1, or as the next version when artifactId is set. */
export async function createArtifactFromUpload(
  db: Db,
  ownerId: string,
  input: {
    personaId: string;
    blobPathname: string;
    title: string;
    filename: string;
    contentType: string;
    size: number;
    type?: "markdown" | "pdf" | "write_tool_file";
    summary?: string;
    artifactId?: string;
  },
): Promise<ActionResult<{ artifactId: string; version: number }>> {
  const title = titleOk(input.title);
  if (!title) return fail("invalid_input", "Title must be 1–200 characters.");
  if (input.summary && input.summary.length > 500)
    return fail("invalid_input", "Summary must be 500 characters or fewer.");
  const persona = await getPersona(db, ownerId, input.personaId);
  if (!persona) return fail("not_found", "Persona not found");
  const file = await readUpload(
    ownerId,
    input.personaId,
    input.blobPathname,
    input.filename,
    input.contentType,
    input.size,
  );
  if (!file.ok) return file.result;
  const type = input.type ?? artifactTypeFor(file.kind);
  const hash = sha256(file.bytes);
  const store = getBlobStore();
  if (input.artifactId) {
    const existing = await getArtifact(db, ownerId, input.artifactId, {
      personaId: input.personaId,
    });
    if (!existing) return fail("not_found", "Artifact not found");
    const blobPath = artifactSaveBlobPath(
      ownerId,
      existing.artifact.id,
      input.filename,
    );
    await store.put(blobPath, file.bytes, file.mime);
    const appended = await appendArtifactVersion(
      db,
      ownerId,
      existing.artifact.id,
      {
        personaId: input.personaId,
        origin: "owner_upload",
        summary: input.summary ?? null,
        filename: input.filename.slice(0, 200),
        mimeType: file.mime,
        blobPath,
        byteSize: file.bytes.byteLength,
        sha256: hash,
      },
    );
    await store.del([input.blobPathname]);
    if (!appended) {
      await store.del([blobPath]);
      return fail("not_found", "Artifact not found");
    }
    return ok({
      artifactId: appended.artifact.id,
      version: appended.version.version,
    });
  }
  const capped = await capRefusal(db, ownerId, input.personaId);
  if (capped) return capped;
  const artifactId = randomUUID();
  const blobPath = artifactVersionBlobPath(
    ownerId,
    artifactId,
    1,
    input.filename,
  );
  await store.put(blobPath, file.bytes, file.mime);
  let created: Awaited<ReturnType<typeof insertArtifact>>;
  try {
    created = await insertArtifact(
      db,
      ownerId,
      {
        id: artifactId,
        personaId: input.personaId,
        type,
        origin: "upload",
        title,
        version: {
          origin: "owner_upload",
          summary: input.summary ?? null,
          filename: input.filename.slice(0, 200),
          mimeType: file.mime,
          blobPath,
          byteSize: file.bytes.byteLength,
          sha256: hash,
        },
      },
      withinCap(),
    );
  } catch (error) {
    if (!(error instanceof ArtifactLimitReached)) throw error;
    await store.del([input.blobPathname, blobPath]);
    return fail("limit_exceeded", tooManyArtifactsMessage());
  }
  await store.del([input.blobPathname]);
  if (!created) {
    await store.del([blobPath]);
    return fail("not_found", "Persona not found");
  }
  return ok({ artifactId: created.artifact.id, version: 1 });
}

async function textRateRefusal(
  db: Db,
  ownerId: string,
): Promise<ActionResult<never> | null> {
  const limited = await consumeRateLimit(db, ownerId, "artifact_upload");
  return limited.ok
    ? null
    : fail(
        "rate_limited",
        rateLimitMessage("artifact_upload", limited.retryAfterSeconds),
      );
}

/** Owner note: a new Markdown artifact, optionally citing one of the persona's sources. */
export async function createOwnerMarkdown(
  db: Db,
  ownerId: string,
  input: {
    personaId: string;
    title: string;
    content: string;
    sourceId?: string;
  },
): Promise<ActionResult<{ artifactId: string; version: number }>> {
  const title = titleOk(input.title);
  if (!title) return fail("invalid_input", "Title must be 1–200 characters.");
  const bytes = new TextEncoder().encode(input.content);
  if (bytes.byteLength < 1 || bytes.byteLength > MAX_TEXT_BYTES)
    return fail("invalid_input", "The note must be between 1 byte and 200 KB.");
  const persona = await getPersona(db, ownerId, input.personaId);
  if (!persona) return fail("not_found", "Persona not found");
  const capped = await capRefusal(db, ownerId, input.personaId);
  if (capped) return capped;
  const limited = await textRateRefusal(db, ownerId);
  if (limited) return limited;
  let citations: {
    n: string;
    kind: "passage";
    sourceId: string;
    sourceVersion: number;
    sourceTitle: string;
    sourceKind: string;
    location: string;
    passage: string;
    contextBefore: string;
    contextAfter: string;
  }[] = [];
  if (input.sourceId) {
    const [source] = await db
      .select()
      .from(knowledgeSources)
      .where(
        and(
          eq(knowledgeSources.ownerId, ownerId),
          eq(knowledgeSources.id, input.sourceId),
          eq(knowledgeSources.personaId, input.personaId),
        ),
      );
    if (!source || source.status === "deleted")
      return fail("not_found", "Knowledge source not found");
    const [chunk] = await db
      .select()
      .from(knowledgeChunks)
      .where(
        and(
          eq(knowledgeChunks.ownerId, ownerId),
          eq(knowledgeChunks.sourceId, source.id),
          eq(knowledgeChunks.sourceVersion, source.version),
        ),
      )
      .orderBy(asc(knowledgeChunks.ordinal))
      .limit(1);
    if (!chunk)
      return fail("invalid_input", "That source has no passage to cite yet.");
    citations = [
      {
        n: "1",
        kind: "passage",
        sourceId: source.id,
        sourceVersion: source.version,
        sourceTitle: source.title,
        sourceKind: source.kind,
        location: chunk.location,
        passage: chunk.text,
        contextBefore: "",
        contextAfter: "",
      },
    ];
  }
  const artifactId = randomUUID();
  const filename = "note.md";
  const blobPath = artifactVersionBlobPath(ownerId, artifactId, 1, filename);
  await getBlobStore().put(blobPath, bytes, "text/markdown");
  let created: Awaited<ReturnType<typeof insertArtifact>>;
  try {
    created = await insertArtifact(
      db,
      ownerId,
      {
        id: artifactId,
        personaId: input.personaId,
        type: "markdown",
        origin: "owner_edit" satisfies ArtifactOrigin,
        title,
        version: {
          origin: "owner_edit",
          filename,
          mimeType: "text/markdown",
          blobPath,
          byteSize: bytes.byteLength,
          sha256: sha256(bytes),
          citations,
        },
      },
      withinCap(),
    );
  } catch (error) {
    if (!(error instanceof ArtifactLimitReached)) throw error;
    await getBlobStore().del([blobPath]);
    return fail("limit_exceeded", tooManyArtifactsMessage());
  }
  if (!created) {
    await getBlobStore().del([blobPath]);
    return fail("not_found", "Persona not found");
  }
  return ok({ artifactId: created.artifact.id, version: 1 });
}

/** In-app edit: immutable vN+1. Never rewrites an older version. */
export async function createArtifactTextVersion(
  db: Db,
  ownerId: string,
  input: {
    artifactId: string;
    content: string;
    title?: string;
    summary?: string;
  },
): Promise<ActionResult<{ artifactId: string; version: number }>> {
  if (input.summary && input.summary.length > 500)
    return fail("invalid_input", "Summary must be 500 characters or fewer.");
  const existing = await getArtifact(db, ownerId, input.artifactId);
  if (!existing) return fail("not_found", "Artifact not found");
  if (!isTextMime(existing.version.mimeType))
    return fail("invalid_input", "Only Markdown and plain text can be edited.");
  const title = input.title == null ? null : titleOk(input.title);
  if (input.title != null && !title)
    return fail("invalid_input", "Title must be 1–200 characters.");
  const bytes = new TextEncoder().encode(input.content);
  if (bytes.byteLength < 1 || bytes.byteLength > MAX_TEXT_BYTES)
    return fail("invalid_input", "The note must be between 1 byte and 200 KB.");
  const limited = await textRateRefusal(db, ownerId);
  if (limited) return limited;
  const filename = existing.version.filename;
  const mime = isTextMime(existing.version.mimeType)
    ? existing.version.mimeType.split(";")[0]!
    : "text/plain";
  const blobPath = artifactSaveBlobPath(
    ownerId,
    existing.artifact.id,
    filename,
  );
  await getBlobStore().put(blobPath, bytes, mime);
  if (title && title !== existing.artifact.title) {
    await db
      .update(artifacts)
      .set({ title, updatedAt: new Date() })
      .where(
        and(
          eq(artifacts.ownerId, ownerId),
          eq(artifacts.id, existing.artifact.id),
        ),
      );
  }
  const appended = await appendArtifactVersion(
    db,
    ownerId,
    existing.artifact.id,
    {
      origin: "owner_edit",
      summary: input.summary ?? null,
      filename,
      mimeType: mime,
      blobPath,
      byteSize: bytes.byteLength,
      sha256: sha256(bytes),
    },
  );
  if (!appended) {
    await getBlobStore().del([blobPath]);
    return fail("not_found", "Artifact not found");
  }
  return ok({
    artifactId: appended.artifact.id,
    version: appended.version.version,
  });
}

async function versionText(
  row: ArtifactVersionRow,
): Promise<{ text: string } | { binary: true }> {
  if (!isTextMime(row.mimeType)) return { binary: true };
  const stored = await getBlobStore().get(row.blobPath);
  if (!stored) return { text: "" };
  return { text: new TextDecoder().decode(stored.bytes) };
}

export async function compareArtifactVersions(
  db: Db,
  ownerId: string,
  input: { artifactId: string; leftVersion: number; rightVersion: number },
): Promise<ActionResult<ArtifactVersionDiffDTO>> {
  const left = await getArtifact(db, ownerId, input.artifactId, {
    version: input.leftVersion,
  });
  const right = await getArtifact(db, ownerId, input.artifactId, {
    version: input.rightVersion,
  });
  if (!left || !right) return fail("not_found", "Artifact version not found");
  const counts = await citationCounts(db, ownerId, [
    left.version.id,
    right.version.id,
  ]);
  const leftDto = toVersionDTO(left.version, counts.get(left.version.id) ?? 0);
  const rightDto = toVersionDTO(
    right.version,
    counts.get(right.version.id) ?? 0,
  );
  const leftBody = await versionText(left.version);
  const rightBody = await versionText(right.version);
  if ("binary" in leftBody || "binary" in rightBody)
    return ok({
      artifactId: input.artifactId,
      left: leftDto,
      right: rightDto,
      mode: "binary",
    });
  const diff = computeLineDiff(leftBody.text, rightBody.text);
  return ok({
    artifactId: input.artifactId,
    left: leftDto,
    right: rightDto,
    mode: "text",
    lines: diff.lines,
    truncated: diff.tooLargeToDiff,
  });
}

/** Copies an older version's bytes and citations into vN+1. */
export async function restoreArtifactVersion(
  db: Db,
  ownerId: string,
  input: { artifactId: string; version: number; summary?: string },
): Promise<ActionResult<{ artifactId: string; version: number }>> {
  if (input.summary && input.summary.length > 500)
    return fail("invalid_input", "Summary must be 500 characters or fewer.");
  const source = await getArtifact(db, ownerId, input.artifactId, {
    version: input.version,
  });
  if (!source) return fail("not_found", "Artifact version not found");
  const stored = await getBlobStore().get(source.version.blobPath);
  if (!stored) return fail("not_found", "That version's file is missing.");
  const blobPath = artifactSaveBlobPath(
    ownerId,
    source.artifact.id,
    source.version.filename,
  );
  await getBlobStore().put(blobPath, stored.bytes, source.version.mimeType);
  const appended = await appendArtifactVersion(
    db,
    ownerId,
    source.artifact.id,
    {
      origin: "restore",
      summary: input.summary ?? `Restored from v${input.version}`,
      filename: source.version.filename,
      mimeType: source.version.mimeType,
      blobPath,
      byteSize: stored.bytes.byteLength,
      sha256: sha256(stored.bytes),
      citations: source.citations.map((row) => ({
        n: row.n,
        kind: row.kind,
        sourceId: row.sourceId,
        sourceVersion: row.sourceVersion,
        toolCallId: row.toolCallId,
        sourceTitle: row.sourceTitle,
        sourceKind: row.sourceKind,
        sourceLink: row.sourceLink,
        location: row.location,
        passage: row.passage,
        contextBefore: row.contextBefore,
        contextAfter: row.contextAfter,
      })),
    },
  );
  if (!appended) {
    await getBlobStore().del([blobPath]);
    return fail("not_found", "Artifact not found");
  }
  return ok({
    artifactId: appended.artifact.id,
    version: appended.version.version,
  });
}

class MissingArtifact extends Error {}

export async function deleteArtifact(
  db: Db,
  ownerId: string,
  input: { artifactId: string; confirm?: boolean },
): Promise<ActionResult<{ artifactId: string }>> {
  if (input.confirm !== true)
    return fail("invalid_input", "Confirm deletion to remove this artifact.");
  try {
    await db.transaction(async (tx) => {
      const q = tx as unknown as Db;
      // #42: lock the artifact before collecting its files. A version, proposal or export
      // being saved holds this row (FOR UPDATE, or the key share its foreign key takes),
      // so the delete waits for it and then sees its file. A version saved after the delete
      // finds no artifact, and its caller removes the file it stored. READ COMMITTED, so
      // the reads after the wait see what was committed meanwhile (account/isolation.ts).
      const [row] = await q
        .select({ id: artifacts.id })
        .from(artifacts)
        .where(
          and(
            eq(artifacts.ownerId, ownerId),
            eq(artifacts.id, input.artifactId),
          ),
        )
        .for("update");
      if (!row) throw new MissingArtifact();
      const paths = await collectArtifactBlobPaths(
        q,
        ownerId,
        input.artifactId,
      );
      if (paths.length)
        await q
          .insert(pendingFileDeletions)
          .values(paths.map((path) => ({ path, ownerId })))
          .onConflictDoNothing();
      await q
        .delete(artifacts)
        .where(
          and(
            eq(artifacts.ownerId, ownerId),
            eq(artifacts.id, input.artifactId),
          ),
        );
    }, READ_COMMITTED);
  } catch (e) {
    if (e instanceof MissingArtifact)
      return fail("not_found", "Artifact not found");
    throw e;
  }
  await drainPendingFileDeletions(db, ownerId);
  return ok({ artifactId: input.artifactId });
}

/** Bytes and headers for one version download. */
export async function readArtifactDownload(
  db: Db,
  ownerId: string,
  artifactId: string,
  version: number,
  includeSources: boolean,
): Promise<{
  body: Uint8Array;
  mimeType: string;
  filename: string;
} | null> {
  const loaded = await getArtifact(db, ownerId, artifactId, { version });
  if (!loaded) return null;
  const stored = await getBlobStore().get(loaded.version.blobPath);
  if (!stored) return null;
  let body = stored.bytes;
  if (
    includeSources &&
    isTextMime(loaded.version.mimeType) &&
    loaded.citations.length
  ) {
    const section = buildSourcesSection(
      loaded.citations.map((row) => ({
        n: row.n,
        sourceTitle: row.sourceTitle,
        location: row.location,
        link: row.sourceLink ?? undefined,
      })),
    );
    if (section) {
      const text = `${new TextDecoder().decode(body)}\n\n${section}\n`;
      body = new TextEncoder().encode(text);
    }
  }
  return {
    body,
    mimeType: safeDownloadType(loaded.version.mimeType),
    filename: loaded.version.filename,
  };
}

class ProposalDone extends Error {
  constructor(
    readonly result: ActionResult<{
      proposalId: string;
      status: "approved" | "declined";
      artifactId?: string;
      version?: number;
    }>,
  ) {
    super("proposal decided");
  }
}

/**
 * The owner's decision on a persona artifact proposal (011 C-11). Approving verifies
 * the stored bytes and creates v1 or vN+1 once. A second decision does not write again.
 * Off while ARTIFACT_PROPOSALS_REVIEWED is false.
 */
export async function decideArtifactProposal(
  db: Db,
  ownerId: string,
  input: { proposalId: string; decision: "approve" | "decline" },
): Promise<
  ActionResult<{
    proposalId: string;
    status: "approved" | "declined";
    artifactId?: string;
    version?: number;
  }>
> {
  if (!ARTIFACT_PROPOSALS_REVIEWED)
    return fail(
      "forbidden",
      "Artifact proposals stay off until they are reviewed.",
    );
  try {
    return await db.transaction(async (tx) => {
      const q = tx as unknown as Db;
      const [proposal] = await q
        .select()
        .from(artifactProposals)
        .where(
          and(
            eq(artifactProposals.ownerId, ownerId),
            eq(artifactProposals.id, input.proposalId),
          ),
        )
        .for("update");
      if (!proposal) return fail("not_found", "Proposal not found");
      if (proposal.status !== "proposed")
        return fail("conflict", "This proposal was already decided.");
      if (input.decision === "decline") {
        await q
          .update(artifactProposals)
          .set({ status: "declined", decidedAt: new Date() })
          .where(eq(artifactProposals.id, proposal.id));
        return ok({ proposalId: proposal.id, status: "declined" as const });
      }
      const stored = await getBlobStore().get(proposal.contentBlobPath);
      const bytes = stored?.bytes;
      if (!bytes || sha256(bytes) !== proposal.contentHash)
        return fail(
          "invalid_input",
          "The proposed text no longer matches what was shown.",
        );
      let artifactId = proposal.targetArtifactId;
      let versionNo = 1;
      if (proposal.action === "revise") {
        const [current] = await q
          .select()
          .from(artifacts)
          .where(
            and(
              eq(artifacts.ownerId, ownerId),
              eq(artifacts.id, proposal.targetArtifactId!),
            ),
          )
          .for("update");
        if (!current || current.currentVersion !== proposal.baseVersion)
          return fail(
            "conflict",
            "This artifact changed. Propose the revision again.",
          );
        artifactId = current.id;
        versionNo = current.currentVersion + 1;
      } else {
        artifactId = randomUUID();
      }
      const filename = "note.md";
      const blobPath = artifactVersionBlobPath(
        ownerId,
        artifactId!,
        versionNo,
        filename,
      );
      await getBlobStore().put(blobPath, bytes, "text/markdown");
      const citations = (
        (proposal.citationsSnapshot ?? []) as ArtifactCitationSnapshot[]
      ).map((citation) => ({
        n: citation.n,
        kind: citation.kind,
        sourceId: citation.sourceId ?? null,
        sourceVersion: citation.sourceVersion ?? null,
        toolCallId: null,
        sourceTitle: citation.sourceTitle,
        sourceKind: citation.sourceKind,
        location: citation.location ?? "",
        passage: citation.passage,
        contextBefore: (citation.contextBefore ?? "").slice(0, 600),
        contextAfter: (citation.contextAfter ?? "").slice(0, 600),
      }));
      const saved =
        proposal.action === "create"
          ? await insertArtifact(q, ownerId, {
              id: artifactId!,
              personaId: proposal.personaId,
              type: proposal.type,
              origin: "chat",
              title: proposal.title,
              version: {
                origin: "persona_proposal",
                summary: proposal.summary,
                filename,
                mimeType: "text/markdown",
                blobPath,
                byteSize: bytes.byteLength,
                sha256: proposal.contentHash,
                citations,
              },
            })
          : await appendArtifactVersion(q, ownerId, artifactId!, {
              origin: "persona_proposal",
              summary: proposal.summary,
              filename,
              mimeType: "text/markdown",
              blobPath,
              byteSize: bytes.byteLength,
              sha256: proposal.contentHash,
              citations,
            });
      if (!saved)
        throw new ProposalDone(fail("not_found", "Artifact not found"));
      const claimed = await q
        .update(artifactProposals)
        .set({
          status: "approved",
          decidedAt: new Date(),
          createdArtifactId: artifactId,
          createdVersion: versionNo,
        })
        .where(
          and(
            eq(artifactProposals.id, proposal.id),
            eq(artifactProposals.status, "proposed"),
          ),
        )
        .returning({ id: artifactProposals.id });
      if (!claimed.length)
        throw new ProposalDone(
          fail("conflict", "This proposal was already decided."),
        );
      return ok({
        proposalId: proposal.id,
        status: "approved" as const,
        artifactId: artifactId!,
        version: versionNo,
      });
    });
  } catch (error) {
    if (error instanceof ProposalDone) return error.result;
    throw error;
  }
}

function clipTitle(value: string, fallback: string): string {
  const trimmed = value.trim().replace(/\s+/g, " ").slice(0, 200).trim();
  return titleOk(trimmed) ?? fallback;
}

function messageText(parts: unknown[]): string {
  return parts
    .map((part) => {
      if (!part || typeof part !== "object") return "";
      const text = (part as { type?: unknown; text?: unknown }).text;
      const type = (part as { type?: unknown }).type;
      return type === "text" && typeof text === "string" ? text : "";
    })
    .join("");
}

function isUniqueViolation(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    if ((current as { code?: string }).code === "23505") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

async function putTextArtifact(
  db: Db,
  ownerId: string,
  input: {
    id?: string;
    personaId: string;
    type: ArtifactType;
    origin: ArtifactOrigin;
    title: string;
    runId?: string | null;
    originRef?: string | null;
    filename: string;
    versionOrigin: NewArtifactVersionOrigin;
    summary?: string | null;
    content: string;
    citations?: NewArtifactCitation[];
  },
): Promise<ActionResult<{ artifactId: string; version: number }>> {
  const title = titleOk(input.title);
  if (!title) return fail("invalid_input", "Title must be 1–200 characters.");
  const bytes = new TextEncoder().encode(input.content);
  if (bytes.byteLength < 1 || bytes.byteLength > MAX_TEXT_BYTES)
    return fail("invalid_input", "The note must be between 1 byte and 200 KB.");
  const artifactId = input.id ?? randomUUID();
  const blobPath = artifactVersionBlobPath(
    ownerId,
    artifactId,
    1,
    input.filename,
  );
  await getBlobStore().put(blobPath, bytes, "text/markdown");
  try {
    const created = await insertArtifact(
      db,
      ownerId,
      {
        id: artifactId,
        personaId: input.personaId,
        type: input.type,
        origin: input.origin,
        title,
        runId: input.runId,
        originRef: input.originRef,
        version: {
          origin: input.versionOrigin,
          summary: input.summary ?? null,
          filename: input.filename,
          mimeType: "text/markdown",
          blobPath,
          byteSize: bytes.byteLength,
          sha256: sha256(bytes),
          citations: input.citations,
        },
      },
      withinCap(),
    );
    if (!created) {
      await getBlobStore().del([blobPath]);
      return fail("not_found", "That artifact isn't available.");
    }
    return ok({ artifactId: created.artifact.id, version: 1 });
  } catch (error) {
    await getBlobStore().del([blobPath]);
    if (error instanceof ArtifactLimitReached)
      return fail("limit_exceeded", tooManyArtifactsMessage());
    if (isUniqueViolation(error))
      return fail("conflict", "That artifact was already saved.");
    throw error;
  }
}

type NewArtifactVersionOrigin = NonNullable<
  Parameters<typeof insertArtifact>[2]["version"]["origin"]
>;

/**
 * 008 hook (011 FR-013): store an accepted chapter as an artifact, or append the next
 * immutable version. Skill-run columns stay unset.
 */
export async function createArtifactVersion(
  db: Db,
  ownerId: string,
  input: {
    personaId: string;
    artifactId?: string;
    type: ArtifactType;
    origin: ArtifactOrigin;
    originRef?: string | null;
    title: string;
    content: string;
    versionOrigin: NewArtifactVersionOrigin;
    summary?: string;
    citations?: NewArtifactCitation[];
  },
): Promise<ActionResult<{ artifactId: string; version: number }>> {
  if (input.artifactId) {
    const existing = await getArtifact(db, ownerId, input.artifactId);
    if (!existing || existing.artifact.personaId !== input.personaId)
      return fail("not_found", "Artifact not found");
    const bytes = new TextEncoder().encode(input.content);
    if (bytes.byteLength < 1 || bytes.byteLength > MAX_TEXT_BYTES)
      return fail(
        "invalid_input",
        "The note must be between 1 byte and 200 KB.",
      );
    const limited = await textRateRefusal(db, ownerId);
    if (limited) return limited;
    const filename = existing.version.filename;
    const blobPath = artifactSaveBlobPath(
      ownerId,
      existing.artifact.id,
      filename,
    );
    await getBlobStore().put(blobPath, bytes, "text/markdown");
    const appended = await appendArtifactVersion(
      db,
      ownerId,
      existing.artifact.id,
      {
        origin: input.versionOrigin,
        summary: input.summary ?? null,
        filename,
        mimeType: "text/markdown",
        blobPath,
        byteSize: bytes.byteLength,
        sha256: sha256(bytes),
        citations: input.citations,
      },
    );
    if (!appended) {
      await getBlobStore().del([blobPath]);
      return fail("not_found", "Artifact not found");
    }
    return ok({
      artifactId: appended.artifact.id,
      version: appended.version.version,
    });
  }
  const persona = await getPersona(db, ownerId, input.personaId);
  if (!persona) return fail("not_found", "Persona not found");
  const capped = await capRefusal(db, ownerId, input.personaId);
  if (capped) return capped;
  const limited = await textRateRefusal(db, ownerId);
  if (limited) return limited;
  const saved = await putTextArtifact(db, ownerId, {
    personaId: input.personaId,
    type: input.type,
    origin: input.origin,
    title: input.title,
    originRef: input.originRef,
    filename: "chapter.md",
    versionOrigin: input.versionOrigin,
    summary: input.summary,
    content: input.content,
    citations: input.citations,
  });
  if (!saved.ok && saved.error.code === "not_found")
    return fail("not_found", "Persona not found");
  return saved;
}

/** Snapshot a finished 007 brief. A second save opens the same artifact. */
export async function saveResearchBriefAsArtifact(
  db: Db,
  ownerId: string,
  input: { runId: string },
): Promise<
  ActionResult<{ artifactId: string; version: number; alreadyLinked: boolean }>
> {
  const [run] = await db
    .select()
    .from(runs)
    .where(and(eq(runs.ownerId, ownerId), eq(runs.id, input.runId)));
  if (!run || run.kind !== "research" || !run.personaId)
    return fail("not_found", "Research run not found");
  const [linked] = await db
    .select()
    .from(artifacts)
    .where(
      and(eq(artifacts.ownerId, ownerId), eq(artifacts.runId, input.runId)),
    );
  if (linked)
    return ok({
      artifactId: linked.id,
      version: linked.currentVersion,
      alreadyLinked: true,
    });
  const [research] = await db
    .select()
    .from(researchRuns)
    .where(
      and(
        eq(researchRuns.ownerId, ownerId),
        eq(researchRuns.runId, input.runId),
      ),
    );
  const [brief] = await db
    .select()
    .from(researchBriefs)
    .where(
      and(
        eq(researchBriefs.ownerId, ownerId),
        eq(researchBriefs.runId, input.runId),
      ),
    );
  if (!research || !brief)
    return fail("not_found", "This run has no brief to save.");
  const cited = await db
    .select()
    .from(researchCitations)
    .where(
      and(
        eq(researchCitations.ownerId, ownerId),
        eq(researchCitations.runId, input.runId),
      ),
    );
  const capped = await capRefusal(db, ownerId, run.personaId);
  if (capped) return capped;
  const limited = await textRateRefusal(db, ownerId);
  if (limited) return limited;
  const saved = await putTextArtifact(db, ownerId, {
    personaId: run.personaId,
    type: "research_brief",
    origin: "research_run",
    title: clipTitle(research.question, "Research brief"),
    runId: input.runId,
    filename: "brief.md",
    versionOrigin: "research_brief",
    content: `# ${research.question.trim()}\n\n${brief.text}`,
    citations: cited.map((citation) => ({
      n: citation.n,
      kind: "passage" as const,
      sourceTitle: citation.sourceTitle,
      sourceKind: "web",
      sourceLink: citation.url,
      location: citation.location,
      passage: citation.passage,
      contextBefore: citation.contextBefore.slice(0, 600),
      contextAfter: citation.contextAfter.slice(0, 600),
    })),
  });
  if (!saved.ok) {
    if (saved.error.code === "conflict") {
      const [again] = await db
        .select()
        .from(artifacts)
        .where(
          and(eq(artifacts.ownerId, ownerId), eq(artifacts.runId, input.runId)),
        );
      if (again)
        return ok({
          artifactId: again.id,
          version: again.currentVersion,
          alreadyLinked: true,
        });
    }
    return saved.error.code === "not_found"
      ? fail("not_found", "Research run not found")
      : saved;
  }
  return ok({ ...saved.data, alreadyLinked: false });
}

/** Snapshot one assistant reply and the citations stored for it. */
export async function saveReplyAsArtifact(
  db: Db,
  ownerId: string,
  input: { personaId: string; messageId: string; title?: string },
): Promise<ActionResult<{ artifactId: string; version: number }>> {
  const persona = await getPersona(db, ownerId, input.personaId);
  if (!persona) return fail("not_found", "Persona not found");
  const [message] = await db
    .select()
    .from(messages)
    .where(
      and(eq(messages.ownerId, ownerId), eq(messages.id, input.messageId)),
    );
  if (!message || message.role !== "assistant")
    return fail("not_found", "That reply isn't available.");
  const [conversation] = await db
    .select()
    .from(conversations)
    .where(
      and(
        eq(conversations.ownerId, ownerId),
        eq(conversations.id, message.conversationId),
      ),
    );
  if (!conversation) return fail("not_found", "That reply isn't available.");
  // Direct chat: the conversation belongs to the persona. A room reply belongs to
  // the room; it can be saved when this persona wrote it (#19 c).
  if (conversation.kind === "direct") {
    if (conversation.personaId !== input.personaId)
      return fail("not_found", "That reply isn't available.");
  } else if (conversation.kind === "room") {
    if (message.authorPersonaId !== input.personaId)
      return fail("not_found", "That reply isn't available.");
  } else return fail("not_found", "That reply isn't available.");
  const content = messageText(message.parts);
  if (!content.trim())
    return fail("invalid_input", "That reply has no text to save.");
  const title = input.title == null ? null : titleOk(input.title);
  if (input.title != null && !title)
    return fail("invalid_input", "Title must be 1–200 characters.");
  const cited = await db
    .select()
    .from(citations)
    .where(
      and(eq(citations.ownerId, ownerId), eq(citations.messageId, message.id)),
    );
  const capped = await capRefusal(db, ownerId, input.personaId);
  if (capped) return capped;
  const limited = await textRateRefusal(db, ownerId);
  if (limited) return limited;
  const saved = await putTextArtifact(db, ownerId, {
    personaId: input.personaId,
    type: "markdown",
    origin: "chat",
    title: title ?? clipTitle(content, "Reply"),
    originRef: message.id,
    filename: "reply.md",
    versionOrigin: "owner_save",
    content,
    citations: cited.map((citation) => ({
      n: citation.n,
      kind: citation.kind,
      sourceId: citation.sourceId,
      sourceVersion: citation.sourceVersion,
      toolCallId: citation.toolCallId,
      sourceTitle: citation.sourceTitle,
      sourceKind: citation.sourceKind,
      location: citation.location,
      passage: citation.passage,
      contextBefore: (citation.contextBefore ?? "").slice(0, 600),
      contextAfter: (citation.contextAfter ?? "").slice(0, 600),
    })),
  });
  return saved.ok ? ok({ ...saved.data, version: 1 as const }) : saved;
}
