import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getBlobStore } from "./blob";
import type { Db } from "./db/client";
import { pendingFileDeletions, toolSources } from "./db/schema";
import { releaseConnection } from "./mcp/oauth/sign-in";
import { logError } from "./log";
import { deletePersonaRow } from "./repos/personas";

/**
 * Persona hard delete with file cleanup (009 FR-013, threat-model D3).
 *
 * The rows go in one transaction that also queues every stored file; the files are
 * deleted after the commit. If storage fails, the queued path stays (with its attempt
 * count) and is retried by the next drain, so a file is never forgotten. The persona
 * delete action (001 FR-002, built in R5) calls this.
 */
export async function deletePersona(
  db: Db,
  ownerId: string,
  personaId: string,
): Promise<boolean> {
  // 010 FR-012 / T7: sign-ins this persona's sources used are released after the
  // delete (revoked and deleted when no other persona's source still uses them).
  const signIns = await db
    .selectDistinct({ id: toolSources.oauthConnectionId })
    .from(toolSources)
    .where(
      and(
        eq(toolSources.ownerId, ownerId),
        eq(toolSources.personaId, personaId),
      ),
    );
  const deleted = await deletePersonaRow(db, ownerId, personaId);
  await drainPendingFileDeletions(db, ownerId);
  if (deleted)
    for (const { id } of signIns)
      if (id)
        await releaseConnection(db, ownerId, id).catch((e) =>
          logError("delete.oauth", e),
        );
  return deleted;
}

/** Deletes queued files for one owner; failures stay queued with attempts + 1. */
export async function drainPendingFileDeletions(
  db: Db,
  ownerId: string,
  limit = 500,
): Promise<{ deleted: number; failed: number }> {
  const rows = await db
    .select({ path: pendingFileDeletions.path })
    .from(pendingFileDeletions)
    .where(eq(pendingFileDeletions.ownerId, ownerId))
    .limit(limit);
  const store = getBlobStore();
  let deleted = 0;
  let failed = 0;
  for (const { path } of rows) {
    const own = and(
      eq(pendingFileDeletions.ownerId, ownerId),
      eq(pendingFileDeletions.path, path),
    );
    try {
      await store.del([path]);
      await db.delete(pendingFileDeletions).where(own);
      deleted++;
    } catch (e) {
      failed++;
      logError("delete.files", e);
      await db
        .update(pendingFileDeletions)
        .set({ attempts: sql`${pendingFileDeletions.attempts} + 1` })
        .where(own);
    }
  }
  return { deleted, failed };
}
