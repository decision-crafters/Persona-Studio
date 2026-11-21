import "server-only";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { researchRuns, runs } from "../db/schema";

/**
 * Research budgets (007 research R6, FR-009, SC-004). A claim is one conditional update:
 * it succeeds only while the run is running and below its limit, so concurrent or retried
 * steps can never pass the limit. The first refused claim at the limit marks the run.
 */
export type ClaimResult =
  | { ok: true; used: number }
  | { ok: false; limitReached: true }
  | { ok: false };

async function claim(
  db: Db,
  ownerId: string,
  runId: string,
  which: "searches" | "pages",
): Promise<ClaimResult> {
  const used =
    which === "searches" ? researchRuns.searchesUsed : researchRuns.pagesUsed;
  const max =
    which === "searches" ? researchRuns.maxSearches : researchRuns.maxPages;
  const running = sql`exists (select 1 from ${runs} where ${runs.id} = ${researchRuns.runId} and ${runs.ownerId} = ${ownerId} and ${runs.status} = 'running')`;
  const rows = await db
    .update(researchRuns)
    .set(
      which === "searches"
        ? { searchesUsed: sql`${researchRuns.searchesUsed} + 1` }
        : { pagesUsed: sql`${researchRuns.pagesUsed} + 1` },
    )
    .where(
      and(
        eq(researchRuns.ownerId, ownerId),
        eq(researchRuns.runId, runId),
        sql`${used} < ${max}`,
        running,
      ),
    )
    .returning({ used });
  if (rows[0]) return { ok: true, used: rows[0].used };
  // Refused: at the limit (mark it once) or not a running run of this owner.
  const atLimit = await db
    .update(researchRuns)
    .set({ limitReached: true })
    .where(
      and(
        eq(researchRuns.ownerId, ownerId),
        eq(researchRuns.runId, runId),
        sql`${used} >= ${max}`,
        running,
      ),
    )
    .returning({ runId: researchRuns.runId });
  return atLimit.length ? { ok: false, limitReached: true } : { ok: false };
}

export const claimSearch = (db: Db, ownerId: string, runId: string) =>
  claim(db, ownerId, runId, "searches");
export const claimPage = (db: Db, ownerId: string, runId: string) =>
  claim(db, ownerId, runId, "pages");

/**
 * Gives back a search claim whose call never got an answer (a retry, or a failure), so a
 * retried step charges the run once per search actually made (research R10).
 */
export async function refundSearch(db: Db, ownerId: string, runId: string) {
  await db
    .update(researchRuns)
    .set({ searchesUsed: sql`greatest(${researchRuns.searchesUsed} - 1, 0)` })
    .where(
      and(eq(researchRuns.ownerId, ownerId), eq(researchRuns.runId, runId)),
    );
}
