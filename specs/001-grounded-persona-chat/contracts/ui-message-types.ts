/**
 * Type-only contract for chat messages exchanged between app/api/chat and the client.
 * The implementation imports these from `lib/chat/types.ts`. The zod schemas
 * (`dataSchemas`, `metadataSchema`) passed to `validateUIMessages` must mirror them.
 * Follows the AI SDK `UIMessage<Metadata, DataParts, Tools>` generics as documented for
 * AI SDK UI. Re-check the generic order against the installed `ai@^7.0.137` types during implementation.
 */
import type { UIMessage } from "ai";

export type CitationStatus = "current" | "changed" | "removed";

export type CitationPartData = {
  citationId: string;
  n: string; // '1'..'8' or 'T1'..'Tk', the marker label shown in text
  kind: "passage" | "tool_result";
  sourceId?: string;
  sourceTitle: string;
  sourceKind: "pdf" | "text" | "markdown" | "url" | "tool";
  location: string; // e.g. 'p. 4', '§ Setting › Weather'
  passage: string; // captured snapshot (FR-013)
  contextBefore?: string;
  contextAfter?: string;
  toolCallId?: string;
  status: CitationStatus; // computed at write time; re-computed by getCitation on open
};

export type RetrievalPartData = {
  searched: number;
  sources: number;
  mode: "hybrid" | "lexical";
};

export type MemoryProposalPartData = {
  memoryId: string;
  text: string;
  status: "proposed" | "accepted" | "rejected";
  /** The user message the proposal came from (spec US4 AS1; roadmap C-12, 2026-11-05). */
  originMessageId?: string;
  /** An accepted memory already says much the same (spec edge case; C-12). */
  similarExists?: boolean;
};

/** A tool source that couldn't be reached for this reply (T085). */
export type ToolSourceErrorPartData = {
  sourceName: string;
  message: string;
};

export type PersonaDataParts = {
  citation: CitationPartData;
  retrieval: RetrievalPartData;
  "memory-proposal": MemoryProposalPartData;
  "tool-source-error": ToolSourceErrorPartData;
};

export type PersonaMessageMetadata = {
  grounded: boolean;
  invalidMarkers: string[];
  model: string; // 'provider:model'
  status: "complete" | "stopped" | "failed";
  createdAt: string; // ISO; rendered in the user's local time
  usage?: { inputTokens?: number; outputTokens?: number };
};

/** Descriptor attached to approval requests (AI SDK `approvalDescriptor`). */
export type ApprovalDescriptor = {
  personaId: string;
  personaName: string;
  toolSourceName: string;
  toolName: string;
  kind: "read" | "write" | "unknown";
  /** Set by the server when it records the owner's decision (T085). */
  decidedAt?: string;
  decidedBy?: "you";
};

/** MCP tools are dynamic; the only static tool is propose_memory. */
export type PersonaTools = {
  propose_memory: {
    input: { text: string };
    output: { proposalId: string; status: "pending_user_approval" };
  };
};

export type PersonaUIMessage = UIMessage<
  PersonaMessageMetadata,
  PersonaDataParts,
  PersonaTools
>;

/** DTO returned by getCitation (server-actions.md) for the source panel. */
export type CitationDTO = CitationPartData & {
  conversationId: string;
  messageId: string;
  liveChunkAvailable: boolean; // whether "view whole document" can load the live source
};
