import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Private file storage (research R4). On Vercel the Blob SDK authenticates with OIDC
 * (BLOB_STORE_ID + VERCEL_OIDC_TOKEN) or falls back to BLOB_READ_WRITE_TOKEN.
 * Without either, outside production, files live under BLOB_LOCAL_DIR (default .blob-local/).
 */
export type BlobStore = {
  mode: "vercel" | "local" | "memory";
  put(
    pathname: string,
    body: Uint8Array | string,
    contentType: string,
  ): Promise<void>;
  get(
    pathname: string,
  ): Promise<{ bytes: Uint8Array; contentType: string } | null>;
  del(pathnames: string[]): Promise<void>;
};

export const ALLOWED_UPLOAD_TYPES = [
  "application/pdf",
  "text/plain",
  "text/markdown",
];

export const UPLOAD_EXTENSION = /\.(md|markdown|txt|pdf)$/i;

/** Message for a refused file type (009 contracts/security-checks.md). */
export const UNSUPPORTED_TYPE_MESSAGE =
  "Only PDF, plain text and Markdown files can be added.";

/**
 * Upload type rule (009 FR-020, threat-model U1). The extension must be allowed. The
 * declared type must be allowed too, except that browsers often send no type (or a
 * generic one) for Markdown, so an empty or `application/octet-stream` type is accepted
 * and the file's bytes are checked in ingestion before anything is indexed.
 */
export function isAllowedUpload(name: string, type: string): boolean {
  if (!UPLOAD_EXTENSION.test(name)) return false;
  return (
    ALLOWED_UPLOAD_TYPES.includes(type) ||
    type === "" ||
    type === "application/octet-stream"
  );
}

export function tooLargeMessage(env = process.env): string {
  return `This file is larger than ${Math.round(maxUploadBytes(env) / (1024 * 1024))} MB.`;
}

/** Sources per persona (009 FR-020, threat-model U3). */
export function maxSourcesPerPersona(env = process.env): number {
  const n = Number(env.KNOWLEDGE_MAX_SOURCES_PER_PERSONA);
  return Number.isInteger(n) && n > 0 ? n : 200;
}

export function tooManySourcesMessage(env = process.env): string {
  return `This persona already has ${maxSourcesPerPersona(env)} sources. Remove one to add another.`;
}

/** Artifacts per persona (011 FR-016). Optional; default 200. */
export function maxArtifactsPerPersona(env = process.env): number {
  const n = Number(env.ARTIFACT_MAX_PER_PERSONA);
  return Number.isInteger(n) && n > 0 ? n : 200;
}

export function tooManyArtifactsMessage(env = process.env): string {
  return `This persona already has ${maxArtifactsPerPersona(env)} artifacts. Remove one to add another.`;
}

export function maxUploadBytes(env = process.env): number {
  const mb = Number(env.KNOWLEDGE_MAX_FILE_MB);
  return (Number.isFinite(mb) && mb > 0 ? mb : 20) * 1024 * 1024;
}

export function blobMode(env = process.env): "vercel" | "local" {
  if (env.BLOB_STORE_ID?.trim() || env.BLOB_READ_WRITE_TOKEN?.trim())
    return "vercel";
  if (env.VERCEL_ENV === "production")
    throw new Error(
      "Blob storage is not configured (BLOB_STORE_ID or BLOB_READ_WRITE_TOKEN)",
    );
  return "local";
}

/**
 * Presigned uploads are signed with the store's webhook public key, which a private store
 * connected from the Vercel dashboard adds as BLOB_WEBHOOK_PUBLIC_KEY. A store connected
 * another way (for example `vercel blob create-store`) may lack it. Null when uploads
 * are set up, or when Blob isn't used (local files).
 */
export function blobUploadSetupError(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const usesBlob = !!(
    env.BLOB_STORE_ID?.trim() || env.BLOB_READ_WRITE_TOKEN?.trim()
  );
  if (!usesBlob || env.BLOB_WEBHOOK_PUBLIC_KEY?.trim()) return null;
  return "File uploads aren't set up: BLOB_WEBHOOK_PUBLIC_KEY is missing. Connect a private Blob store from the project's Storage tab in Vercel, then redeploy.";
}

export function safeName(name: string): string {
  return (
    name
      .normalize("NFKD")
      .replace(/[^\w.\-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^[-.]+/, "")
      .slice(-120) || "file"
  );
}

/** artifacts/{ownerId}/{artifactId}/v{version}-{safeName} (011). */
export function artifactVersionBlobPath(
  ownerId: string,
  artifactId: string,
  version: number,
  filename: string,
) {
  return `artifacts/${ownerId}/${artifactId}/v${version}-${safeName(filename)}`;
}

/**
 * artifacts/{ownerId}/{artifactId}/{saveId}-{safeName}: the file of a version added to an
 * existing artifact (#49). Its number is only settled once the artifact is locked, after
 * the file is stored, so the path has its own id rather than a guessed number, and saves
 * made at once can't write the same file.
 */
export function artifactSaveBlobPath(
  ownerId: string,
  artifactId: string,
  filename: string,
) {
  return `artifacts/${ownerId}/${artifactId}/${randomUUID()}-${safeName(filename)}`;
}

/** artifact-proposals/{ownerId}/{proposalId}.txt (011). */
export function artifactProposalBlobPath(ownerId: string, proposalId: string) {
  return `artifact-proposals/${ownerId}/${proposalId}.txt`;
}

/** notion-exports/{ownerId}/{exportId}.md (011). */
export function artifactNotionExportBlobPath(
  ownerId: string,
  exportId: string,
) {
  return `notion-exports/${ownerId}/${exportId}.md`;
}

/** knowledge/{ownerId}/{personaId}/{uuid}-{safeName} */
export const UPLOAD_PATH =
  /^knowledge\/([^/]+)\/([^/]+)\/[0-9a-f-]{36}-[\w.\-]+$/;

/** Staging upload: artifacts/{ownerId}/{personaId}/{uuid}-{safeName} (011). */
export const ARTIFACT_UPLOAD_PATH =
  /^artifacts\/([^/]+)\/([^/]+)\/[0-9a-f-]{36}-[\w.\-]+$/;

export function snapshotPath(
  ownerId: string,
  personaId: string,
  sourceId: string,
  version: number,
) {
  return `snapshots/${ownerId}/${personaId}/${sourceId}/v${version}.txt`;
}

const vercelStore: BlobStore = {
  mode: "vercel",
  async put(pathname, body, contentType) {
    const { put } = await import("@vercel/blob");
    await put(pathname, Buffer.from(body), {
      access: "private",
      contentType,
      addRandomSuffix: false,
      allowOverwrite: true,
    });
  },
  async get(pathname) {
    const { get } = await import("@vercel/blob");
    const r = await get(pathname, { access: "private", useCache: false });
    if (!r || !r.stream) return null;
    const bytes = new Uint8Array(await new Response(r.stream).arrayBuffer());
    return {
      bytes,
      contentType: r.blob?.contentType ?? "application/octet-stream",
    };
  },
  async del(pathnames) {
    if (!pathnames.length) return;
    const { del } = await import("@vercel/blob");
    await del(pathnames);
  },
};

function localStore(
  root = process.env.BLOB_LOCAL_DIR ?? ".blob-local",
): BlobStore {
  const resolve = (p: string) => {
    const full = path.resolve(/* turbopackIgnore: true */ root, p);
    if (
      !full.startsWith(
        path.resolve(/* turbopackIgnore: true */ root) + path.sep,
      )
    )
      throw new Error("bad blob path");
    return full;
  };
  return {
    mode: "local",
    async put(pathname, body, contentType) {
      const full = resolve(pathname);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, body);
      await writeFile(`${full}.type`, contentType);
    },
    async get(pathname) {
      try {
        const full = resolve(pathname);
        const bytes = new Uint8Array(await readFile(full));
        const contentType = await readFile(`${full}.type`, "utf8").catch(
          () => "application/octet-stream",
        );
        return { bytes, contentType };
      } catch {
        return null;
      }
    },
    async del(pathnames) {
      for (const p of pathnames) {
        await rm(resolve(p), { force: true });
        await rm(`${resolve(p)}.type`, { force: true });
      }
    },
  };
}

export function memoryBlobStore(): BlobStore & {
  files: Map<string, { bytes: Uint8Array; contentType: string }>;
} {
  const files = new Map<string, { bytes: Uint8Array; contentType: string }>();
  return {
    mode: "memory",
    files,
    async put(p, body, contentType) {
      files.set(p, {
        bytes: typeof body === "string" ? new TextEncoder().encode(body) : body,
        contentType,
      });
    },
    async get(p) {
      return files.get(p) ?? null;
    },
    async del(ps) {
      ps.forEach((p) => files.delete(p));
    },
  };
}

const g = globalThis as unknown as { __personaBlob?: BlobStore };

export function getBlobStore(): BlobStore {
  if (!g.__personaBlob)
    g.__personaBlob = blobMode() === "vercel" ? vercelStore : localStore();
  return g.__personaBlob;
}

export function setBlobStoreForTests(store: BlobStore | undefined) {
  g.__personaBlob = store;
}

/** 007 research snapshots: research/{ownerId}/{personaId}/{runId}/{pageId}.txt (private). */
export function researchSnapshotPath(
  ownerId: string,
  personaId: string,
  runId: string,
  pageId: string,
) {
  return `research/${ownerId}/${personaId}/${runId}/${pageId}.txt`;
}

/** Stores a captured page's text, refusing more than the 001 file limit. */
export async function putResearchSnapshot(
  pathname: string,
  text: string,
): Promise<{ bytes: number }> {
  const body = new TextEncoder().encode(text);
  if (body.byteLength > maxUploadBytes())
    throw new Error("research snapshot too large");
  await getBlobStore().put(pathname, body, "text/plain; charset=utf-8");
  return { bytes: body.byteLength };
}

export async function getResearchSnapshot(
  pathname: string,
): Promise<string | null> {
  const r = await getBlobStore().get(pathname);
  return r ? new TextDecoder().decode(r.bytes) : null;
}

/** Deletes a run's snapshots (paths come from its research_pages rows). */
export async function deleteResearchSnapshots(pathnames: string[]) {
  const own = pathnames.filter((p) => p.startsWith("research/"));
  if (own.length) await getBlobStore().del(own);
}
