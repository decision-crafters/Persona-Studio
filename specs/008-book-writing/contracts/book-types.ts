/**
 * Type-only contract for 008 (client-safe DTOs). Copied into lib/books/types.ts
 * during implementation. Nothing here carries tokens, credentials, or raw Blob keys.
 */
import type { ArtifactCitationDTO } from "@/lib/artifacts/types";

export type BookKind = "nonfiction" | "fiction";
export type BookStatus = "outline" | "drafting" | "complete";
export type BookMaterialKind = "research_run" | "knowledge_source";
export type BookProposalKind =
  "chapter_draft" | "chapter_revision" | "bible_change";
export type BookProposalStatus =
  "proposed" | "accepted" | "rejected" | "superseded";
export type BookChapterVersionOrigin =
  "draft" | "revision" | "owner_edit" | "restore";
export type StoryBibleEntryKind = "character" | "place" | "world_rule" | "plot";

export type BookSummaryDTO = {
  id: string;
  title: string;
  kind: BookKind;
  status: BookStatus;
  authorPersonaId: string;
  authorPersonaName: string;
  authorPersonaAccent: string;
  chapterCount: number;
  acceptedChapterCount: number;
  updatedAt: string;
};

export type BookMaterialDTO = {
  id: string;
  kind: BookMaterialKind;
  researchRunId?: string;
  knowledgeSourceId?: string;
  label: string;
  removed: boolean;
};

export type BookChapterDTO = {
  id: string;
  position: number;
  title: string;
  outlineNote?: string;
  artifactId?: string;
  currentVersion?: number;
};

export type BookDetailDTO = {
  id: string;
  title: string;
  kind: BookKind;
  status: BookStatus;
  authorPersonaId: string;
  authorPersonaName: string;
  authorPersonaAccent: string;
  audienceNote?: string;
  materials: BookMaterialDTO[];
  chapters: BookChapterDTO[];
  activeDraft?: BookDraftDTO;
  createdAt: string;
  updatedAt: string;
};

export type BookDraftDTO = {
  runId: string;
  bookId: string;
  chapterId: string;
  status: "queued" | "running" | "complete" | "stopped" | "failed";
  instruction?: string;
  baseVersion?: number;
  sectionCount: number;
  createdAt: string;
};

export type BookGapMarkDTO = {
  id: string;
  passage: string;
  reason: string;
};

export type ContinuityFlagDTO = {
  id: string;
  bibleEntryId: string;
  bibleEntryName: string;
  bibleVersion: number;
  passage: string;
  explanation: string;
};

export type BookProposalDTO = {
  id: string;
  bookId: string;
  chapterId?: string;
  kind: BookProposalKind;
  status: BookProposalStatus;
  baseVersion?: number;
  summary?: string;
  sha256: string;
  citations: ArtifactCitationDTO[];
  gapMarks: BookGapMarkDTO[];
  continuityFlags: ContinuityFlagDTO[];
  createdAt: string;
};

/** Streamed on the book page and, when needed, in a draft-related message. */
export type BookProposalPartData = {
  type: "data-book-proposal";
  proposalId: string;
  bookId: string;
  chapterId?: string;
  kind: BookProposalKind;
  title: string;
  summary?: string;
  sha256: string;
  staleBase: boolean;
};

export type StoryBibleEntryDTO = {
  id: string;
  kind: StoryBibleEntryKind;
  name: string;
  sourcePersonaId?: string;
  currentVersion: number;
  body: string;
  updatedAt: string;
};

export type BookCharacterAssignmentDTO = {
  id: string;
  bibleEntryId: string;
  personaId: string;
  personaName: string;
};
