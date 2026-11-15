import { describe, expect, it } from "vitest";
import {
  DRIVE_FOLDER_MIME,
  driveFileSupport,
  isSupportedDriveMime,
} from "@/lib/server/drive/types";

/** 006 T007, FR-004: exactly four supported types; folders browse but never index. */
describe("Drive supported types", () => {
  it("supports Google Docs, PDF, plain text and Markdown", () => {
    for (const mime of [
      "application/vnd.google-apps.document",
      "application/pdf",
      "text/plain",
      "text/markdown",
      "text/x-markdown",
    ])
      expect(isSupportedDriveMime(mime)).toBe(true);
  });

  it("treats a .md file as Markdown whatever its MIME type", () => {
    expect(
      driveFileSupport({
        title: "Notes.md",
        mimeType: "application/octet-stream",
      }),
    ).toEqual({ supported: true });
  });

  it("marks every other type unsupported", () => {
    for (const mimeType of [
      "application/vnd.google-apps.spreadsheet",
      "application/vnd.google-apps.presentation",
      "image/png",
      "video/mp4",
      "application/vnd.google-apps.shortcut",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ])
      expect(driveFileSupport({ title: "x", mimeType })).toEqual({
        supported: false,
        reason: "unsupported_type",
      });
  });

  it("never indexes a folder", () => {
    expect(isSupportedDriveMime(DRIVE_FOLDER_MIME)).toBe(false);
    expect(
      driveFileSupport({ title: "Folder", mimeType: DRIVE_FOLDER_MIME }),
    ).toEqual({ supported: false, reason: "unsupported_type" });
  });

  it("marks a file over the size limit too large", () => {
    expect(
      driveFileSupport(
        { title: "Big", mimeType: "application/pdf", sizeBytes: 11 },
        10,
      ),
    ).toEqual({ supported: false, reason: "too_large" });
    expect(
      driveFileSupport(
        { title: "Ok", mimeType: "application/pdf", sizeBytes: 10 },
        10,
      ),
    ).toEqual({ supported: true });
  });
});
