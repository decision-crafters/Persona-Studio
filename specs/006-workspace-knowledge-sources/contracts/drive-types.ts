/**
 * Type-only contract for 006 (client-safe DTOs). Copied into lib/drive/types.ts during
 * implementation. Nothing here carries a token, credential or raw Drive response.
 */

export type DriveToolSourceOption = {
  toolSourceId: string;
  name: string;
  status: "connected" | "needs_sign_in" | "drifted" | "error" | "untested";
  /** Required read tools that are off, by name. */
  toolsOff: string[];
  canCreate: boolean; // create_file present and not off
};

export type DriveItemDTO = {
  driveId: string;
  title: string;
  mimeType: string;
  isFolder: boolean;
  modifiedTime: string; // ISO
  sizeBytes?: number;
  viewUrl?: string;
  supported: boolean;
  alreadyAdded: boolean;
  skipReason?: "unsupported_type" | "too_large";
};

export type DrivePendingDTO = {
  id: string;
  selectionTitle: string;
  title: string;
  mimeType: string;
  modifiedTime: string;
};

export type DriveRemovedDTO = {
  sourceId: string;
  title: string;
  reason:
    | "deleted_or_unshared"
    | "moved_out"
    | "trashed"
    | "unsupported_now"
    | "too_large";
  removedAt: string;
};

export type DriveCheckDTO = {
  id: string;
  trigger: "scheduled" | "manual";
  outcome: "running" | "complete" | "partial" | "paused" | "failed";
  startedAt: string;
  finishedAt?: string;
  changed: number;
  removed: number;
  addedPending: number;
  skipped: number;
  reason?: string;
};

export type DriveStatusDTO = {
  autoCheck: boolean;
  nextCheckAt?: string;
  lastChecks: DriveCheckDTO[];
  pausedReason?: string;
  pendingCount: number;
  removed: DriveRemovedDTO[];
};

/** Extra fields on a knowledge source DTO when kind = "drive". */
export type DriveSourceFields = {
  driveViewUrl: string;
  driveModifiedTime: string;
  lastCheckedAt?: string;
};

/** Added to 001's CitationDTO for Drive sources (research R6). */
export type DriveCitationFields = {
  sourceLink?: string; // "Open in Google Drive"
};

export type DriveDocumentPreviewDTO = {
  creationId: string;
  origin: "reply" | "brief" | "owner_text" | "persona_proposal";
  title: string;
  parentId: string | null;
  parentTitle: string; // "My Drive" when null
  docType: "doc" | "sheet";
  /** The exact content that will be created, Sources section included. */
  content: string;
  sourceCount: number;
};
