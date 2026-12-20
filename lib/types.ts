import type { ToolDecision } from "./tool-calls";

export type Persona = {
  id: string;
  slug: string;
  name: string;
  identity: string;
  backstory: string;
  values: string[];
  voiceGuide: string;
  warmth: number;
  directness: number;
  avatar:
    { kind: "preset"; index: number } | { kind: "image"; blobPath: string };
  accent: string;
  boundaries: string[];
  chatModel?: string;
  createdAt: string;
  updatedAt: string;
  version: number;
};
export type KnowledgeSource = {
  id: string;
  url?: string;
  personaId: string;
  title: string;
  kind: "pdf" | "text" | "markdown" | "url" | "drive";
  /** 006: a Drive source's link to the file. */
  driveViewUrl?: string;
  status: "queued" | "processing" | "ready" | "failed" | "deleted";
  error?: string;
  passageCount: number;
  createdAt: string;
  version: number;
};
export type Tool = {
  id: string;
  name: string;
  description: string;
  kind: "read" | "write" | "unknown";
  permission: "auto" | "approval" | "off";
};
export type ToolSource = {
  id: string;
  personaId: string;
  name: string;
  url: string;
  status: "connected" | "error" | "checking";
  tools: Tool[];
};
export type MemoryItem = {
  id: string;
  personaId: string;
  text: string;
  status: "proposed" | "accepted" | "rejected";
  visibility: "private";
  originMessageId?: string;
  /** Live memories: the start of the message it came from, and where to find it. */
  originText?: string;
  originConversationId?: string;
  createdAt: string;
  decidedAt?: string;
};
export type Conversation = {
  id: string;
  personaId: string;
  title: string;
  updatedAt: string;
  /** 012: the conversation of a scheduled run. */
  scheduled?: boolean;
};
import type {
  CitationDTO,
  CitationPartData,
  ArtifactProposalPartData,
  DriveDocumentProposalPartData,
  MemoryProposalPartData,
  PersonaMessageMetadata,
  ScheduleProposalPartData,
} from "./chat/types";
export type {
  CitationDTO,
  CitationPartData,
  ArtifactProposalPartData,
  DriveDocumentProposalPartData,
  MemoryProposalPartData,
  PersonaMessageMetadata,
  ScheduleProposalPartData,
  PersonaUIMessage,
} from "./chat/types";
// UI view model of a PersonaUIMessage (see lib/chat/to-view.ts); the mock chat uses it directly.
export type MessagePart =
  | { type: "text"; text: string }
  | { type: "data-citation"; data: CitationPartData }
  | { type: "tool-call"; toolCallId: string }
  | {
      type: "data-retrieval";
      data: { searched: number; sources: number; mode: "hybrid" | "lexical" };
    }
  | { type: "source-document"; sourceId: string; title: string }
  | {
      type: "data-tool-source-error";
      data: { sourceName: string; message: string; signIn?: boolean };
    }
  | { type: "data-memory-proposal"; data: MemoryProposalPartData }
  | { type: "data-schedule-proposal"; data: ScheduleProposalPartData }
  | {
      type: "data-drive-document-proposal";
      data: DriveDocumentProposalPartData;
    }
  | {
      type: "data-artifact-proposal";
      data: ArtifactProposalPartData;
    };
export type Message = {
  id: string;
  role: "user" | "assistant" | "system";
  metadata: PersonaMessageMetadata;
  parts: MessagePart[];
};
export type ToolCall = {
  id: string;
  /** Live calls: the AI SDK approval id answered with addToolApprovalResponse. */
  approvalId?: string;
  personaId: string;
  /** The requesting persona, as recorded by the server (FR-022). */
  personaName?: string;
  toolName: string;
  sourceName: string;
  kind: "read" | "write";
  args: Record<string, unknown>;
  status:
    "pending" | "approved" | "declined" | "running" | "completed" | "failed";
  result?: unknown;
  error?: string;
  decidedAt?: string;
  /**
   * 012: who decided the call: the owner on its card, a schedule's pre-approval, or the
   * approval deadline (expired, nothing ran). Absent in demo data.
   */
  /** "automatic": approved without a card, by nothing the server lists (022). */
  decidedBy?:
    "owner" | "schedule" | "room" | "session" | "deadline" | "automatic";
  /** The fixed reason shown for a schedule's or the deadline's decision. */
  decisionNote?: string;
  /** 027: why a waiting card came back under a session grant (FR-010, FR-011). */
  earlyNote?: string;
  /** 027: the calls a session grant on this waiting card would allow; unset, no offer. */
  grantOffer?: number;
};
export type Room = {
  id: string;
  name: string;
  description: string;
  members: string[];
  time: string;
  mode: string;
  /** Last message preview, when the room has one. */
  lastMessage?: string;
};
export type RoomTurn = {
  name: string;
  text: string;
  id: string;
  citation?: CitationDTO;
  approval?: boolean;
};
export type EditorTab =
  | "soul"
  | "knowledge"
  | "memory"
  | "tools"
  | "schedules"
  | "boundaries"
  | "versions";
export type PersonaData = {
  persona: Persona;
  knowledge: KnowledgeSource[];
  toolSources: ToolSource[];
  memories: MemoryItem[];
  conversations: Conversation[];
  messages: Record<string, Message[]>;
  citations: CitationDTO[];
  toolCalls: ToolCall[];
  mockReply: string;
  pendingUpdates: number;
  /** True when the persona is stored in Postgres (not demo or session-only). */
  live?: boolean;
  cardClass?: "sage" | "blue" | "rose" | "amber" | "stone";
};
export type StudioViewer = {
  name: string;
  initials: string;
  workspace: string;
  plan: string;
};
export type StudioData = {
  viewer: StudioViewer;
  personas: Record<string, PersonaData>;
  rooms: Room[];
  roomTurns: Record<string, RoomTurn[]>;
  /** How knowledge files are uploaded: presigned Vercel Blob or the local dev store. */
  uploadMode?: "blob" | "local";
  /** Later-phase areas, off until built (001 T108, `workspace_settings.features`). */
  features?: { rooms: boolean; evolution: boolean };
};
export type ChatStatus = "idle" | "streaming" | "error";
export type ChatController = {
  messages: Message[];
  status: ChatStatus;
  error: string | null;
  onSend: (text: string) => void;
  onStop: () => void;
  onRetry: () => void;
  /** Live chat: tool calls derived from the messages (T084). Demo chat uses PersonaData.toolCalls. */
  toolCalls?: ToolCall[];
  /** Live chat: answers an approval card with addToolApprovalResponse. */
  onDecide?: (toolCallId: string, decision: ToolDecision) => void;
};
