import "server-only";
import { and, eq } from "drizzle-orm";
import { getRun, start as startWorkflow } from "workflow/api";
import type { Db } from "../db/client";
import { toolSources, tools } from "../db/schema";
import { fail, ok, type ActionResult } from "../actions/result";
import {
  RESEARCH_FINDER_GRANT_REVIEWED,
  RESEARCH_READER_GRANT_REVIEWED,
  RESEARCH_RUN_GRANT_REVIEWED,
  researchSearchTool,
  type PolicyTool,
} from "../mcp/policy";
import { getPersona } from "../repos/personas";
import {
  isPageReaderTool,
  rankSearchTools,
  searchToolRank,
} from "./research/search-rank";
import { consumeRateLimit, rateLimitMessage } from "../rate-limit";
import * as repo from "../repos/research";
import { durableRunsAllowed } from "./guard";
import { researchWorkflow } from "./research/workflow";
import { isFinderStatusTool, isFinderTool } from "./research/finder";
import { composeBrief } from "./research/steps";
import { logError } from "../log";

/**
 * The shared run engine's entry points (007 T030, T033; reused by 003 under C-10).
 * Starting checks the search tool and the owner's run grant (research R4), inserts the run
 * as queued, then starts the workflow and stores its id; a failed start marks the run
 * failed. Stop is cooperative here (research R9); the hard cancel is US4.
 */
export type SearchToolOption = {
  toolId: string;
  toolName: string;
  sourceName: string;
  needsGrant: boolean;
  /** A web search tool (offered first and chosen by default). */
  webSearch: boolean;
};

type ToolRow = typeof tools.$inferSelect;
type SourceRow = typeof toolSources.$inferSelect;

export const policyToolOf = (t: ToolRow, s: SourceRow): PolicyTool => ({
  kind: t.kind,
  permission: t.permission,
  drifted: t.drifted,
  sourceEnabled: s.enabled,
});

async function personaTools(db: Db, ownerId: string, personaId: string) {
  return db
    .select({ tool: tools, source: toolSources })
    .from(tools)
    .innerJoin(toolSources, eq(toolSources.id, tools.toolSourceId))
    .where(
      and(eq(tools.ownerId, ownerId), eq(toolSources.personaId, personaId)),
    );
}

/** The persona's tools a research run may search with (never a write tool). */
export async function listSearchTools(
  db: Db,
  ownerId: string,
  personaId: string,
): Promise<SearchToolOption[]> {
  // Web search first (the default), then other search tools; tools that can't search
  // aren't offered (search-rank.ts).
  return rankSearchTools(
    (await personaTools(db, ownerId, personaId))
      .map((r) => ({
        r,
        s: researchSearchTool(policyToolOf(r.tool, r.source)),
      }))
      .filter((x) => x.s.eligible)
      .map(({ r, s }) => ({
        toolId: r.tool.id,
        toolName: r.tool.name,
        sourceName: r.source.name,
        needsGrant: s.needsGrant,
      })),
  );
}

export type ReaderToolOption = {
  toolId: string;
  toolName: string;
  sourceName: string;
  /** Needs the owner's reader grant for this run (every reader that asks for a card). */
  needsGrant: boolean;
};

/**
 * The persona's tools a run may use as its fallback reader (US5, FR-015): exposed page
 * readers that aren't write tools. One that asks for a card needs the owner's reader
 * grant for the run (research R14), like the search tool.
 */
export async function listReaderTools(
  db: Db,
  ownerId: string,
  personaId: string,
): Promise<ReaderToolOption[]> {
  return (await personaTools(db, ownerId, personaId))
    .map((r) => ({ r, s: researchSearchTool(policyToolOf(r.tool, r.source)) }))
    .filter(({ r, s }) => s.eligible && isPageReaderTool(r.tool.name))
    .map(({ r, s }) => ({
      toolId: r.tool.id,
      toolName: r.tool.name,
      sourceName: r.source.name,
      needsGrant: s.needsGrant,
    }))
    .sort((a, b) => a.toolName.localeCompare(b.toolName));
}

export type FinderToolOption = {
  toolId: string;
  toolName: string;
  sourceId: string;
  sourceName: string;
  needsGrant: boolean;
};

/**
 * The persona's tools a run may use as its source finder, and status tools for an async
 * one (US5, FR-014): exposed research agents and status checks that aren't write tools.
 * One that asks for a card needs the owner's finder grant for the run (research R14).
 */
export async function listFinderTools(
  db: Db,
  ownerId: string,
  personaId: string,
): Promise<{ finders: FinderToolOption[]; statusTools: FinderToolOption[] }> {
  const all = (await personaTools(db, ownerId, personaId))
    .map((r) => ({ r, s: researchSearchTool(policyToolOf(r.tool, r.source)) }))
    .filter(({ s }) => s.eligible)
    .map(({ r, s }) => ({
      toolId: r.tool.id,
      toolName: r.tool.name,
      sourceId: r.source.id,
      sourceName: r.source.name,
      needsGrant: s.needsGrant,
    }))
    .sort((a, b) => a.toolName.localeCompare(b.toolName));
  return {
    finders: all.filter((t) => isFinderTool(t.toolName)),
    statusTools: all.filter((t) => isFinderStatusTool(t.toolName)),
  };
}

type StartDeps = {
  /** The review literal; tests pass it explicitly. */
  reviewed?: boolean;
  /** The reader grant's review literal (US5); tests pass it explicitly. */
  readerReviewed?: boolean;
  /** The finder grant's review literal (US5); tests pass it explicitly. */
  finderReviewed?: boolean;
  /** The workflow start; tests replace it. */
  start?: (runId: string) => Promise<{ runId: string }>;
};

export async function startResearchRun(
  db: Db,
  ownerId: string,
  input: {
    personaId: string;
    question: string;
    scopeNote?: string | null;
    searchToolId: string;
    /** The owner's run grant ("Allow up to N calls to <tool> in this run"). */
    grant?: boolean;
    maxSearches?: number;
    maxPages?: number;
    /** An optional fallback reader for pages the built-in reader skips (US5). */
    readerToolId?: string | null;
    /** The owner's reader grant, for a reader that asks for a card. */
    readerGrant?: boolean;
    /** An optional source finder, called once (US5), and its status tool if async. */
    finderToolId?: string | null;
    finderStatusToolId?: string | null;
    /** The owner's finder grant, for a finder or status tool that asks for a card. */
    finderGrant?: boolean;
  },
  deps: StartDeps = {},
): Promise<ActionResult<{ runId: string }>> {
  const reviewed = deps.reviewed ?? RESEARCH_RUN_GRANT_REVIEWED;
  const allowed = durableRunsAllowed();
  if (!allowed.ok)
    return fail("conflict", allowed.reason, { reason: "runs_not_protected" });
  const persona = await getPersona(db, ownerId, input.personaId);
  if (!persona) return fail("not_found", "Persona not found");
  const row = (await personaTools(db, ownerId, input.personaId)).find(
    (r) => r.tool.id === input.searchToolId,
  );
  if (!row)
    return fail("invalid_input", "Choose one of this persona's search tools");
  const status = researchSearchTool(policyToolOf(row.tool, row.source));
  if (!status.eligible || searchToolRank(row.tool.name) === null)
    return fail(
      "invalid_input",
      "This tool can't be used for research: turn it on, or choose a read-only search tool.",
    );
  if (status.needsGrant && !reviewed)
    return fail(
      "conflict",
      "Research runs with a search grant aren't available yet.",
      { reason: "grant_not_reviewed" },
    );
  if (status.needsGrant && input.grant !== true)
    return fail(
      "invalid_input",
      "Allow this run to use the search tool to start it.",
      { reason: "needs_grant" },
    );
  const reader = input.readerToolId
    ? (await listReaderTools(db, ownerId, input.personaId)).find(
        (r) => r.toolId === input.readerToolId,
      )
    : undefined;
  if (input.readerToolId && !reader)
    return fail(
      "invalid_input",
      "Choose one of this persona's read-only page readers, or none.",
    );
  if (reader?.needsGrant) {
    if (!(deps.readerReviewed ?? RESEARCH_READER_GRANT_REVIEWED))
      return fail(
        "conflict",
        "A fallback reader isn't available yet: it is waiting for the owner's review.",
        { reason: "grant_not_reviewed" },
      );
    if (input.readerGrant !== true)
      return fail(
        "invalid_input",
        "Allow this run to use the fallback reader to start it.",
        { reason: "needs_grant" },
      );
  }
  if (input.finderStatusToolId && !input.finderToolId)
    return fail("invalid_input", "Choose a source finder for its status tool.");
  const finderTools = input.finderToolId
    ? await listFinderTools(db, ownerId, input.personaId)
    : null;
  const finder = finderTools?.finders.find(
    (t) => t.toolId === input.finderToolId,
  );
  const finderStatus = input.finderStatusToolId
    ? finderTools?.statusTools.find(
        (t) => t.toolId === input.finderStatusToolId,
      )
    : undefined;
  if (input.finderToolId && !finder)
    return fail(
      "invalid_input",
      "Choose one of this persona's read-only research tools as the source finder, or none.",
    );
  if (
    input.finderStatusToolId &&
    (!finderStatus || finderStatus.sourceId !== finder?.sourceId)
  )
    return fail(
      "invalid_input",
      "Choose the status tool from the same service as the source finder.",
    );
  if (finder?.needsGrant || finderStatus?.needsGrant) {
    if (!(deps.finderReviewed ?? RESEARCH_FINDER_GRANT_REVIEWED))
      return fail(
        "conflict",
        "A source finder isn't available yet: it is waiting for the owner's review.",
        { reason: "grant_not_reviewed" },
      );
    if (input.finderGrant !== true)
      return fail(
        "invalid_input",
        "Allow this run to use the source finder to start it.",
        { reason: "needs_grant" },
      );
  }
  if (await repo.hasActiveResearchRun(db, ownerId, input.personaId))
    return fail(
      "conflict",
      "This persona is already researching. Wait for it to finish, or stop it.",
      { reason: "run_active" },
    );
  const rate = await consumeRateLimit(db, ownerId, "research_run");
  if (!rate.ok)
    return fail(
      "rate_limited",
      rateLimitMessage("research_run", rate.retryAfterSeconds),
    );
  const fingerprintOf = async (toolId: string) =>
    (await personaTools(db, ownerId, input.personaId)).find(
      (r) => r.tool.id === toolId,
    )?.tool.fingerprint ?? null;
  const { runId } = await repo.createResearchRun(db, ownerId, {
    personaId: input.personaId,
    question: input.question,
    scopeNote: input.scopeNote ?? null,
    searchToolId: row.tool.id,
    searchGrant: status.needsGrant ? "run_grant" : "auto",
    grantedAt: status.needsGrant ? new Date() : null,
    searchToolFingerprint: row.tool.fingerprint,
    maxSearches: input.maxSearches,
    maxPages: input.maxPages,
    finderToolId: finder?.toolId ?? null,
    finderStatusToolId: finderStatus?.toolId ?? null,
    finderToolFingerprint: finder?.needsGrant
      ? await fingerprintOf(finder.toolId)
      : null,
    finderStatusToolFingerprint: finderStatus?.needsGrant
      ? await fingerprintOf(finderStatus.toolId)
      : null,
    readerToolId: reader?.toolId ?? null,
    readerToolFingerprint: reader?.needsGrant
      ? await fingerprintOf(reader.toolId)
      : null,
  });
  try {
    const run = await (
      deps.start ?? ((id) => startWorkflow(researchWorkflow, [id]))
    )(runId);
    await repo.setWorkflowRunId(db, ownerId, runId, run.runId);
  } catch {
    await repo.setRunStatus(db, ownerId, runId, ["queued"], "failed", {
      error: "The run couldn't start. Try again.",
    });
    return fail("internal", "The run couldn't start. Try again.");
  }
  return ok({ runId });
}

/** How long a stopped run may keep going before it is cancelled (research R9). */
export const HARD_STOP_AFTER_MS = 60_000;

/**
 * Stop a research run (FR-007, research R9). The first press asks: every tool step sees
 * the flag and the run ends itself with an incomplete brief. A press 60 s or more after
 * the first (the run page sends one when the time is up) cancels the run through the
 * engine, marks it stopped with a stop step, and composes the brief from its notes.
 */
export async function requestResearchStop(
  db: Db,
  ownerId: string,
  runId: string,
  deps: {
    /** The engine's status for a workflow run; tests replace it. */
    workflowStatus?: (workflowRunId: string) => Promise<string>;
    /** Cancels a workflow run through the engine; tests replace it. */
    cancelWorkflow?: (workflowRunId: string) => Promise<void>;
    now?: () => Date;
  } = {},
): Promise<ActionResult<{ runId: string }>> {
  if (!(await repo.requestStop(db, ownerId, runId)))
    return fail("not_found", "This run isn't running.");
  const found = await repo.getResearchRun(db, ownerId, runId);
  const workflowRunId = found?.run.workflowRunId;
  if (!found || !workflowRunId) return ok({ runId });
  // If the run's workflow has already ended without finishing the run, nothing will act
  // on the flag: end the run now, so it never stays active (and blocks new runs) for good.
  const status = await (
    deps.workflowStatus ?? ((id: string) => getRun(id).status)
  )(workflowRunId).catch(() => null);
  if (status && ["completed", "failed", "cancelled"].includes(status)) {
    await repo.setRunStatus(
      db,
      ownerId,
      runId,
      ["queued", "running"],
      "stopped",
      {
        error:
          "The run had stopped working; it was ended when you pressed Stop.",
      },
    );
    return ok({ runId });
  }
  const since = found.run.stopRequestedAt;
  const now = (deps.now ?? (() => new Date()))();
  if (!since || now.getTime() - since.getTime() < HARD_STOP_AFTER_MS)
    return ok({ runId });
  // Still going a minute after Stop: cancel it. If the engine can't cancel now, the run
  // stays active and the next press tries again.
  try {
    await (
      deps.cancelWorkflow ??
      ((id: string) =>
        getRun(id).cancel({ cancelReason: "Stopped by the owner (60 s)" }))
    )(workflowRunId);
  } catch (e) {
    logError("research.hard-stop", e, { runId });
    return ok({ runId });
  }
  if (
    await repo.setRunStatus(
      db,
      ownerId,
      runId,
      ["queued", "running"],
      "stopped",
    )
  ) {
    await repo.upsertResearchStep(db, ownerId, {
      id: `${runId}:stop`,
      runId,
      kind: "stop",
      detail: {},
    });
    // The brief from the notes so far, outside the cancelled workflow.
    await composeBrief(runId, { incomplete: true }).catch((e) =>
      logError("research.hard-stop.brief", e, { runId }),
    );
  }
  return ok({ runId });
}
