import "server-only";
import { z } from "zod";
import type { Db } from "../db/client";
import { fail, ok, type ActionResult } from "../actions/result";
import { maxUploadBytes } from "../blob";
import { newSourceRefusal } from "../knowledge-service";
import { getPersona } from "../repos/personas";
import {
  getToolSource,
  listToolSources,
  listToolsForSource,
  type ToolSourceRow,
} from "../repos/tools";
import { listSources } from "../repos/knowledge";
import {
  addSelectionFile,
  deleteDriveFile,
  findDriveFile,
  insertSelection,
  listDriveFiles,
} from "../repos/drive";
import type { DriveItemDTO, DriveToolSourceOption } from "@/lib/drive/types";
import {
  DriveError,
  withDriveSession,
  type DriveFile,
  type DriveSession,
} from "./client";
import { createDriveSource, readDriveText } from "./index-file";
import { ensureCheckSettings } from "./status";
import { DRIVE_REQUIRED_READ_TOOLS, isDriveToolSource } from "./recognize";
import { driveFileSupport, isDriveFolder } from "./types";

/**
 * Browsing and adding Drive files (006 US1, contracts/server-actions.md). Services take
 * `(db, ownerId, input)`, validate with zod, and return ActionResult. Every file that
 * becomes knowledge traces to the owner's confirmation: a `file` selection with
 * `confirmed_at` (FR-002, SC-002).
 */

/** Tools 006 reads with; the picker's first view also needs list_recent_files. */
const READ_TOOLS = [...DRIVE_REQUIRED_READ_TOOLS, "list_recent_files"];

const DRIVE_ID = z.string().regex(/^[A-Za-z0-9_-]{10,200}$/, "Not a Drive id");

/** Maps a Drive client error to the action result the owner sees. */
export function driveFailure(e: unknown): ActionResult<never> {
  if (!(e instanceof DriveError)) throw e;
  switch (e.code) {
    case "invalid_input":
      return fail("invalid_input", e.message);
    case "drive_tool_missing":
      return fail("not_found", e.message);
    case "rate_limited":
    case "drive_limit":
      return fail("rate_limited", e.message);
    case "file_gone":
      return fail("not_found", e.message);
    default:
      return fail("tool_source_unreachable", e.message, { hint: e.code });
  }
}

/** Drive file ids whose source is still in the persona's knowledge. */
async function activeDriveFileIds(db: Db, ownerId: string, personaId: string) {
  const live = new Set(
    (await listSources(db, ownerId, personaId)).map((s) => s.id),
  );
  return new Set(
    (await listDriveFiles(db, ownerId, personaId))
      .filter((f) => live.has(f.sourceId))
      .map((f) => f.driveFileId),
  );
}

async function driveSourceFor(
  db: Db,
  ownerId: string,
  personaId: string,
  toolSourceId: string,
): Promise<ToolSourceRow | null> {
  const source = await getToolSource(db, ownerId, toolSourceId);
  if (!source || source.personaId !== personaId) return null;
  const names = (await listToolsForSource(db, ownerId, source.id)).map(
    (t) => t.name,
  );
  return isDriveToolSource(names) ? source : null;
}

export async function listDriveToolSources(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<ActionResult<{ sources: DriveToolSourceOption[] }>> {
  const p = z.object({ personaId: z.string().min(1) }).safeParse(raw);
  if (!p.success) return fail("invalid_input", "Invalid input", p.error.issues);
  if (!(await getPersona(db, ownerId, p.data.personaId)))
    return fail("not_found", "Persona not found");
  const sources: DriveToolSourceOption[] = [];
  for (const source of await listToolSources(db, ownerId, p.data.personaId)) {
    const tools = await listToolsForSource(db, ownerId, source.id);
    if (!isDriveToolSource(tools.map((t) => t.name))) continue;
    const byName = new Map(tools.map((t) => [t.name, t]));
    const create = byName.get("create_file");
    sources.push({
      toolSourceId: source.id,
      name: source.name,
      status:
        source.status === "needs_sign_in"
          ? "needs_sign_in"
          : source.status === "drifted" || tools.some((t) => t.drifted)
            ? "drifted"
            : source.status === "connected"
              ? "connected"
              : source.status === "error"
                ? "error"
                : "untested",
      toolsOff: READ_TOOLS.filter(
        (name) => !byName.has(name) || byName.get(name)!.permission === "off",
      ),
      canCreate: !!create && create.permission !== "off" && !create.drifted,
    });
  }
  return ok({ sources });
}

const browseInput = z.object({
  personaId: z.string().min(1),
  toolSourceId: z.string().min(1),
  folderId: DRIVE_ID.or(z.literal("root")).optional(),
  query: z.string().trim().min(1).max(200).optional(),
  pageToken: z.string().max(500).optional(),
});

function toItem(
  file: DriveFile,
  added: Set<string>,
  maxBytes: number,
): DriveItemDTO {
  const folder = isDriveFolder(file.mimeType);
  const support = folder
    ? null
    : driveFileSupport(
        {
          title: file.title,
          mimeType: file.mimeType,
          sizeBytes: file.sizeBytes,
        },
        maxBytes,
      );
  return {
    driveId: file.id,
    title: file.title,
    mimeType: file.mimeType,
    isFolder: folder,
    modifiedTime: file.modifiedTime,
    ...(file.sizeBytes !== undefined ? { sizeBytes: file.sizeBytes } : {}),
    ...(file.viewUrl ? { viewUrl: file.viewUrl } : {}),
    supported: !!support?.supported,
    alreadyAdded: added.has(file.id),
    ...(support && !support.supported ? { skipReason: support.reason } : {}),
  };
}

/** Recent files, a folder's children, or a title search (US1-1). */
export async function browseDrive(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<ActionResult<{ items: DriveItemDTO[]; nextPageToken?: string }>> {
  const p = browseInput.safeParse(raw);
  if (!p.success) return fail("invalid_input", "Invalid input", p.error.issues);
  const input = p.data;
  const source = await driveSourceFor(
    db,
    ownerId,
    input.personaId,
    input.toolSourceId,
  );
  if (!source) return fail("not_found", "Google Drive source not found");
  const added = await activeDriveFileIds(db, ownerId, input.personaId);
  const maxBytes = maxUploadBytes();
  try {
    const page = await withDriveSession(db, ownerId, source.id, (s) =>
      input.folderId
        ? s.listChildren(input.folderId, input.pageToken)
        : input.query
          ? s.searchByTitle(input.query, input.pageToken)
          : s.listRecent(input.pageToken),
    );
    return ok({
      items: page.files.map((f) => toItem(f, added, maxBytes)),
      ...(page.nextPageToken ? { nextPageToken: page.nextPageToken } : {}),
    });
  } catch (e) {
    return driveFailure(e);
  }
}

export type DriveAddSkipReason =
  | "unsupported_type"
  | "too_large"
  | "already_added"
  | "unreadable"
  | "not_found";

const addInput = z.object({
  personaId: z.string().min(1),
  toolSourceId: z.string().min(1),
  fileIds: z.array(DRIVE_ID).min(1).max(50),
});

/**
 * Adds the files the owner confirmed (US1-2, FR-002). Each supported file not already
 * added becomes one `file` selection and one Drive source, charged to the source limit
 * and `source_ingest`. Anything else is skipped with a reason; nothing else is added.
 */
export async function addDriveFiles(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<
  ActionResult<{
    added: { fileId: string; sourceId: string }[];
    skipped: { fileId: string; reason: DriveAddSkipReason }[];
  }>
> {
  const p = addInput.safeParse(raw);
  if (!p.success) return fail("invalid_input", "Invalid input", p.error.issues);
  const input = p.data;
  if (!(await getPersona(db, ownerId, input.personaId)))
    return fail("not_found", "Persona not found");
  const source = await driveSourceFor(
    db,
    ownerId,
    input.personaId,
    input.toolSourceId,
  );
  if (!source) return fail("not_found", "Google Drive source not found");

  const added: { fileId: string; sourceId: string }[] = [];
  const skipped: { fileId: string; reason: DriveAddSkipReason }[] = [];
  const maxBytes = maxUploadBytes();
  const fileIds = [...new Set(input.fileIds)];

  const active = await activeDriveFileIds(db, ownerId, input.personaId);

  const addOne = async (s: DriveSession, fileId: string) => {
    if (active.has(fileId))
      return skipped.push({ fileId, reason: "already_added" });
    let file: DriveFile;
    try {
      file = await s.getMetadata(fileId);
    } catch (e) {
      if (e instanceof DriveError && e.code === "file_gone")
        return skipped.push({ fileId, reason: "not_found" });
      throw e;
    }
    const support = driveFileSupport(
      { title: file.title, mimeType: file.mimeType, sizeBytes: file.sizeBytes },
      maxBytes,
    );
    if (!support.supported)
      return skipped.push({ fileId, reason: support.reason });
    if (!file.viewUrl) return skipped.push({ fileId, reason: "unreadable" });
    const text = await readDriveText(s, fileId);
    if (!text.ok) return skipped.push({ fileId, reason: text.reason });
    const refused = await newSourceRefusal(db, ownerId, input.personaId);
    if (refused) return refused;
    // A removed source of the same file leaves a stale row; adding again replaces it.
    const stale = await findDriveFile(db, ownerId, input.personaId, fileId);
    if (stale) await deleteDriveFile(db, ownerId, stale.sourceId);
    const created = await createDriveSource(db, ownerId, {
      personaId: input.personaId,
      toolSourceId: source.id,
      file,
      viewUrl: file.viewUrl,
      bytes: text.bytes,
    });
    const selection = await insertSelection(db, ownerId, {
      personaId: input.personaId,
      toolSourceId: source.id,
      kind: "file",
      driveId: fileId,
      title: file.title,
    });
    await addSelectionFile(db, ownerId, selection.id, created.id);
    await ensureCheckSettings(db, ownerId, input.personaId);
    added.push({ fileId, sourceId: created.id });
    active.add(fileId);
  };

  try {
    const refusal = await withDriveSession(
      db,
      ownerId,
      source.id,
      async (s) => {
        for (const fileId of fileIds) {
          const r = await addOne(s, fileId);
          // The source limit or ingestion rate limit stops the rest (009 U3/U4).
          if (r && typeof r === "object") return r;
        }
        return null;
      },
    );
    if (refusal && !added.length) return refusal;
  } catch (e) {
    if (!added.length) return driveFailure(e);
  }
  return ok({ added, skipped });
}
