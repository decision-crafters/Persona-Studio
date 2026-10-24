import "server-only";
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

/** knowledge/{ownerId}/{personaId}/{uuid}-{safeName} */
export const UPLOAD_PATH =
  /^knowledge\/([^/]+)\/([^/]+)\/[0-9a-f-]{36}-[\w.\-]+$/;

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
