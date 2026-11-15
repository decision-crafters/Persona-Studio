import "server-only";
import { randomUUID } from "node:crypto";
import type { Db } from "../db/client";
import { getBlobStore, maxUploadBytes } from "../blob";
import { enqueueIngest } from "../queue";
import { insertSource } from "../repos/knowledge";
import { insertDriveFile } from "../repos/drive";
import type { DriveFile, DriveSession } from "./client";

/** `drive/{ownerId}/{personaId}/{sourceId}/v{n}.txt`: one text file per indexed version. */
export function driveVersionPath(
  ownerId: string,
  personaId: string,
  sourceId: string,
  version: number,
) {
  return `drive/${ownerId}/${personaId}/${sourceId}/v${version}.txt`;
}

export type DriveTextResult =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; reason: "unreadable" | "too_large" };

/**
 * Reads a Drive file's text with read_file_content (research R2). Empty text, text Drive
 * can't produce, and text over 001's file limit are refused whole: nothing partial is
 * ever indexed.
 */
export async function readDriveText(
  session: DriveSession,
  fileId: string,
): Promise<DriveTextResult> {
  const content = await session.readContent(fileId);
  if (!("text" in content)) return { ok: false, reason: "unreadable" };
  const bytes = new TextEncoder().encode(content.text);
  if (bytes.byteLength > maxUploadBytes())
    return { ok: false, reason: "too_large" };
  return { ok: true, bytes };
}

/**
 * Creates a Drive knowledge source from text already read: stores version 1, inserts the
 * source and its drive_files row, and queues 001's ingestion. The caller has checked the
 * owner's confirmation, the source limit and the rate limit.
 */
export async function createDriveSource(
  db: Db,
  ownerId: string,
  input: {
    personaId: string;
    toolSourceId: string;
    file: DriveFile;
    viewUrl: string;
    bytes: Uint8Array;
  },
) {
  const sourceId = randomUUID();
  const blobPath = driveVersionPath(ownerId, input.personaId, sourceId, 1);
  await getBlobStore().put(blobPath, input.bytes, "text/plain");
  const source = await insertSource(db, ownerId, {
    id: sourceId,
    personaId: input.personaId,
    kind: "drive",
    title: input.file.title,
    blobPath,
    byteSize: input.bytes.byteLength,
  });
  await insertDriveFile(db, ownerId, {
    sourceId,
    personaId: input.personaId,
    toolSourceId: input.toolSourceId,
    driveFileId: input.file.id,
    title: input.file.title,
    mimeType: input.file.mimeType,
    viewUrl: input.viewUrl,
    modifiedTime: new Date(input.file.modifiedTime),
  });
  await enqueueIngest({
    v: 1,
    ownerId,
    personaId: input.personaId,
    sourceId,
    sourceVersion: source.version,
    reason: "upload",
  });
  return source;
}
