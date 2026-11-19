import type { DriveErrorCode } from "./client";
import { driveFileSupport } from "./types";

/**
 * How one Drive file's check result becomes an action (006 research R3,
 * contracts/check-engine.md). Pure, so the rules that protect sources (SC-004) are tested
 * on their own: a source is removed only on evidence that the file is gone or no longer
 * supported; a sign-in problem, drift, a turned-off tool, a limit or an outage never
 * removes anything.
 */
export type RemovedReason =
  | "deleted_or_unshared"
  | "moved_out"
  | "trashed"
  | "unsupported_now"
  | "too_large";

export type FileDecision =
  | { kind: "unchanged" }
  | { kind: "reindex" }
  | { kind: "remove"; reason: RemovedReason }
  | { kind: "pause"; code: DriveErrorCode }
  | { kind: "partial"; code: DriveErrorCode };

export type CheckOutcome =
  "running" | "complete" | "partial" | "paused" | "failed";

const PAUSE: DriveErrorCode[] = [
  "sign_in_needed",
  "drive_tool_drifted",
  "drive_tool_off",
  "drive_tool_missing",
];

export function classifyFileCheck(
  stored: { modifiedTime: Date },
  result:
    | {
        file: {
          title: string;
          mimeType: string;
          modifiedTime: string;
          trashed?: boolean;
        };
      }
    | { error: DriveErrorCode },
): FileDecision {
  if ("error" in result) {
    if (result.error === "file_gone")
      return { kind: "remove", reason: "deleted_or_unshared" };
    if (PAUSE.includes(result.error))
      return { kind: "pause", code: result.error };
    return { kind: "partial", code: result.error };
  }
  const { file } = result;
  // Google still returns a trashed file from get_file_metadata (006 live check L6).
  if (file.trashed) return { kind: "remove", reason: "trashed" };
  if (
    !driveFileSupport({ title: file.title, mimeType: file.mimeType }).supported
  )
    return { kind: "remove", reason: "unsupported_now" };
  const modified = Date.parse(file.modifiedTime);
  if (Number.isFinite(modified) && modified > stored.modifiedTime.getTime())
    return { kind: "reindex" };
  return { kind: "unchanged" };
}

const HOUR = 60 * 60_000;

/** When the next automatic check is due after a check ends this way. */
export function nextCheckDelayMs(outcome: CheckOutcome): number {
  return outcome === "complete" ? 24 * HOUR : 30 * 60_000;
}
