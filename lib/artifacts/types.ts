/**
 * Type-only contract for 011 (client-safe DTOs). Copied into lib/artifacts/types.ts
 * during implementation. Nothing here carries tokens, credentials, or raw Blob keys.
 */

export type ArtifactType =
  "markdown" | "pdf" | "write_tool_file" | "research_brief" | "book_chapter";

/**
 * How the artifact itself originated. `skill_run` is reserved for 013
 * (roadmap Q19). 011 does not populate it; there is no skill-run FK or
 * implementation in this spec. If 013 later uses it, files still enter
 * Artifacts only via proposal tools or "Save to Artifacts".
 */
export type ArtifactOrigin =
  | "chat"
  | "research_run"
  | "book_chapter"
  | "upload"
  | "owner_edit"
  | "skill_run";

export type ArtifactVersionOrigin =
  | "persona_proposal"
  | "owner_save"
  | "owner_upload"
  | "owner_edit"
  | "research_brief"
  | "book_chapter"
  | "write_tool"
  | "restore";

export type ArtifactSummaryDTO = {
  id: string;
  personaId: string;
  personaName: string;
  personaAccent: string;
  type: ArtifactType;
  origin: ArtifactOrigin;
  /** Reserved for 013 (roadmap Q19). Null in 011. */
  skillRunId?: string;
  skillName?: string;
  skillVersion?: string;
  title: string;
  currentVersion: number;
  mimeType: string;
  byteSize: number;
  citationCount: number;
  hasLinkedRun: boolean;
  runId?: string;
  createdAt: string;
  updatedAt: string;
};

export type ArtifactCitationDTO = {
  id: string;
  n: string;
  kind: "passage" | "tool_result";
  sourceId?: string;
  sourceVersion?: number;
  sourceTitle: string;
  sourceKind: string;
  sourceLink?: string;
  location: string;
  passage: string;
  contextBefore: string;
  contextAfter: string;
  status: "current" | "changed" | "removed" | "captured";
};

/** `captured`: a web page a research brief quoted, which the persona doesn't keep. */
export const CITATION_STATUS_LABEL: Record<
  ArtifactCitationDTO["status"],
  string
> = {
  current: "Active",
  changed: "Changed",
  removed: "Removed",
  captured: "Captured from the web",
};

export type ArtifactVersionDTO = {
  id: string;
  version: number;
  origin: ArtifactVersionOrigin;
  summary?: string;
  filename: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
  model?: string;
  createdAt: string;
  citationCount: number;
};

export type ArtifactDetailDTO = {
  artifact: ArtifactSummaryDTO;
  version: ArtifactVersionDTO;
  /** UTF-8 text content when mimeType is text/markdown or text/plain; null for binary (e.g. PDF). */
  textContent: string | null;
  /** True if textContent was truncated for inline preview (full file available via download). */
  previewTruncated: boolean;
  citations: ArtifactCitationDTO[];
  versions: ArtifactVersionDTO[];
  notionExports: ArtifactNotionExportSummaryDTO[];
};

export type DiffHunkLine = {
  kind: "context" | "add" | "remove";
  text: string;
  leftLine?: number;
  rightLine?: number;
};

export type ArtifactVersionDiffDTO = {
  artifactId: string;
  left: ArtifactVersionDTO;
  right: ArtifactVersionDTO;
  mode: "text" | "binary";
  lines?: DiffHunkLine[];
  truncated?: boolean;
};

export type NotionToolSourceOption = {
  toolSourceId: string;
  name: string;
  status: "connected" | "needs_sign_in" | "drifted" | "error" | "untested";
  canCreate: boolean;
  reason?: string;
};

export type NotionParentCandidateDTO = {
  id: string;
  title: string;
  kind: "page" | "database" | "teamspace";
  url?: string;
};

export type ArtifactNotionPreviewDTO = {
  exportId: string;
  artifactId: string;
  version: number;
  title: string;
  parentId: string | null;
  parentTitle: string;
  content: string;
  sourceCount: number;
};

export type ArtifactNotionExportSummaryDTO = {
  id: string;
  artifactVersion: number | null;
  title: string;
  parentTitle: string;
  status:
    "proposed" | "prepared" | "creating" | "created" | "failed" | "declined";
  createdPageUrl?: string;
  error?: string;
  createdAt: string;
};

/** Added to PersonaDataParts in lib/chat/types.ts for persona artifact proposal cards. */
export type ArtifactProposalPartData = {
  proposalId: string;
  action: "create" | "revise";
  targetArtifactId?: string;
  targetTitle?: string;
  baseVersion?: number;
  type: ArtifactType;
  title: string;
  summary?: string;
  /** Exact proposed Markdown/text content. */
  content: string;
  /** For action = 'revise': diff lines against current version when available. */
  diffPreview?: DiffHunkLine[];
  citationCount: number;
  status: "proposed" | "approved" | "declined";
  createdArtifactId?: string;
  createdVersion?: number;
};
