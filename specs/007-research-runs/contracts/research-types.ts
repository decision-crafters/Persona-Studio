/**
 * Type-only contract for 007 Research Runs (client-safe DTOs and stream events).
 * Copied into lib/research/types.ts during implementation. Citation shapes reuse
 * 001's CitationPartData so the existing source panel renders research citations.
 */
import type { CitationPartData } from "../../001-grounded-persona-chat/contracts/ui-message-types";

export type RunStatus =
  "queued" | "running" | "complete" | "stopped" | "failed";

export type SearchToolOption = {
  toolId: string;
  toolName: string;
  sourceName: string;
  /** True unless the tool is `kind: 'read'` with `permission: 'auto'` (research R4). */
  needsGrant: boolean;
};

export type ResearchLimits = {
  maxSearches: number; // default 5, 1–20
  maxPages: number; // default 10, 1–40
};

export type ResearchRunSummaryDTO = {
  id: string;
  personaId: string;
  question: string;
  status: RunStatus;
  sourceCount: number; // pages cited in the brief
  createdAt: string; // ISO
  finishedAt?: string;
};

export type ResearchStepDTO =
  | {
      seq: number;
      kind: "search";
      query: string;
      resultCount: number;
      at: string;
    }
  | {
      seq: number;
      kind: "read";
      url: string;
      pageId: string;
      title: string;
      /** US5: "reader_tool" when the fallback reader captured the page. */
      via: "built_in" | "reader_tool";
      at: string;
    }
  | {
      seq: number;
      kind: "note";
      pageId: string;
      noteId: string;
      quote: string;
      at: string;
    }
  | { seq: number; kind: "skip"; url: string; reason: string; at: string }
  | { seq: number; kind: "limit"; which: "searches" | "pages"; at: string }
  | { seq: number; kind: "stop"; at: string }
  | { seq: number; kind: "error"; message: string; at: string }
  | {
      seq: number;
      kind: "finder";
      toolName: string;
      urlCount: number;
      reason?: string;
      at: string;
    };

export type ResearchCitationDTO = CitationPartData & {
  kind: "passage";
  sourceKind: "url";
  runId: string;
  url: string;
  pageId?: string;
};

export type SourceProposalDTO = {
  id: string;
  url: string;
  title: string;
  status: "proposed" | "approved" | "rejected" | "already_in_knowledge";
  knowledgeSourceId?: string;
  decidedAt?: string;
};

export type ResearchBriefDTO = {
  text: string; // Markdown with [n] markers
  grounded: boolean;
  incomplete: boolean;
  citations: ResearchCitationDTO[];
};

export type ResearchRunDTO = ResearchRunSummaryDTO & {
  scopeNote?: string;
  searchTool: {
    toolId: string;
    toolName: string;
    sourceName: string;
    grant: "auto" | "run_grant";
  };
  limits: ResearchLimits & {
    searchesUsed: number;
    pagesUsed: number;
    limitReached: boolean;
  };
  /** US5 (research R14): optional source finder and fallback reader. */
  finderTool?: {
    toolId: string;
    toolName: string;
    sourceName: string;
    used: boolean;
  };
  readerTool?: { toolId: string; toolName: string; sourceName: string };
  stopRequested: boolean;
  error?: string;
  steps: ResearchStepDTO[];
  /** Number of persisted progress events; the stream route resumes from here. */
  progressIndex: number;
  brief?: ResearchBriefDTO;
  proposals: SourceProposalDTO[];
};

/** One event on GET /api/research/runs/[runId]/stream. */
export type ResearchStreamEvent =
  | { type: "step"; step: ResearchStepDTO }
  | { type: "status"; status: RunStatus; error?: string }
  | { type: "brief-ready" };
