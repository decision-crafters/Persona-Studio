/**
 * Which Drive files 006 can index (FR-004, research R2). Pure: no I/O, so the browser
 * picker's labels and the server's checks share one rule.
 */
export const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";

export const SUPPORTED_DRIVE_MIME_TYPES = [
  "application/vnd.google-apps.document",
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/x-markdown",
] as const;

export type DriveSkipReason = "unsupported_type" | "too_large";

export function isSupportedDriveMime(mimeType: string): boolean {
  return (SUPPORTED_DRIVE_MIME_TYPES as readonly string[]).includes(mimeType);
}

export function isDriveFolder(mimeType: string): boolean {
  return mimeType === DRIVE_FOLDER_MIME;
}

/**
 * Whether a Drive file can become knowledge. A `.md` title counts as Markdown whatever
 * MIME type Drive reports. `maxBytes` is 001's file limit (`maxUploadBytes()`); when it
 * is omitted, size isn't checked here.
 */
export function driveFileSupport(
  file: { title: string; mimeType: string; sizeBytes?: number },
  maxBytes?: number,
): { supported: true } | { supported: false; reason: DriveSkipReason } {
  const markdownByName =
    /\.md$/i.test(file.title) && !isDriveFolder(file.mimeType);
  if (!isSupportedDriveMime(file.mimeType) && !markdownByName)
    return { supported: false, reason: "unsupported_type" };
  if (
    maxBytes !== undefined &&
    file.sizeBytes !== undefined &&
    file.sizeBytes > maxBytes
  )
    return { supported: false, reason: "too_large" };
  return { supported: true };
}
