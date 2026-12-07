/**
 * Chat message types shared by app/api/chat and the client
 * (copied from specs/001-grounded-persona-chat/contracts/ui-message-types.ts).
 * The zod schemas below mirror them for validateUIMessages.
 */
import { STOP_REASONS, type StopReason } from "./stop-reason";
import {
  MOVES,
  UPTAKE_NOTES,
  type Move,
  type UptakeNote,
} from "./uptake-header";
import type { UIMessage } from "ai";
import { z } from "zod";
import type { ArtifactProposalPartData } from "@/lib/artifacts/types";
export type { ArtifactProposalPartData };
export type CitationStatus = "current" | "changed" | "removed";

export type CitationPartData = {
  citationId: string;
  n: string; // '1'..'8' or 'T1'..'Tk', the marker label shown in text
  kind: "passage" | "tool_result";
  sourceId?: string;
  sourceTitle: string;
  sourceKind: "pdf" | "text" | "markdown" | "url" | "drive" | "tool";
  location: string; // e.g. 'p. 4', '§ Setting › Weather'
  passage: string; // captured snapshot (FR-013)
  contextBefore?: string;
  contextAfter?: string;
  toolCallId?: string;
  sourceVersion?: number; // source version the passage was captured from (snapshot viewer)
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
  /** "deleted": accepted, later deleted in the Memory tab (C-12(b), additive; R6). */
  status: "proposed" | "accepted" | "rejected" | "deleted";
  /** The user message the proposal came from (spec US4 AS1; roadmap C-12, 2026-11-05). */
  originMessageId?: string;
  /** An accepted memory already says much the same (spec edge case; C-12). */
  similarExists?: boolean;
  /**
   * What prompted the proposal: the user's message, a knowledge passage, a tool result,
   * or the persona's own suggestion (009 FR-019a, threat-model I5; additive per C-12(b)).
   */
  originKind?: "message" | "passage" | "tool" | "model";
  /** "partial": likely a paraphrase of a passage or tool result (owner review of #27). */
  originMatch?: "partial";
  /** Passage source title or tool result label. */
  originLabel?: string;
  /** A short quote from the source that prompted it. */
  originExcerpt?: string;
};

/** A tool source that couldn't be reached for this reply (T085). */
export type ToolSourceErrorPartData = {
  sourceName: string;
  message: string;
  /** 010 FR-010: the source's OAuth sign-in needs the owner again. */
  signIn?: boolean;
};

/** 012 FR-039: a schedule the persona proposed; the owner edits, accepts or rejects it. */
export type ScheduleProposalPartData = {
  proposalId: string;
  action: "create" | "update";
  status: "proposed" | "accepted" | "rejected";
  /** For an update: the schedule it would change. */
  scheduleId?: string;
  /** The proposed settings. */
  proposed: Record<string, unknown>;
  /** For an update: the settings it would replace (the "before" on the card). */
  current?: Record<string, unknown>;
};

/** 006 US5: a Drive document the persona proposed; the owner approves or declines it. */
export type DriveDocumentProposalPartData = {
  creationId: string;
  title: string;
  /** The exact content that would be saved, Sources section included. */
  content: string;
  sourceCount: number;
  status: "proposed" | "prepared" | "created" | "failed" | "declined";
};

export type PersonaDataParts = {
  citation: CitationPartData;
  retrieval: RetrievalPartData;
  "memory-proposal": MemoryProposalPartData;
  "schedule-proposal": ScheduleProposalPartData;
  "drive-document-proposal": DriveDocumentProposalPartData;
  "artifact-proposal": ArtifactProposalPartData;
  "tool-source-error": ToolSourceErrorPartData;
};

export type PersonaMessageMetadata = {
  grounded: boolean;
  invalidMarkers: string[];
  model: string; // 'provider:model'
  status: "complete" | "stopped" | "failed";
  createdAt: string; // ISO; rendered in the user's local time
  usage?: { inputTokens?: number; outputTokens?: number };
  /** 012: set on a scheduled run's first message (its instructions). */
  trigger?: "schedule";
  /** 002: the room round a message belongs to, and a reply's turn in it. */
  roomRoundId?: string;
  roomTurn?: "open" | "reply" | "close";
  /**
   * #18: set only on an ungrounded reply to a question, with no passages, tool results or
   * proposals. True when it says the persona's sources don't cover it; false when it
   * answered anyway, which the page marks as not from the persona's sources.
   */
  refusal?: boolean;
  /** #77: the round went on without this speaker's reply; the message is empty. */
  notAnswered?: boolean;
  /** #83: why a room reply stopped before it finished. */
  stopReason?: StopReason;
  /**
   * 021 (contracts/uptake.md): what a room reply's header left behind. `uptakeRaw` is the
   * header as written, when no uptake was recorded from it.
   */
  uptakeRaw?: string;
  uptakeNotes?: UptakeNote[];
  uptake?: {
    turn: string;
    messageId: string;
    quote: string;
    move: Move;
    restatement: string;
    supported: boolean;
  };
  restatementsShown?: string[];
  corrections?: { messageId: string; text: string }[];
  correctionsUnread?: string[] | "all";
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
  decidedBy?: "you" | "session";
  /**
   * 027 (research R7): what choosing "allow for the rest of this session" would give, counting
   * this card's call; null or absent when the card offers no grant. Display only: the server
   * re-checks everything when the owner decides.
   */
  grantOffer?: { allowance: number } | null;
  /** 027: why this call got a card although its tool has a grant. */
  earlyReason?: "copied_passage" | "too_long" | "allowance_used";
  /** 027: on a decided card the owner asked to allow for the session: whether it was. */
  grant?: "made" | "not_made";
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
  /** 006 FR-006: the Drive file's link, for "Open in Google Drive" (Drive sources only). */
  sourceLink?: string;
};

const sourceKind = z.enum(["pdf", "text", "markdown", "url", "drive", "tool"]);
export const citationPartSchema = z.object({
  citationId: z.string(),
  n: z.string(),
  kind: z.enum(["passage", "tool_result"]),
  sourceId: z.string().optional(),
  sourceTitle: z.string(),
  sourceKind,
  location: z.string(),
  passage: z.string(),
  contextBefore: z.string().optional(),
  contextAfter: z.string().optional(),
  status: z.enum(["current", "changed", "removed"]),
  toolCallId: z.string().optional(),
  sourceVersion: z.number().optional(),
});
export const dataSchemas = {
  citation: citationPartSchema,
  retrieval: z.object({
    searched: z.number(),
    sources: z.number(),
    mode: z.enum(["hybrid", "lexical"]),
  }),
  "memory-proposal": z.object({
    memoryId: z.string(),
    text: z.string(),
    status: z.enum(["proposed", "accepted", "rejected", "deleted"]),
    originMessageId: z.string().optional(),
    similarExists: z.boolean().optional(),
    originKind: z.enum(["message", "passage", "tool", "model"]).optional(),
    originMatch: z.literal("partial").optional(),
    originLabel: z.string().max(300).optional(),
    originExcerpt: z.string().max(300).optional(),
  }),
  "schedule-proposal": z.object({
    proposalId: z.string(),
    action: z.enum(["create", "update"]),
    status: z.enum(["proposed", "accepted", "rejected"]),
    scheduleId: z.string().optional(),
    proposed: z.record(z.string(), z.unknown()),
    current: z.record(z.string(), z.unknown()).optional(),
  }),
  "drive-document-proposal": z.object({
    creationId: z.string(),
    title: z.string().max(200),
    content: z.string(),
    sourceCount: z.number().int().min(0),
    status: z.enum(["proposed", "prepared", "created", "failed", "declined"]),
  }),
  "artifact-proposal": z.object({
    proposalId: z.string(),
    action: z.enum(["create", "revise"]),
    targetArtifactId: z.string().optional(),
    targetTitle: z.string().optional(),
    baseVersion: z.number().int().optional(),
    type: z.enum([
      "markdown",
      "pdf",
      "write_tool_file",
      "research_brief",
      "book_chapter",
    ]),
    title: z.string().max(200),
    summary: z.string().max(500).optional(),
    content: z.string(),
    diffPreview: z
      .array(
        z.object({
          kind: z.enum(["context", "add", "remove"]),
          text: z.string(),
          leftLine: z.number().int().optional(),
          rightLine: z.number().int().optional(),
        }),
      )
      .optional(),
    citationCount: z.number().int().min(0),
    status: z.enum(["proposed", "approved", "declined"]),
    createdArtifactId: z.string().optional(),
    createdVersion: z.number().int().optional(),
  }),
  "tool-source-error": z.object({
    sourceName: z.string(),
    message: z.string(),
    signIn: z.boolean().optional(),
  }),
};
export const metadataSchema = z.object({
  grounded: z.boolean(),
  invalidMarkers: z.array(z.string()),
  model: z.string(),
  status: z.enum(["complete", "stopped", "failed"]),
  createdAt: z.string(),
  usage: z
    .object({
      inputTokens: z.number().optional(),
      outputTokens: z.number().optional(),
    })
    .optional(),
  trigger: z.literal("schedule").optional(),
  /** 002: the room round a message belongs to, and a reply's turn in it. */
  roomRoundId: z.string().optional(),
  roomTurn: z.enum(["open", "reply", "close"]).optional(),
  refusal: z.boolean().optional(),
  notAnswered: z.boolean().optional(),
  stopReason: z.enum(STOP_REASONS).optional(),
  // 021: unknown fields would be dropped when a message is validated.
  uptakeRaw: z.string().optional(),
  uptakeNotes: z.array(z.enum(UPTAKE_NOTES)).optional(),
  uptake: z
    .object({
      turn: z.string(),
      messageId: z.string(),
      quote: z.string(),
      move: z.enum(MOVES),
      restatement: z.string(),
      supported: z.boolean(),
    })
    .optional(),
  restatementsShown: z.array(z.string()).optional(),
  corrections: z
    .array(z.object({ messageId: z.string(), text: z.string() }))
    .optional(),
  correctionsUnread: z
    .union([z.array(z.string()), z.literal("all")])
    .optional(),
});
