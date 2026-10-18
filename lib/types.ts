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
  personaId: string;
  title: string;
  kind: "pdf" | "text" | "markdown" | "url";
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
  createdAt: string;
};
export type Conversation = {
  id: string;
  personaId: string;
  title: string;
  updatedAt: string;
};
// Structural subset of PersonaUIMessage; mock chat does not load an AI runtime.
export type PersonaMessageMetadata = {
  grounded: boolean;
  status: "complete" | "stopped" | "failed";
  createdAt: string;
  model: string;
  invalidMarkers: string[];
  usage?: { inputTokens?: number; outputTokens?: number };
};
export type CitationPartData = {
  citationId: string;
  n: string;
  kind: "passage" | "tool_result";
  sourceId?: string;
  sourceTitle: string;
  sourceKind: "pdf" | "text" | "markdown" | "url" | "tool";
  location: string;
  passage: string;
  contextBefore?: string;
  contextAfter?: string;
  status: "current" | "changed" | "removed";
  toolCallId?: string;
};
export type CitationDTO = CitationPartData & {
  conversationId: string;
  messageId: string;
  liveChunkAvailable: boolean;
};
export type MessagePart =
  | { type: "text"; text: string }
  | { type: "data-citation"; data: CitationPartData }
  | { type: "tool-call"; toolCallId: string };
export type Message = {
  id: string;
  role: "user" | "assistant" | "system";
  metadata: PersonaMessageMetadata;
  parts: MessagePart[];
};
export type ToolCall = {
  id: string;
  personaId: string;
  toolName: string;
  sourceName: string;
  kind: "read" | "write";
  args: Record<string, unknown>;
  status:
    "pending" | "approved" | "declined" | "running" | "completed" | "failed";
  result?: unknown;
  decidedAt?: string;
};
export type Room = {
  id: string;
  name: string;
  description: string;
  members: string[];
  time: string;
  mode: string;
};
export type RoomTurn = {
  name: string;
  text: string;
  id: string;
  citation?: CitationDTO;
  approval?: boolean;
};
export type EditorTab =
  "soul" | "knowledge" | "memory" | "tools" | "boundaries";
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
};
export type ChatStatus = "idle" | "streaming" | "error";
export type ChatController = {
  messages: Message[];
  status: ChatStatus;
  error: string | null;
  onSend: (text: string) => void;
  onStop: () => void;
  onRetry: () => void;
};
