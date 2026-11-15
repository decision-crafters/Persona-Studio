import "server-only";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { Db } from "../db/client";
import {
  knowledgeChunks,
  knowledgeSources,
  knowledgeSourceVersions,
} from "../db/schema";

/** Owner-scoped knowledge repository (FR-029a). ownerId is always the first filter. */
export type SourceRow = typeof knowledgeSources.$inferSelect;
export type SourceKind = SourceRow["kind"];

export function kindForFile(
  name: string,
  contentType?: string,
): Exclude<SourceKind, "url"> | null {
  if (contentType === "application/pdf" || /\.pdf$/i.test(name)) return "pdf";
  if (contentType === "text/markdown" || /\.(md|markdown)$/i.test(name))
    return "markdown";
  if (contentType === "text/plain" || /\.txt$/i.test(name)) return "text";
  return null;
}

export async function listSources(db: Db, ownerId: string, personaId: string) {
  return db
    .select()
    .from(knowledgeSources)
    .where(
      and(
        eq(knowledgeSources.ownerId, ownerId),
        eq(knowledgeSources.personaId, personaId),
        ne(knowledgeSources.status, "deleted"),
      ),
    )
    .orderBy(asc(knowledgeSources.createdAt));
}

export async function listSourcesForOwner(db: Db, ownerId: string) {
  return db
    .select()
    .from(knowledgeSources)
    .where(eq(knowledgeSources.ownerId, ownerId))
    .orderBy(asc(knowledgeSources.createdAt));
}

export async function getSource(db: Db, ownerId: string, sourceId: string) {
  const [row] = await db
    .select()
    .from(knowledgeSources)
    .where(
      and(
        eq(knowledgeSources.ownerId, ownerId),
        eq(knowledgeSources.id, sourceId),
      ),
    );
  return row ?? null;
}

export async function insertSource(
  db: Db,
  ownerId: string,
  input: {
    /** 006: a pre-chosen id, so a Drive version file can live under its source id. */
    id?: string;
    personaId: string;
    kind: SourceKind;
    title: string;
    blobPath?: string | null;
    url?: string | null;
    byteSize?: number | null;
  },
) {
  const [row] = await db
    .insert(knowledgeSources)
    .values({
      id: input.id ?? randomUUID(),
      ownerId,
      personaId: input.personaId,
      kind: input.kind,
      title: input.title.slice(0, 300),
      blobPath: input.blobPath ?? null,
      url: input.url ?? null,
      byteSize: input.byteSize ?? null,
      status: "queued",
    })
    .returning();
  return row;
}

/** Bumps the version and re-queues (retry, refresh, replace). Optional new blob for replace. */
export async function requeueSource(
  db: Db,
  ownerId: string,
  sourceId: string,
  patch: { blobPath?: string; byteSize?: number; title?: string } = {},
) {
  const [row] = await db
    .update(knowledgeSources)
    .set({
      ...patch,
      status: "queued",
      error: null,
      version: sql`${knowledgeSources.version} + 1`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(knowledgeSources.ownerId, ownerId),
        eq(knowledgeSources.id, sourceId),
        ne(knowledgeSources.status, "deleted"),
      ),
    )
    .returning();
  return row ?? null;
}

export async function setSourceStatus(
  db: Db,
  ownerId: string,
  sourceId: string,
  version: number,
  patch: Partial<
    Pick<
      SourceRow,
      "status" | "error" | "passageCount" | "title" | "lastFetchedAt"
    >
  >,
) {
  const [row] = await db
    .update(knowledgeSources)
    .set({ ...patch, updatedAt: new Date() })
    .where(
      and(
        eq(knowledgeSources.ownerId, ownerId),
        eq(knowledgeSources.id, sourceId),
        eq(knowledgeSources.version, version),
        ne(knowledgeSources.status, "deleted"),
      ),
    )
    .returning();
  return row ?? null;
}

/** Removal keeps snapshot versions (old citations still open) and drops live chunks. */
export async function markSourceDeleted(
  db: Db,
  ownerId: string,
  sourceId: string,
) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(knowledgeSources)
      .set({ status: "deleted", updatedAt: new Date() })
      .where(
        and(
          eq(knowledgeSources.ownerId, ownerId),
          eq(knowledgeSources.id, sourceId),
        ),
      )
      .returning();
    if (!row) return null;
    await tx
      .delete(knowledgeChunks)
      .where(
        and(
          eq(knowledgeChunks.ownerId, ownerId),
          eq(knowledgeChunks.sourceId, sourceId),
        ),
      );
    return row;
  });
}

export async function getSourceVersion(
  db: Db,
  ownerId: string,
  sourceId: string,
  version: number,
) {
  const [row] = await db
    .select()
    .from(knowledgeSourceVersions)
    .where(
      and(
        eq(knowledgeSourceVersions.ownerId, ownerId),
        eq(knowledgeSourceVersions.sourceId, sourceId),
        eq(knowledgeSourceVersions.version, version),
      ),
    );
  return row ?? null;
}

export async function latestSourceVersion(
  db: Db,
  ownerId: string,
  sourceId: string,
) {
  const [row] = await db
    .select()
    .from(knowledgeSourceVersions)
    .where(
      and(
        eq(knowledgeSourceVersions.ownerId, ownerId),
        eq(knowledgeSourceVersions.sourceId, sourceId),
      ),
    )
    .orderBy(desc(knowledgeSourceVersions.version))
    .limit(1);
  return row ?? null;
}

export type NewChunk = {
  ordinal: number;
  text: string;
  location: string;
  page?: number;
  headingPath?: string[];
  charStart: number;
  charEnd: number;
  embedding?: number[] | null;
  embeddingModel?: string | null;
};

/**
 * One transaction (queue-messages.md step 6): upsert the snapshot version row, replace the
 * chunks for (source, version), and mark the source ready, only if the version is still current.
 */
export async function commitIngest(
  db: Db,
  ownerId: string,
  source: Pick<SourceRow, "id" | "personaId" | "version" | "blobPath">,
  snapshot: { path: string; bytes: number },
  chunks: NewChunk[],
  title?: string,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({
        version: knowledgeSources.version,
        status: knowledgeSources.status,
      })
      .from(knowledgeSources)
      .where(
        and(
          eq(knowledgeSources.ownerId, ownerId),
          eq(knowledgeSources.id, source.id),
        ),
      )
      .for("update");
    if (
      !current ||
      current.version !== source.version ||
      current.status === "deleted"
    )
      return false;
    await tx
      .insert(knowledgeSourceVersions)
      .values({
        id: randomUUID(),
        ownerId,
        personaId: source.personaId,
        sourceId: source.id,
        version: source.version,
        originalBlobPath: source.blobPath,
        snapshotBlobPath: snapshot.path,
        snapshotBytes: snapshot.bytes,
      })
      .onConflictDoUpdate({
        target: [
          knowledgeSourceVersions.sourceId,
          knowledgeSourceVersions.version,
        ],
        set: { snapshotBlobPath: snapshot.path, snapshotBytes: snapshot.bytes },
      });
    // Live chunks are only the current version's.
    await tx
      .delete(knowledgeChunks)
      .where(
        and(
          eq(knowledgeChunks.ownerId, ownerId),
          eq(knowledgeChunks.sourceId, source.id),
        ),
      );
    for (let i = 0; i < chunks.length; i += 200) {
      await tx.insert(knowledgeChunks).values(
        chunks.slice(i, i + 200).map((c) => ({
          id: randomUUID(),
          ownerId,
          personaId: source.personaId,
          sourceId: source.id,
          sourceVersion: source.version,
          ordinal: c.ordinal,
          text: c.text,
          location: c.location,
          page: c.page ?? null,
          headingPath: c.headingPath ?? null,
          charStart: c.charStart,
          charEnd: c.charEnd,
          embedding: c.embedding ?? null,
          embeddingModel: c.embeddingModel ?? null,
        })),
      );
    }
    await tx
      .update(knowledgeSources)
      .set({
        status: "ready",
        error: null,
        passageCount: chunks.length,
        ...(title ? { title: title.slice(0, 300) } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(knowledgeSources.ownerId, ownerId),
          eq(knowledgeSources.id, source.id),
        ),
      );
    return true;
  });
}
