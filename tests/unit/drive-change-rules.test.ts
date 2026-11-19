import { describe, expect, it } from "vitest";
import {
  classifyFileCheck,
  nextCheckDelayMs,
} from "@/lib/server/drive/change-rules";

/**
 * 006 T026 (US2, FR-008, FR-009, FR-011, FR-017, SC-004): how one file's check result
 * becomes an action. A source is removed only on evidence the file is gone or no longer
 * supported; sign-in, drift and limits never remove anything.
 */
const stored = { modifiedTime: new Date("2026-11-01T10:00:00.000Z") };
const file = (
  over: Partial<{
    modifiedTime: string;
    mimeType: string;
    title: string;
    trashed: boolean;
  }> = {},
) => ({
  file: {
    title: "Keeper's log",
    mimeType: "application/vnd.google-apps.document",
    modifiedTime: "2026-11-01T10:00:00.000Z",
    ...over,
  },
});

describe("Drive change rules", () => {
  it("removes a trashed file as trashed (Google still returns it; live check L6)", () => {
    expect(classifyFileCheck(stored, file({ trashed: true }))).toEqual({
      kind: "remove",
      reason: "trashed",
    });
  });

  it("leaves an unchanged file alone", () => {
    expect(classifyFileCheck(stored, file())).toEqual({ kind: "unchanged" });
  });

  it("reindexes a file with a newer modifiedTime", () => {
    expect(
      classifyFileCheck(
        stored,
        file({ modifiedTime: "2026-11-02T08:00:00.000Z" }),
      ),
    ).toEqual({ kind: "reindex" });
  });

  it("doesn't reindex an older or equal modifiedTime", () => {
    expect(
      classifyFileCheck(
        stored,
        file({ modifiedTime: "2026-10-30T08:00:00.000Z" }),
      ),
    ).toEqual({ kind: "unchanged" });
  });

  it("removes a file that's gone or no longer shared", () => {
    expect(classifyFileCheck(stored, { error: "file_gone" })).toEqual({
      kind: "remove",
      reason: "deleted_or_unshared",
    });
  });

  it("removes a file whose type is no longer supported", () => {
    expect(
      classifyFileCheck(
        stored,
        file({
          mimeType: "application/vnd.google-apps.spreadsheet",
          modifiedTime: "2026-11-02T08:00:00.000Z",
        }),
      ),
    ).toEqual({ kind: "remove", reason: "unsupported_now" });
  });

  it("pauses, never removes, on sign-in, drift, off or missing tools", () => {
    for (const error of [
      "sign_in_needed",
      "drive_tool_drifted",
      "drive_tool_off",
      "drive_tool_missing",
    ] as const)
      expect(classifyFileCheck(stored, { error })).toMatchObject({
        kind: "pause",
      });
  });

  it("stops for now on limits and outages, removing nothing", () => {
    for (const error of [
      "drive_limit",
      "rate_limited",
      "drive_unavailable",
      "drive_unexpected_response",
    ] as const)
      expect(classifyFileCheck(stored, { error })).toMatchObject({
        kind: "partial",
      });
  });

  it("schedules the next check 24 h after complete and 30 min otherwise", () => {
    expect(nextCheckDelayMs("complete")).toBe(24 * 60 * 60_000);
    expect(nextCheckDelayMs("partial")).toBe(30 * 60_000);
    expect(nextCheckDelayMs("paused")).toBe(30 * 60_000);
    expect(nextCheckDelayMs("failed")).toBe(30 * 60_000);
  });
});
