import "server-only";
import { and, eq } from "drizzle-orm";
import { start } from "workflow/api";
import type { Db } from "../db/client";
import { tools } from "../db/schema";
import { fail, ok, type ActionResult } from "../actions/result";
import { getPersona } from "../repos/personas";
import * as repo from "../repos/research";
import { durableRunsAllowed } from "./guard";
import { researchWorkflow } from "./research/workflow";

/**
 * The shared run engine's entry points (007 T030; reused by 003 under C-10). Starting
 * inserts the run as queued, then starts the workflow and stores its id; a failed start
 * marks the run failed. Stop is cooperative here (research R9); the hard cancel is US4.
 */
export async function startResearchRun(
  db: Db,
  ownerId: string,
  input: {
    personaId: string;
    question: string;
    scopeNote?: string | null;
    searchToolId: string;
    maxSearches?: number;
    maxPages?: number;
  },
): Promise<ActionResult<{ runId: string }>> {
  const allowed = durableRunsAllowed();
  if (!allowed.ok)
    return fail("conflict", allowed.reason, { reason: "runs_not_protected" });
  const persona = await getPersona(db, ownerId, input.personaId);
  if (!persona) return fail("not_found", "Persona not found");
  const [tool] = await db
    .select()
    .from(tools)
    .where(and(eq(tools.ownerId, ownerId), eq(tools.id, input.searchToolId)));
  if (!tool) return fail("invalid_input", "Choose a search tool");
  // PR2: only a read tool the owner set to run without a card; the run grant is PR3.
  if (tool.kind !== "read" || tool.permission !== "auto")
    return fail(
      "conflict",
      "This search tool needs a run grant, which isn't available yet.",
      { reason: "needs_grant" },
    );
  const { runId } = await repo.createResearchRun(db, ownerId, {
    personaId: input.personaId,
    question: input.question,
    scopeNote: input.scopeNote ?? null,
    searchToolId: tool.id,
    searchGrant: "auto",
    maxSearches: input.maxSearches,
    maxPages: input.maxPages,
  });
  try {
    const run = await start(researchWorkflow, [runId]);
    await repo.setWorkflowRunId(db, ownerId, runId, run.runId);
  } catch {
    await repo.setRunStatus(db, ownerId, runId, ["queued"], "failed", {
      error: "The run couldn't start. Try again.",
    });
    return fail("internal", "The run couldn't start. Try again.");
  }
  return ok({ runId });
}

export async function requestResearchStop(
  db: Db,
  ownerId: string,
  runId: string,
): Promise<ActionResult<{ runId: string }>> {
  return (await repo.requestStop(db, ownerId, runId))
    ? ok({ runId })
    : fail("not_found", "This run isn't running.");
}
