import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../../db/client";
import { pendingFileDeletions, researchCitations } from "../../db/schema";
import { fail, ok, type ActionResult } from "../../actions/result";
import { drainPendingFileDeletions } from "../../persona-delete";
import { getPersona } from "../../repos/personas";
import * as repo from "../../repos/research";

/**
 * A persona's research history (007 US3, FR-011): the list, newest first, and deleting a
 * run with confirmation. Knowledge sources made from approved proposals stay.
 */
export type ResearchRunSummary = {
  id: string;
  question: string;
  status: "queued" | "running" | "complete" | "stopped" | "failed";
  createdAt: string;
  finishedAt: string | null;
  /** Pages the brief cites. */
  sourceCount: number;
};

export async function listResearchRuns(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<ActionResult<{ runs: ResearchRunSummary[] }>> {
  const p = z.object({ personaId: z.string().min(1) }).safeParse(raw);
  if (!p.success) return fail("invalid_input", "Choose a persona");
  if (!(await getPersona(db, ownerId, p.data.personaId)))
    return fail("not_found", "Persona not found");
  const rows = await repo.listResearchRuns(db, ownerId, p.data.personaId);
  const ids = rows.map((r) => r.id);
  const counts = ids.length
    ? await db
        .select({
          runId: researchCitations.runId,
          n: sql<number>`count(distinct ${researchCitations.url})`,
        })
        .from(researchCitations)
        .where(
          and(
            eq(researchCitations.ownerId, ownerId),
            inArray(researchCitations.runId, ids),
          ),
        )
        .groupBy(researchCitations.runId)
    : [];
  const byRun = new Map(counts.map((c) => [c.runId, Number(c.n)]));
  return ok({
    runs: rows.map((r) => ({
      id: r.id,
      question: r.question,
      status: r.status as ResearchRunSummary["status"],
      createdAt: r.createdAt.toISOString(),
      finishedAt: r.finishedAt?.toISOString() ?? null,
      sourceCount: byRun.get(r.id) ?? 0,
    })),
  });
}

const ACTIVE = new Set(["queued", "running"]);

/**
 * Deletes one finished run with every research row (cascade) and its page snapshots. An
 * active run is refused: stop it first. The snapshot files are queued for deletion and
 * drained after the rows go, so a storage failure is retried rather than forgotten
 * (009 FR-013).
 */
export async function deleteResearchRun(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<ActionResult<{ runId: string }>> {
  const p = z
    .object({ runId: z.string().min(1), confirm: z.literal(true) })
    .safeParse(raw);
  if (!p.success) return fail("invalid_input", "Confirm deleting this run");
  const { runId } = p.data;
  const found = await repo.getResearchRun(db, ownerId, runId);
  if (!found) return fail("not_found", "Research run not found");
  if (ACTIVE.has(found.run.status))
    return fail(
      "conflict",
      "This run is still going. Stop it before deleting it.",
    );
  const gone = await repo.deleteResearchRun(db, ownerId, runId);
  if (!gone) return fail("not_found", "Research run not found");
  if (gone.snapshotPaths.length) {
    await db
      .insert(pendingFileDeletions)
      .values(gone.snapshotPaths.map((path) => ({ path, ownerId })))
      .onConflictDoNothing();
    await drainPendingFileDeletions(db, ownerId);
  }
  return ok({ runId });
}
