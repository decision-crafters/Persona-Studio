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
import { getSource, listSources, markSourceDeleted } from "../repos/knowledge";
import {
  addSelectionFile,
  claimPending,
  countSelectionsForSource,
  deleteDriveFile,
  deleteSelection,
  findDriveFile,
  getPending,
  getSelection,
  insertSelection,
  listDriveFiles,
  listPending,
  listSelectionFiles,
  listSelections,
  setPendingStatus,
} from "../repos/drive";
import type {
  DriveItemDTO,
  DrivePendingDTO,
  DriveToolSourceOption,
} from "@/lib/drive/types";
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

/**
 * Turns one Drive file into a knowledge source, or says why not. The owner has already
 * confirmed it (a file pick, a folder add, or a pending addition). The source limit and
 * the ingestion rate limit apply (009 U3/U4); a refusal stops the caller's loop.
 */
async function sourceFromDrive(
  db: Db,
  ownerId: string,
  s: DriveSession,
  personaId: string,
  file: DriveFile,
): Promise<
  | { sourceId: string }
  | { reason: DriveAddSkipReason }
  | { refusal: ActionResult<never> }
> {
  const support = driveFileSupport(
    { title: file.title, mimeType: file.mimeType, sizeBytes: file.sizeBytes },
    maxUploadBytes(),
  );
  if (!support.supported) return { reason: support.reason };
  if (!file.viewUrl) return { reason: "unreadable" };
  const text = await readDriveText(s, file.id);
  if (!text.ok) return { reason: text.reason };
  const refused = await newSourceRefusal(db, ownerId, personaId);
  if (refused) return { refusal: refused };
  // A removed source of the same file leaves a stale row; adding again replaces it.
  const stale = await findDriveFile(db, ownerId, personaId, file.id);
  if (stale) await deleteDriveFile(db, ownerId, stale.sourceId);
  const created = await createDriveSource(db, ownerId, {
    personaId,
    toolSourceId: s.toolSource.id,
    file,
    viewUrl: file.viewUrl,
    bytes: text.bytes,
  });
  await ensureCheckSettings(db, ownerId, personaId);
  return { sourceId: created.id };
}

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
  const fileIds = [...new Set(input.fileIds)];
  const active = await activeDriveFileIds(db, ownerId, input.personaId);

  try {
    const refusal = await withDriveSession(
      db,
      ownerId,
      source.id,
      async (s) => {
        for (const fileId of fileIds) {
          if (active.has(fileId)) {
            skipped.push({ fileId, reason: "already_added" });
            continue;
          }
          let file: DriveFile;
          try {
            file = await s.getMetadata(fileId);
          } catch (e) {
            if (e instanceof DriveError && e.code === "file_gone") {
              skipped.push({ fileId, reason: "not_found" });
              continue;
            }
            throw e;
          }
          const r = await sourceFromDrive(
            db,
            ownerId,
            s,
            input.personaId,
            file,
          );
          if ("refusal" in r) return r.refusal;
          if ("reason" in r) {
            skipped.push({ fileId, reason: r.reason });
            continue;
          }
          const selection = await insertSelection(db, ownerId, {
            personaId: input.personaId,
            toolSourceId: source.id,
            kind: "file",
            driveId: fileId,
            title: file.title,
          });
          await addSelectionFile(db, ownerId, selection.id, r.sourceId);
          added.push({ fileId, sourceId: r.sourceId });
          active.add(fileId);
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

// --- Folders (US3) ---

/** FR-012: a folder selection holds at most this many supported files. */
export const DRIVE_FOLDER_LIMIT = 200;

const folderInput = z.object({
  personaId: z.string().min(1),
  toolSourceId: z.string().min(1),
  folderId: DRIVE_ID,
});

type FolderListing = {
  folder: DriveFile;
  add: DriveItemDTO[];
  skip: DriveItemDTO[];
  children: DriveFile[];
};

/** A folder's direct children split into what would be added and what is skipped. */
async function listFolder(
  db: Db,
  ownerId: string,
  s: DriveSession,
  personaId: string,
  folderId: string,
): Promise<FolderListing> {
  const folder = await s.getMetadata(folderId);
  if (!isDriveFolder(folder.mimeType))
    throw new DriveError("invalid_input", "That item isn't a folder.");
  const children = (await s.listAllChildren(folderId)).filter(
    (c) => !isDriveFolder(c.mimeType),
  );
  const added = await activeDriveFileIds(db, ownerId, personaId);
  const items = children.map((c) => toItem(c, added, maxUploadBytes()));
  return {
    folder,
    children,
    add: items.filter((i) => i.supported),
    skip: items.filter((i) => !i.supported),
  };
}

const overLimit = (supported: number) =>
  supported > DRIVE_FOLDER_LIMIT
    ? fail(
        "invalid_input",
        `This folder has ${supported} supported files. A folder can add at most ${DRIVE_FOLDER_LIMIT}; choose a smaller folder or pick files.`,
      )
    : null;

/** What adding a folder would do, before the owner confirms (US3-1, FR-012). */
export async function previewDriveFolder(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<
  ActionResult<{ add: DriveItemDTO[]; skip: DriveItemDTO[]; total: number }>
> {
  const p = folderInput.safeParse(raw);
  if (!p.success) return fail("invalid_input", "Invalid input", p.error.issues);
  const source = await driveSourceFor(
    db,
    ownerId,
    p.data.personaId,
    p.data.toolSourceId,
  );
  if (!source) return fail("not_found", "Google Drive source not found");
  try {
    const listing = await withDriveSession(db, ownerId, source.id, (s) =>
      listFolder(db, ownerId, s, p.data.personaId, p.data.folderId),
    );
    const limited = overLimit(listing.add.length);
    if (limited) return limited;
    return ok({
      add: listing.add,
      skip: listing.skip,
      total: listing.add.length + listing.skip.length,
    });
  } catch (e) {
    return driveFailure(e);
  }
}

async function isLive(db: Db, ownerId: string, sourceId: string) {
  const source = await getSource(db, ownerId, sourceId);
  return !!source && source.status !== "deleted";
}

/**
 * Adds a folder after the owner confirmed its preview (US3, FR-002): one `folder`
 * selection; files already in knowledge join it, the rest become sources. The folder is
 * listed again on the server, so the add matches what Drive holds now.
 */
export async function addDriveFolder(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<
  ActionResult<{
    selectionId: string;
    added: { fileId: string; sourceId: string }[];
    skipped: { fileId: string; reason: DriveAddSkipReason }[];
  }>
> {
  const p = folderInput.extend({ confirm: z.literal(true) }).safeParse(raw);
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

  try {
    return await withDriveSession(db, ownerId, source.id, async (s) => {
      const listing = await listFolder(
        db,
        ownerId,
        s,
        input.personaId,
        input.folderId,
      );
      const limited = overLimit(listing.add.length);
      if (limited) return limited;
      const selection = await insertSelection(db, ownerId, {
        personaId: input.personaId,
        toolSourceId: source.id,
        kind: "folder",
        driveId: input.folderId,
        title: listing.folder.title,
      });
      await ensureCheckSettings(db, ownerId, input.personaId);
      const added: { fileId: string; sourceId: string }[] = [];
      const skipped: { fileId: string; reason: DriveAddSkipReason }[] =
        listing.skip.map((i) => ({
          fileId: i.driveId,
          reason: i.skipReason ?? "unsupported_type",
        }));
      const supported = new Set(listing.add.map((i) => i.driveId));
      for (const child of listing.children) {
        if (!supported.has(child.id)) continue;
        const existing = await findDriveFile(
          db,
          ownerId,
          input.personaId,
          child.id,
        );
        if (
          existing &&
          !existing.removedReason &&
          (await isLive(db, ownerId, existing.sourceId))
        ) {
          await addSelectionFile(db, ownerId, selection.id, existing.sourceId);
          continue;
        }
        const r = await sourceFromDrive(db, ownerId, s, input.personaId, child);
        if ("refusal" in r) {
          if (!added.length) return r.refusal;
          break;
        }
        if ("reason" in r) {
          skipped.push({ fileId: child.id, reason: r.reason });
          continue;
        }
        await addSelectionFile(db, ownerId, selection.id, r.sourceId);
        added.push({ fileId: child.id, sourceId: r.sourceId });
      }
      return ok({ selectionId: selection.id, added, skipped });
    });
  } catch (e) {
    return driveFailure(e);
  }
}

/**
 * Removes a selection. Its sources that no other selection includes leave the persona's
 * knowledge (FR-013); their snapshots stay for old citations (001).
 */
export async function removeDriveSelection(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<ActionResult<{ removed: string[] }>> {
  const p = z.object({ selectionId: z.string().min(1) }).safeParse(raw);
  if (!p.success) return fail("invalid_input", "Invalid input", p.error.issues);
  const selection = await getSelection(db, ownerId, p.data.selectionId);
  if (!selection) return fail("not_found", "Selection not found");
  const members = await listSelectionFiles(db, ownerId, selection.id);
  await deleteSelection(db, ownerId, selection.id);
  const removed: string[] = [];
  for (const sourceId of members)
    if ((await countSelectionsForSource(db, ownerId, sourceId)) === 0) {
      await markSourceDeleted(db, ownerId, sourceId);
      removed.push(sourceId);
    }
  return ok({ removed });
}

// --- Pending additions (US3, FR-010) ---

export async function listPendingDriveFiles(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<ActionResult<{ pending: DrivePendingDTO[] }>> {
  const p = z.object({ personaId: z.string().min(1) }).safeParse(raw);
  if (!p.success) return fail("invalid_input", "Invalid input", p.error.issues);
  const titles = new Map(
    (await listSelections(db, ownerId, p.data.personaId)).map((s) => [
      s.id,
      s.title,
    ]),
  );
  return ok({
    pending: (await listPending(db, ownerId, p.data.personaId)).map((row) => ({
      id: row.id,
      selectionTitle: titles.get(row.selectionId) ?? "",
      title: row.title,
      mimeType: row.mimeType,
      modifiedTime: row.modifiedTime.toISOString(),
    })),
  });
}

const decideInput = z.object({
  personaId: z.string().min(1),
  ids: z.array(z.string().min(1)).min(1).max(50),
  decision: z.enum(["confirm", "decline"]),
});

/**
 * The owner confirms or declines pending files (FR-010). Each id is claimed once
 * (`pending → confirmed|declined`); an id already decided, or not this persona's, comes
 * back in `conflicts`. A confirmed file becomes a source and joins its folder selection;
 * if Drive can't give it, the claim is undone and the file stays pending.
 */
export async function decidePendingDriveFiles(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<
  ActionResult<{
    decided: string[];
    conflicts: string[];
    skipped?: { id: string; reason: DriveAddSkipReason }[];
  }>
> {
  const p = decideInput.safeParse(raw);
  if (!p.success) return fail("invalid_input", "Invalid input", p.error.issues);
  const { personaId, decision } = p.data;
  const decided: string[] = [];
  const conflicts: string[] = [];
  const skipped: { id: string; reason: DriveAddSkipReason }[] = [];
  for (const id of [...new Set(p.data.ids)]) {
    const row = await getPending(db, ownerId, id);
    if (!row || row.personaId !== personaId) {
      conflicts.push(id);
      continue;
    }
    const to = decision === "confirm" ? "confirmed" : "declined";
    if (!(await claimPending(db, ownerId, id, to))) {
      conflicts.push(id);
      continue;
    }
    if (decision === "decline") {
      decided.push(id);
      continue;
    }
    const undo = async (reason: DriveAddSkipReason) => {
      await setPendingStatus(db, ownerId, id, "pending");
      skipped.push({ id, reason });
    };
    const selection = await getSelection(db, ownerId, row.selectionId);
    if (!selection?.toolSourceId) {
      await undo("not_found");
      continue;
    }
    try {
      const outcome = await withDriveSession(
        db,
        ownerId,
        selection.toolSourceId,
        async (s) =>
          sourceFromDrive(
            db,
            ownerId,
            s,
            personaId,
            await s.getMetadata(row.driveFileId),
          ),
      );
      if ("refusal" in outcome) {
        await setPendingStatus(db, ownerId, id, "pending");
        if (!decided.length) return outcome.refusal;
        break;
      }
      if ("reason" in outcome) {
        await undo(outcome.reason);
        continue;
      }
      await addSelectionFile(db, ownerId, selection.id, outcome.sourceId);
      decided.push(id);
    } catch (e) {
      if (!(e instanceof DriveError)) throw e;
      await undo(e.code === "file_gone" ? "not_found" : "unreadable");
    }
  }
  return ok({ decided, conflicts, ...(skipped.length ? { skipped } : {}) });
}
