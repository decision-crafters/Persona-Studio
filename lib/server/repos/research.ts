import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import {
  researchBriefs,
  researchCitations,
  researchNotes,
  researchPages,
  researchRuns,
  researchSteps,
  runs,
  sourceProposals,
} from "../db/schema";

/**
 * Owner-scoped queries for research runs (007 data-model.md, T013). Every function takes
 * `ownerId` first and filters by it (FR-012); a write to another owner's run is refused.
 */
type RunStatus = (typeof runs.$inferSelect)["status"];
type StepKind = (typeof researchSteps.$inferSelect)["kind"];

const TERMINAL: RunStatus[] = ["complete", "stopped", "failed"];

/** Throws unless the run exists and belongs to this owner (guards inserts). */
async function assertOwnRun(db: Db, ownerId: string, runId: string) {
  const [row] = await db
    .select({ id: runs.id })
    .from(runs)
    .where(and(eq(runs.ownerId, ownerId), eq(runs.id, runId)));
  if (!row) throw new Error("run not found");
}

export async function createResearchRun(
  db: Db,
  ownerId: string,
  input: {
    personaId: string;
    question: string;
    scopeNote?: string | null;
    searchToolId: string;
    searchGrant: "auto" | "run_grant";
    grantedAt?: Date | null;
    searchToolFingerprint?: string | null;
    maxSearches?: number;
    maxPages?: number;
    finderToolId?: string | null;
    finderStatusToolId?: string | null;
    readerToolId?: string | null;
    readerToolFingerprint?: string | null;
    finderToolFingerprint?: string | null;
    finderStatusToolFingerprint?: string | null;
  },
): Promise<{ runId: string }> {
  const runId = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(runs).values({
      id: runId,
      ownerId,
      personaId: input.personaId,
      kind: "research",
      status: "queued",
    });
    await tx.insert(researchRuns).values({
      runId,
      ownerId,
      question: input.question,
      scopeNote: input.scopeNote ?? null,
      searchToolId: input.searchToolId,
      searchGrant: input.searchGrant,
      grantedAt: input.grantedAt ?? null,
      searchToolFingerprint: input.searchToolFingerprint ?? null,
      finderToolId: input.finderToolId ?? null,
      finderStatusToolId: input.finderStatusToolId ?? null,
      readerToolId: input.readerToolId ?? null,
      readerToolFingerprint: input.readerToolFingerprint ?? null,
      finderToolFingerprint: input.finderToolFingerprint ?? null,
      finderStatusToolFingerprint: input.finderStatusToolFingerprint ?? null,
      ...(input.maxSearches !== undefined
        ? { maxSearches: input.maxSearches }
        : {}),
      ...(input.maxPages !== undefined ? { maxPages: input.maxPages } : {}),
    });
  });
  return { runId };
}

export async function getResearchRun(db: Db, ownerId: string, runId: string) {
  const [row] = await db
    .select({ run: runs, research: researchRuns })
    .from(runs)
    .innerJoin(researchRuns, eq(researchRuns.runId, runs.id))
    .where(
      and(
        eq(runs.ownerId, ownerId),
        eq(runs.id, runId),
        eq(runs.kind, "research"),
      ),
    );
  return row ?? null;
}

/** Whether the persona has a research run that hasn't ended (one at a time, T035). */
export async function hasActiveResearchRun(
  db: Db,
  ownerId: string,
  personaId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: runs.id })
    .from(runs)
    .where(
      and(
        eq(runs.ownerId, ownerId),
        eq(runs.personaId, personaId),
        eq(runs.kind, "research"),
        inArray(runs.status, ["queued", "running"]),
      ),
    )
    .limit(1);
  return !!row;
}

/** A persona's research runs, newest first (US3). */
export async function listResearchRuns(
  db: Db,
  ownerId: string,
  personaId: string,
) {
  return db
    .select({
      id: runs.id,
      status: runs.status,
      question: researchRuns.question,
      createdAt: runs.createdAt,
      finishedAt: runs.finishedAt,
    })
    .from(runs)
    .innerJoin(researchRuns, eq(researchRuns.runId, runs.id))
    .where(
      and(
        eq(runs.ownerId, ownerId),
        eq(runs.personaId, personaId),
        eq(runs.kind, "research"),
      ),
    )
    .orderBy(desc(runs.createdAt));
}

/**
 * Moves a run from one of `from` to `to` with a conditional update. Terminal states never
 * change again. Returns whether this call made the change.
 */
export async function setRunStatus(
  db: Db,
  ownerId: string,
  runId: string,
  from: Exclude<RunStatus, "complete" | "stopped" | "failed">[],
  to: RunStatus,
  fields: { error?: string | null; workflowRunId?: string } = {},
): Promise<boolean> {
  const allowed = from.filter((s) => !TERMINAL.includes(s));
  if (!allowed.length) return false;
  const now = new Date();
  const rows = await db
    .update(runs)
    .set({
      status: to,
      ...(to === "running" ? { startedAt: now } : {}),
      ...(TERMINAL.includes(to) ? { finishedAt: now } : {}),
      ...(fields.error !== undefined ? { error: fields.error } : {}),
      ...(fields.workflowRunId ? { workflowRunId: fields.workflowRunId } : {}),
    })
    .where(
      and(
        eq(runs.ownerId, ownerId),
        eq(runs.id, runId),
        inArray(runs.status, allowed),
      ),
    )
    .returning({ id: runs.id });
  return rows.length > 0;
}

/** The owner's stop (research R9): only for a run that hasn't ended. */
export async function requestStop(
  db: Db,
  ownerId: string,
  runId: string,
): Promise<boolean> {
  const rows = await db
    .update(runs)
    .set({
      stopRequested: true,
      // The first press counts: the 60 s hard stop runs from it (research R9).
      stopRequestedAt: sql`coalesce(${runs.stopRequestedAt}, now())`,
    })
    .where(
      and(
        eq(runs.ownerId, ownerId),
        eq(runs.id, runId),
        inArray(runs.status, ["queued", "running"]),
      ),
    )
    .returning({ id: runs.id });
  return rows.length > 0;
}

/**
 * Adds a step, or returns the existing one with the same deterministic id, so a retried
 * workflow step doesn't duplicate it. `seq` is the next number for the run.
 */
export async function upsertResearchStep(
  db: Db,
  ownerId: string,
  input: {
    id: string;
    runId: string;
    kind: StepKind;
    detail: Record<string, unknown>;
  },
) {
  await assertOwnRun(db, ownerId, input.runId);
  const [existing] = await db
    .select()
    .from(researchSteps)
    .where(
      and(eq(researchSteps.ownerId, ownerId), eq(researchSteps.id, input.id)),
    );
  if (existing) return existing;
  const [row] = await db
    .insert(researchSteps)
    .values({
      id: input.id,
      ownerId,
      runId: input.runId,
      kind: input.kind,
      detail: input.detail,
      seq: sql`(select coalesce(max(${researchSteps.seq}), 0) + 1 from ${researchSteps} where ${researchSteps.runId} = ${input.runId})`,
    })
    .onConflictDoNothing({ target: researchSteps.id })
    .returning();
  if (row) return row;
  const [again] = await db
    .select()
    .from(researchSteps)
    .where(eq(researchSteps.id, input.id));
  return again;
}

export async function listResearchSteps(
  db: Db,
  ownerId: string,
  runId: string,
) {
  return db
    .select()
    .from(researchSteps)
    .where(
      and(eq(researchSteps.ownerId, ownerId), eq(researchSteps.runId, runId)),
    )
    .orderBy(asc(researchSteps.seq));
}

/** A captured page; the same normalized URL in one run returns the existing page. */
export async function insertResearchPage(
  db: Db,
  ownerId: string,
  input: {
    runId: string;
    url: string;
    title: string;
    snapshotBlobPath: string;
    snapshotBytes: number;
    fetchedVia?: "built_in" | "reader_tool";
  },
): Promise<{ id: string; created: boolean }> {
  await assertOwnRun(db, ownerId, input.runId);
  const [row] = await db
    .insert(researchPages)
    .values({ id: randomUUID(), ownerId, ...input })
    .onConflictDoNothing({
      target: [researchPages.runId, researchPages.url],
    })
    .returning({ id: researchPages.id });
  if (row) return { id: row.id, created: true };
  const [existing] = await db
    .select({ id: researchPages.id })
    .from(researchPages)
    .where(
      and(
        eq(researchPages.ownerId, ownerId),
        eq(researchPages.runId, input.runId),
        eq(researchPages.url, input.url),
      ),
    );
  return { id: existing.id, created: false };
}

export async function getResearchPage(db: Db, ownerId: string, pageId: string) {
  const [row] = await db
    .select()
    .from(researchPages)
    .where(
      and(eq(researchPages.ownerId, ownerId), eq(researchPages.id, pageId)),
    );
  return row ?? null;
}

export async function listResearchPages(
  db: Db,
  ownerId: string,
  runId: string,
) {
  return db
    .select()
    .from(researchPages)
    .where(
      and(eq(researchPages.ownerId, ownerId), eq(researchPages.runId, runId)),
    )
    .orderBy(asc(researchPages.fetchedAt));
}

/** A note with a deterministic id (`{runId}:{toolCallId}`); a retry keeps the first. */
export async function upsertResearchNote(
  db: Db,
  ownerId: string,
  input: {
    id: string;
    runId: string;
    pageId: string;
    quote: string;
    quoteOffset: number;
    note?: string | null;
  },
) {
  await assertOwnRun(db, ownerId, input.runId);
  await db
    .insert(researchNotes)
    .values({ ...input, ownerId, note: input.note ?? null })
    .onConflictDoNothing({ target: researchNotes.id });
  const [row] = await db
    .select()
    .from(researchNotes)
    .where(
      and(eq(researchNotes.ownerId, ownerId), eq(researchNotes.id, input.id)),
    );
  return row;
}

export async function listResearchNotes(
  db: Db,
  ownerId: string,
  runId: string,
) {
  return db
    .select()
    .from(researchNotes)
    .where(
      and(eq(researchNotes.ownerId, ownerId), eq(researchNotes.runId, runId)),
    )
    .orderBy(asc(researchNotes.createdAt));
}

/** Saves the run's brief and its citations together; a second save replaces both. */
export async function saveResearchBrief(
  db: Db,
  ownerId: string,
  input: {
    runId: string;
    text: string;
    grounded: boolean;
    incomplete: boolean;
    invalidMarkers: string[];
    model: string;
    citations: Omit<
      typeof researchCitations.$inferInsert,
      "id" | "ownerId" | "runId"
    >[];
  },
) {
  await assertOwnRun(db, ownerId, input.runId);
  const { citations, ...brief } = input;
  await db.transaction(async (tx) => {
    await tx
      .insert(researchBriefs)
      .values({ ...brief, ownerId })
      .onConflictDoUpdate({
        target: researchBriefs.runId,
        set: {
          text: brief.text,
          grounded: brief.grounded,
          incomplete: brief.incomplete,
          invalidMarkers: brief.invalidMarkers,
          model: brief.model,
        },
      });
    await tx
      .delete(researchCitations)
      .where(
        and(
          eq(researchCitations.ownerId, ownerId),
          eq(researchCitations.runId, input.runId),
        ),
      );
    if (citations.length)
      await tx.insert(researchCitations).values(
        citations.map((c) => ({
          ...c,
          id: randomUUID(),
          ownerId,
          runId: input.runId,
        })),
      );
  });
}

export async function getResearchBrief(db: Db, ownerId: string, runId: string) {
  const [row] = await db
    .select()
    .from(researchBriefs)
    .where(
      and(eq(researchBriefs.ownerId, ownerId), eq(researchBriefs.runId, runId)),
    );
  return row ?? null;
}

export async function listResearchCitations(
  db: Db,
  ownerId: string,
  runId: string,
) {
  return db
    .select()
    .from(researchCitations)
    .where(
      and(
        eq(researchCitations.ownerId, ownerId),
        eq(researchCitations.runId, runId),
      ),
    )
    .orderBy(asc(researchCitations.n));
}

export async function createSourceProposal(
  db: Db,
  ownerId: string,
  input: {
    runId: string;
    personaId: string;
    pageId: string;
    url: string;
    title: string;
    status?: "proposed" | "already_in_knowledge";
  },
) {
  await assertOwnRun(db, ownerId, input.runId);
  await db
    .insert(sourceProposals)
    .values({ id: randomUUID(), ownerId, ...input })
    .onConflictDoNothing({
      target: [sourceProposals.runId, sourceProposals.pageId],
    });
  const [row] = await db
    .select()
    .from(sourceProposals)
    .where(
      and(
        eq(sourceProposals.ownerId, ownerId),
        eq(sourceProposals.runId, input.runId),
        eq(sourceProposals.pageId, input.pageId),
      ),
    );
  return row;
}

export async function listSourceProposals(
  db: Db,
  ownerId: string,
  runId: string,
) {
  return db
    .select()
    .from(sourceProposals)
    .where(
      and(
        eq(sourceProposals.ownerId, ownerId),
        eq(sourceProposals.runId, runId),
      ),
    )
    .orderBy(asc(sourceProposals.createdAt));
}

export async function getSourceProposal(
  db: Db,
  ownerId: string,
  proposalId: string,
) {
  const [row] = await db
    .select()
    .from(sourceProposals)
    .where(
      and(
        eq(sourceProposals.ownerId, ownerId),
        eq(sourceProposals.id, proposalId),
      ),
    );
  return row ?? null;
}

/** Records the knowledge source an approved proposal became. */
export async function setProposalKnowledgeSource(
  db: Db,
  ownerId: string,
  proposalId: string,
  knowledgeSourceId: string,
) {
  await db
    .update(sourceProposals)
    .set({ knowledgeSourceId })
    .where(
      and(
        eq(sourceProposals.ownerId, ownerId),
        eq(sourceProposals.id, proposalId),
        eq(sourceProposals.status, "approved"),
      ),
    );
}

/**
 * Undoes a claimed approval whose source couldn't be added, so the owner can try again;
 * only a claim that never got its knowledge source moves back (research R12).
 */
export async function releaseSourceProposal(
  db: Db,
  ownerId: string,
  proposalId: string,
) {
  await db
    .update(sourceProposals)
    .set({ status: "proposed", decidedAt: null })
    .where(
      and(
        eq(sourceProposals.ownerId, ownerId),
        eq(sourceProposals.id, proposalId),
        eq(sourceProposals.status, "approved"),
        isNull(sourceProposals.knowledgeSourceId),
      ),
    );
}

/** Decides a proposal once: only `proposed` moves (research R12). */
export async function claimSourceProposal(
  db: Db,
  ownerId: string,
  proposalId: string,
  to: "approved" | "rejected",
  knowledgeSourceId?: string,
): Promise<boolean> {
  const rows = await db
    .update(sourceProposals)
    .set({
      status: to,
      decidedAt: new Date(),
      ...(knowledgeSourceId ? { knowledgeSourceId } : {}),
    })
    .where(
      and(
        eq(sourceProposals.ownerId, ownerId),
        eq(sourceProposals.id, proposalId),
        eq(sourceProposals.status, "proposed"),
      ),
    )
    .returning({ id: sourceProposals.id });
  return rows.length > 0;
}

/**
 * Deletes a run (cascading to every research table) and returns its Blob snapshot paths
 * for the caller to delete (US3); the store can't list a prefix, so the paths are read
 * first. Knowledge sources made from approved proposals stay.
 */
export async function deleteResearchRun(
  db: Db,
  ownerId: string,
  runId: string,
): Promise<{
  personaId: string;
  blobPrefix: string;
  snapshotPaths: string[];
} | null> {
  const pages = await db
    .select({ path: researchPages.snapshotBlobPath })
    .from(researchPages)
    .where(
      and(eq(researchPages.ownerId, ownerId), eq(researchPages.runId, runId)),
    );
  const [row] = await db
    .delete(runs)
    .where(
      and(
        eq(runs.ownerId, ownerId),
        eq(runs.id, runId),
        eq(runs.kind, "research"),
      ),
    )
    .returning({ personaId: runs.personaId });
  if (!row?.personaId) return null;
  return {
    personaId: row.personaId,
    blobPrefix: `research/${ownerId}/${row.personaId}/${runId}/`,
    snapshotPaths: pages.map((p) => p.path),
  };
}

/**
 * Engine-only (007 contracts/run-engine.md): a run by its id, with its owner. Workflow
 * steps receive only the run id (no owner), so they look the owner up here and pass it to
 * every owner-scoped function. Never reachable from a request.
 */
export async function getRunForEngine(db: Db, runId: string) {
  const [row] = await db
    .select({ run: runs, research: researchRuns })
    .from(runs)
    .innerJoin(researchRuns, eq(researchRuns.runId, runs.id))
    .where(and(eq(runs.id, runId), eq(runs.kind, "research")));
  return row ?? null;
}

export async function setWorkflowRunId(
  db: Db,
  ownerId: string,
  runId: string,
  workflowRunId: string,
) {
  await db
    .update(runs)
    .set({ workflowRunId })
    .where(and(eq(runs.ownerId, ownerId), eq(runs.id, runId)));
}

export async function getResearchStep(db: Db, ownerId: string, id: string) {
  const [row] = await db
    .select()
    .from(researchSteps)
    .where(and(eq(researchSteps.ownerId, ownerId), eq(researchSteps.id, id)));
  return row ?? null;
}

/** Marks the limit once (the first refused claim), so one `limit` step is written. */
export async function markLimitStepOnce(
  db: Db,
  ownerId: string,
  runId: string,
  which: "searches" | "pages",
) {
  return upsertResearchStep(db, ownerId, {
    id: `${runId}:limit:${which}`,
    runId,
    kind: "limit",
    detail: { which },
  });
}

/** Claims a run's one source-finder call (US5): true only for the first caller. */
export async function claimFinder(db: Db, ownerId: string, runId: string) {
  const rows = await db
    .update(researchRuns)
    .set({ finderUsed: true })
    .where(
      and(
        eq(researchRuns.ownerId, ownerId),
        eq(researchRuns.runId, runId),
        eq(researchRuns.finderUsed, false),
      ),
    )
    .returning({ runId: researchRuns.runId });
  return rows.length > 0;
}
