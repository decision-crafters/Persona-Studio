import "server-only";
import { and, eq } from "drizzle-orm";
import type { Db } from "@/lib/server/db/client";
import { artifacts, toolSources, tools } from "@/lib/server/db/schema";
import * as repo from "@/lib/server/repos/research";
import { SOURCE_PROPOSALS_REVIEWED } from "./proposal-review";

/**
 * The research run page's read model (007 T035, FR-003): everything the page shows, from
 * Postgres, owner-scoped. It never includes the engine's run id, tool credentials or page
 * snapshots (only the verified quotes and their context).
 */
export type RunStatus =
  "queued" | "running" | "complete" | "stopped" | "failed";

export type ResearchStepView =
  | { seq: number; kind: "search"; query: string; resultCount: number }
  | {
      seq: number;
      kind: "read";
      url: string;
      pageId: string;
      title: string;
      /** The fallback reader's tool name when it read the page (US5). */
      viaTool?: string;
    }
  | { seq: number; kind: "note"; pageId: string; quote: string }
  | { seq: number; kind: "skip"; url?: string; reason: string }
  | { seq: number; kind: "limit"; which: "searches" | "pages" }
  | { seq: number; kind: "stop" }
  | {
      seq: number;
      kind: "finder";
      toolName: string;
      urlCount: number;
      reason?: string;
    }
  | { seq: number; kind: "error"; message: string };

export type ResearchCitationView = {
  n: string;
  sourceTitle: string;
  url: string;
  passage: string;
  contextBefore: string;
  contextAfter: string;
};

export type ResearchRunView = {
  id: string;
  personaId: string;
  question: string;
  scopeNote: string | null;
  status: RunStatus;
  error: string | null;
  stopRequested: boolean;
  /** When Stop was first pressed (the 60 s hard stop runs from it). */
  stopRequestedAt: string | null;
  createdAt: string;
  finishedAt: string | null;
  searchTool: {
    toolName: string;
    sourceName: string;
    grant: "auto" | "run_grant";
  } | null;
  limits: {
    maxSearches: number;
    maxPages: number;
    searchesUsed: number;
    pagesUsed: number;
    limitReached: boolean;
  };
  steps: ResearchStepView[];
  brief: {
    text: string;
    grounded: boolean;
    incomplete: boolean;
    /** Why it is incomplete, in a sentence (null when complete). */
    incompleteReason: string | null;
    citations: ResearchCitationView[];
  } | null;
  /** US2: each cited page, for the owner to approve into knowledge or reject. */
  proposals: SourceProposalView[];
  /** Whether approving is switched on (the owner's Q14 review passed). */
  approvalsEnabled: boolean;
  /** The artifact saved from this run, if the owner has saved the brief (011). */
  artifactId: string | null;
};

export type SourceProposalView = {
  id: string;
  url: string;
  title: string;
  status: "proposed" | "approved" | "rejected" | "already_in_knowledge";
};

/** Why a brief is incomplete (US4-1, FR-007): the limit reached, a stop, or a failure. */
function incompleteReason(
  status: string,
  stopRequested: boolean,
  steps: { kind: string; detail: unknown }[],
): string {
  const lead = "This brief is incomplete: the run";
  if (status === "failed") return `${lead} failed before it finished.`;
  if (stopRequested || status === "stopped")
    return `${lead} was stopped before it finished.`;
  const which = steps
    .filter((s) => s.kind === "limit")
    .map((s) =>
      (s.detail as { which?: string })?.which === "pages" ? "page" : "search",
    );
  if (which.length)
    return `${lead} reached its ${[...new Set(which)].join(" and ")} limit before it finished.`;
  return `${lead} stopped or hit a limit before it finished.`;
}

const str = (v: unknown, fallback = "") =>
  typeof v === "string" ? v : fallback;

export async function getResearchRunView(
  db: Db,
  ownerId: string,
  runId: string,
): Promise<ResearchRunView | null> {
  const found = await repo.getResearchRun(db, ownerId, runId);
  if (!found) return null;
  const { run, research } = found;
  const [steps, pages, notes, brief, citations, proposals] = await Promise.all([
    repo.listResearchSteps(db, ownerId, runId),
    repo.listResearchPages(db, ownerId, runId),
    repo.listResearchNotes(db, ownerId, runId),
    repo.getResearchBrief(db, ownerId, runId),
    repo.listResearchCitations(db, ownerId, runId),
    repo.listSourceProposals(db, ownerId, runId),
  ]);
  const pageTitle = new Map(pages.map((p) => [p.id, p.title]));
  const [reader] = research.readerToolId
    ? await db
        .select({ name: tools.name })
        .from(tools)
        .where(
          and(eq(tools.ownerId, ownerId), eq(tools.id, research.readerToolId)),
        )
    : [];
  const readerName = reader?.name ?? "the fallback reader";
  const noteQuote = new Map(notes.map((n) => [n.id, n.quote]));
  const [linked] = await db
    .select({ id: artifacts.id })
    .from(artifacts)
    .where(and(eq(artifacts.ownerId, ownerId), eq(artifacts.runId, runId)))
    .limit(1);
  const [tool] = research.searchToolId
    ? await db
        .select({ name: tools.name, source: toolSources.name })
        .from(tools)
        .innerJoin(toolSources, eq(toolSources.id, tools.toolSourceId))
        .where(
          and(eq(tools.ownerId, ownerId), eq(tools.id, research.searchToolId)),
        )
    : [];
  return {
    id: run.id,
    personaId: run.personaId!,
    question: research.question,
    scopeNote: research.scopeNote,
    // Research runs never wait for an approval (that status is a room run's, 003).
    status: run.status === "awaiting_approval" ? "running" : run.status,
    error: run.error,
    stopRequested: run.stopRequested,
    stopRequestedAt: run.stopRequestedAt?.toISOString() ?? null,
    createdAt: run.createdAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
    searchTool: tool
      ? {
          toolName: tool.name,
          sourceName: tool.source,
          grant: research.searchGrant,
        }
      : null,
    limits: {
      maxSearches: research.maxSearches,
      maxPages: research.maxPages,
      searchesUsed: research.searchesUsed,
      pagesUsed: research.pagesUsed,
      limitReached: research.limitReached,
    },
    steps: steps.map((s): ResearchStepView => {
      const d = s.detail as Record<string, unknown>;
      switch (s.kind) {
        case "search":
          return {
            seq: s.seq,
            kind: "search",
            query: str(d.query),
            resultCount: Number(d.resultCount ?? 0),
          };
        case "read":
          return {
            seq: s.seq,
            kind: "read",
            url: str(d.url),
            pageId: str(d.pageId),
            title: pageTitle.get(str(d.pageId)) ?? str(d.url),
            ...(d.via === "reader_tool" && readerName
              ? { viaTool: readerName }
              : {}),
          };
        case "note":
          return {
            seq: s.seq,
            kind: "note",
            pageId: str(d.pageId),
            quote: noteQuote.get(str(d.noteId)) ?? "",
          };
        case "skip":
          return {
            seq: s.seq,
            kind: "skip",
            ...(d.url ? { url: str(d.url) } : {}),
            reason: str(d.reason, "skipped"),
          };
        case "limit":
          return {
            seq: s.seq,
            kind: "limit",
            which: d.which === "pages" ? "pages" : "searches",
          };
        case "stop":
          return { seq: s.seq, kind: "stop" };
        case "finder":
          return {
            seq: s.seq,
            kind: "finder",
            toolName: str(d.toolName, "the source finder"),
            urlCount: Number(d.urlCount ?? 0),
            ...(d.reason ? { reason: str(d.reason) } : {}),
          };
        default:
          return {
            seq: s.seq,
            kind: "error",
            message: str(d.message, "Something went wrong."),
          };
      }
    }),
    brief: brief
      ? {
          text: brief.text,
          grounded: brief.grounded,
          incomplete: brief.incomplete,
          incompleteReason: brief.incomplete
            ? incompleteReason(run.status, run.stopRequested, steps)
            : null,
          citations: citations.map((c) => ({
            n: c.n,
            sourceTitle: c.sourceTitle,
            url: c.url,
            passage: c.passage,
            contextBefore: c.contextBefore,
            contextAfter: c.contextAfter,
          })),
        }
      : null,
    artifactId: linked?.id ?? null,
    proposals: proposals.map((p) => ({
      id: p.id,
      url: p.url,
      title: p.title,
      status: p.status,
    })),
    approvalsEnabled: SOURCE_PROPOSALS_REVIEWED,
  };
}
