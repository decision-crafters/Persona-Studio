import "server-only";
import type { DriveDocumentProposalPartData } from "@/lib/chat/types";
import { createHash } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client";
import { fail, ok, type ActionResult } from "../actions/result";
import { getBlobStore } from "../blob";
import {
  citations,
  conversations,
  driveFiles,
  knowledgeSources,
  messages,
} from "../db/schema";
import { getPersona } from "../repos/personas";
import {
  getResearchBrief,
  getResearchRun,
  listResearchCitations,
} from "../repos/research";
import { getToolSource, listToolsForSource } from "../repos/tools";
import {
  claimCreation,
  getCreation,
  insertCreation,
  setCreationContentPath,
  updateCreation,
} from "../repos/drive";
import type { DriveDocumentPreviewDTO, DriveItemDTO } from "@/lib/drive/types";
import { DriveError, withDriveSession } from "./client";
import {
  buildSourcesSection,
  defaultDocumentTitle,
  type SourceEntry,
} from "./document-format";
import { driveFailure } from "./selections";
import { isDriveToolSource } from "./recognize";

/**
 * Creating new Drive documents (006 US5, research R8, contracts/server-actions.md).
 * `prepareDriveDocument` builds the exact content on the server (the reply, a brief, or
 * the owner's own text, plus its Sources section) and stores it with its hash; nothing is
 * created. `confirmDriveDocument` claims the creation once (`prepared → creating`) and
 * calls create_file once with that stored content: only the title and folder come from
 * the confirm (FR-020). create_file takes no file id, so it can only make new files
 * (FR-021); a failure is recorded and never retried (FR-023).
 */

/** Spreadsheets stay off until the live check confirms CSV conversion (quickstart L9). */
export const DRIVE_SHEETS_ENABLED = false;
export const OWNER_TEXT_MAX = 50_000;

const prepareInput = z.discriminatedUnion("origin", [
  z.object({
    origin: z.literal("reply"),
    personaId: z.string().min(1),
    toolSourceId: z.string().min(1),
    messageId: z.string().min(1),
    docType: z.enum(["doc", "sheet"]).optional(),
  }),
  z.object({
    origin: z.literal("owner_text"),
    personaId: z.string().min(1),
    toolSourceId: z.string().min(1),
    text: z.string().trim().min(1).max(OWNER_TEXT_MAX),
    docType: z.enum(["doc", "sheet"]).optional(),
  }),
  z.object({
    origin: z.literal("brief"),
    personaId: z.string().min(1),
    toolSourceId: z.string().min(1),
    runId: z.string().min(1),
    docType: z.enum(["doc", "sheet"]).optional(),
  }),
]);

/** The persona's Drive source if it can create files (create_file present, on, current). */
async function creatingSource(
  db: Db,
  ownerId: string,
  personaId: string,
  toolSourceId: string,
) {
  const source = await getToolSource(db, ownerId, toolSourceId);
  if (!source || source.personaId !== personaId) return null;
  const tools = await listToolsForSource(db, ownerId, toolSourceId);
  if (!isDriveToolSource(tools.map((t) => t.name))) return null;
  const create = tools.find((t) => t.name === "create_file");
  if (!create) return { error: new DriveError("drive_tool_missing") };
  if (create.drifted) return { error: new DriveError("drive_tool_drifted") };
  if (create.permission === "off")
    return {
      error: new DriveError(
        "drive_tool_off",
        "Google Drive's create_file tool is turned off. Turn it on in the Tools tab to save documents.",
      ),
    };
  return { ok: true as const };
}

/** A persona reply's text and its citations, owner-scoped (the persona must match). */
async function replyContent(
  db: Db,
  ownerId: string,
  personaId: string,
  messageId: string,
) {
  const [row] = await db
    .select({ parts: messages.parts, role: messages.role })
    .from(messages)
    .innerJoin(conversations, eq(conversations.id, messages.conversationId))
    .where(
      and(
        eq(messages.ownerId, ownerId),
        eq(messages.id, messageId),
        eq(conversations.personaId, personaId),
      ),
    );
  if (!row || row.role !== "assistant") return null;
  const text = (row.parts as { type?: string; text?: string }[])
    .filter((p) => p.type === "text" && typeof p.text === "string")
    .map((p) => p.text)
    .join("")
    .trim();
  const cited = await db
    .select({
      n: citations.n,
      sourceTitle: citations.sourceTitle,
      location: citations.location,
      driveLink: driveFiles.viewUrl,
      url: knowledgeSources.url,
    })
    .from(citations)
    .leftJoin(
      driveFiles,
      and(
        eq(driveFiles.sourceId, citations.sourceId),
        eq(driveFiles.ownerId, ownerId),
      ),
    )
    .leftJoin(
      knowledgeSources,
      and(
        eq(knowledgeSources.id, citations.sourceId),
        eq(knowledgeSources.ownerId, ownerId),
      ),
    )
    .where(
      and(eq(citations.ownerId, ownerId), eq(citations.messageId, messageId)),
    )
    .orderBy(asc(citations.n));
  const entries: SourceEntry[] = cited.map((c) => ({
    n: c.n,
    sourceTitle: c.sourceTitle,
    location: c.location,
    link: c.driveLink ?? c.url ?? undefined,
  }));
  return { text, entries };
}

/**
 * A research run's brief as a document (007 T074): the question as its heading, the
 * brief's text with its [n] markers, and its sources. Owner-scoped; the run must belong
 * to the persona and have a brief that found something.
 */
async function briefContent(
  db: Db,
  ownerId: string,
  personaId: string,
  runId: string,
): Promise<
  { text: string; entries: SourceEntry[] } | { error: ActionResult<never> }
> {
  const found = await getResearchRun(db, ownerId, runId);
  if (!found || found.run.personaId !== personaId)
    return { error: fail("not_found", "Research run not found") };
  const brief = await getResearchBrief(db, ownerId, runId);
  if (!brief) return { error: fail("not_found", "This run has no brief yet.") };
  if (!brief.grounded)
    return {
      error: fail(
        "invalid_input",
        "This brief found nothing to cite, so there is nothing to save.",
      ),
    };
  const cited = await listResearchCitations(db, ownerId, runId);
  return {
    text: `# ${found.research.question}\n\n${brief.text.trim()}`,
    entries: cited.map((c) => ({
      n: c.n,
      sourceTitle: c.sourceTitle,
      location: c.location,
      link: c.url,
    })),
  };
}

export async function prepareDriveDocument(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<ActionResult<DriveDocumentPreviewDTO>> {
  const p = prepareInput.safeParse(raw);
  if (!p.success) return fail("invalid_input", "Invalid input", p.error.issues);
  const input = p.data;
  if (input.docType === "sheet" && !DRIVE_SHEETS_ENABLED)
    return fail("invalid_input", "Spreadsheets can't be created yet.");
  if (!(await getPersona(db, ownerId, input.personaId)))
    return fail("not_found", "Persona not found");
  const source = await creatingSource(
    db,
    ownerId,
    input.personaId,
    input.toolSourceId,
  );
  if (!source) return fail("not_found", "Google Drive source not found");
  if ("error" in source) return driveFailure(source.error);

  let body: string;
  let entries: SourceEntry[] = [];
  let originRef: string | null = null;
  if (input.origin === "reply") {
    const reply = await replyContent(
      db,
      ownerId,
      input.personaId,
      input.messageId,
    );
    if (!reply || !reply.text) return fail("not_found", "Reply not found");
    body = reply.text;
    entries = reply.entries;
    originRef = input.messageId;
  } else if (input.origin === "brief") {
    // 007 T074: the run's question, its brief and its numbered sources.
    const brief = await briefContent(db, ownerId, input.personaId, input.runId);
    if ("error" in brief) return brief.error;
    body = brief.text;
    entries = brief.entries;
    originRef = input.runId;
  } else body = input.text;

  const stored = await storeCreation(db, ownerId, {
    personaId: input.personaId,
    toolSourceId: input.toolSourceId,
    origin: input.origin,
    originRef,
    title: defaultDocumentTitle(
      body,
      input.origin === "reply"
        ? "Persona reply"
        : input.origin === "brief"
          ? "Research brief"
          : "New document",
    ),
    body,
    entries,
    status: "prepared",
  });
  return ok({
    creationId: stored.id,
    origin: input.origin,
    title: stored.title,
    parentId: null,
    parentTitle: "My Drive",
    docType: "doc",
    content: stored.content,
    sourceCount: stored.sourceCount,
  });
}

/**
 * Stores a creation's exact content (body plus its Sources section) with its sha256,
 * for a later confirm to send unchanged (FR-020). Used by prepare (`prepared`) and by
 * the persona's proposal tool (`proposed`).
 */
export async function storeCreation(
  db: Db,
  ownerId: string,
  input: {
    personaId: string;
    toolSourceId: string;
    origin: "reply" | "brief" | "owner_text" | "persona_proposal";
    originRef: string | null;
    title: string;
    body: string;
    entries: SourceEntry[];
    status: "prepared" | "proposed";
  },
) {
  const sources = buildSourcesSection(input.entries);
  const content = sources ? `${input.body}\n\n${sources}\n` : `${input.body}\n`;
  const row = await insertCreation(db, ownerId, {
    personaId: input.personaId,
    toolSourceId: input.toolSourceId,
    origin: input.origin,
    originRef: input.originRef,
    title: input.title,
    parentId: null,
    docType: "doc",
    contentBlobPath: "pending",
    contentHash: createHash("sha256").update(content).digest("hex"),
    status: input.status,
  });
  const contentBlobPath = `drive-docs/${ownerId}/${row.id}.md`;
  await getBlobStore().put(
    contentBlobPath,
    new TextEncoder().encode(content),
    "text/markdown",
  );
  await setCreationContentPath(db, ownerId, row.id, contentBlobPath);
  return {
    id: row.id,
    title: row.title,
    content,
    sourceCount: new Set(
      input.entries.map((e) => `${e.sourceTitle}\u0000${e.location}`),
    ).size,
  };
}

const decideInput = z.object({
  creationId: z.string().min(1),
  decision: z.enum(["approve", "decline"]),
});

/**
 * The owner's decision on a persona's proposal card (US5-3). Approve moves it
 * `proposed → prepared` once and returns the preview for the save dialog, where the
 * owner still confirms the name and folder; decline marks it `declined` and creates
 * nothing. Either way it is decided at most once.
 */
export async function decideDriveDocumentProposal(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<
  ActionResult<
    DriveDocumentPreviewDTO | { creationId: string; status: "declined" }
  >
> {
  const p = decideInput.safeParse(raw);
  if (!p.success) return fail("invalid_input", "Invalid input", p.error.issues);
  const row = await getCreation(db, ownerId, p.data.creationId);
  if (!row || row.origin !== "persona_proposal")
    return fail("not_found", "Proposal not found");
  if (p.data.decision === "decline") {
    if (!(await claimCreation(db, ownerId, row.id, "proposed", "declined")))
      return fail("conflict", "This proposal was already decided.");
    return ok({ creationId: row.id, status: "declined" as const });
  }
  // Approving again before saving (the dialog was closed) reopens the same preview.
  if (row.status !== "proposed" && row.status !== "prepared")
    return fail("conflict", "This proposal was already decided.");
  const stored = await getBlobStore().get(row.contentBlobPath);
  const content = stored ? new TextDecoder().decode(stored.bytes) : null;
  if (
    content === null ||
    createHash("sha256").update(content).digest("hex") !== row.contentHash
  )
    return fail("conflict", "The proposal changed after it was made.");
  if (
    row.status === "proposed" &&
    !(await claimCreation(db, ownerId, row.id, "proposed", "prepared"))
  )
    return fail("conflict", "This proposal was already decided.");
  const sources = content.split("\n## Sources\n").at(1) ?? "";
  return ok({
    creationId: row.id,
    origin: "persona_proposal" as const,
    title: row.title,
    parentId: null,
    parentTitle: "My Drive",
    docType: "doc" as const,
    content,
    sourceCount: (sources.match(/^\d+\. /gm) ?? []).length,
  });
}

/** The decided status of persona proposals, so their cards show it after a reload. */
export async function driveProposalStatuses(
  db: Db,
  ownerId: string,
  ids: string[],
): Promise<Map<string, DriveDocumentProposalPartData["status"]>> {
  const out = new Map<string, DriveDocumentProposalPartData["status"]>();
  for (const id of ids) {
    const row = await getCreation(db, ownerId, id);
    if (!row || row.origin !== "persona_proposal") continue;
    out.set(
      id,
      row.status === "creating"
        ? "prepared"
        : (row.status as DriveDocumentProposalPartData["status"]),
    );
  }
  return out;
}

const confirmInput = z.object({
  creationId: z.string().min(1),
  title: z.string().trim().min(1).max(200),
  parentId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{10,200}$/)
    .nullable()
    .optional(),
});

const NO_ANSWER =
  "Google Drive didn't confirm the file. Check your Drive before trying again.";

export async function confirmDriveDocument(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<
  ActionResult<{
    creationId: string;
    status: "created" | "failed";
    viewUrl?: string;
    createdAs?: "doc" | "sheet" | "text_file";
    error?: string;
  }>
> {
  const p = confirmInput.safeParse(raw);
  if (!p.success) return fail("invalid_input", "Invalid input", p.error.issues);
  const { creationId, title } = p.data;
  const parentId = p.data.parentId ?? null;
  const row = await getCreation(db, ownerId, creationId);
  if (!row) return fail("not_found", "Document not found");
  if (row.status !== "prepared")
    return fail("conflict", "This document was already saved or declined.");
  if (!row.toolSourceId)
    return fail("not_found", "Google Drive source not found");

  // The content shown is the content sent: re-read it and check its hash (FR-020).
  const stored = await getBlobStore().get(row.contentBlobPath);
  const content = stored ? new TextDecoder().decode(stored.bytes) : null;
  if (
    content === null ||
    createHash("sha256").update(content).digest("hex") !== row.contentHash
  )
    return fail(
      "conflict",
      "The document changed after it was prepared. Prepare it again.",
    );

  // At most once per approval (FR-023): only one confirm moves it on.
  if (
    !(await claimCreation(db, ownerId, creationId, "prepared", "creating", {
      title,
      parentId,
      approvedAt: new Date(),
    }))
  )
    return fail("conflict", "This document was already saved or declined.");

  try {
    const file = await withDriveSession(db, ownerId, row.toolSourceId, (s) =>
      s.createFile({
        title,
        parentId,
        contentMimeType: "text/markdown",
        textContent: content,
      }),
    );
    const createdAs =
      file.mimeType === "application/vnd.google-apps.document"
        ? "doc"
        : file.mimeType === "application/vnd.google-apps.spreadsheet"
          ? "sheet"
          : "text_file";
    await updateCreation(db, ownerId, creationId, {
      status: "created",
      createdFileId: file.id,
      createdViewUrl: file.viewUrl ?? null,
      createdMimeType: file.mimeType,
    });
    return ok({
      creationId,
      status: "created",
      ...(file.viewUrl ? { viewUrl: file.viewUrl } : {}),
      createdAs,
    });
  } catch (e) {
    const error =
      e instanceof DriveError
        ? e.code === "drive_unavailable"
          ? NO_ANSWER
          : e.message
        : NO_ANSWER;
    await updateCreation(db, ownerId, creationId, { status: "failed", error });
    return ok({ creationId, status: "failed", error });
  }
}

const folderInput = z.object({
  personaId: z.string().min(1),
  toolSourceId: z.string().min(1),
  parentId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{10,200}$/)
    .or(z.literal("root"))
    .optional(),
  pageToken: z.string().max(500).optional(),
});

/** Folders for the save dialog's folder picker. */
export async function listDriveFolders(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<ActionResult<{ folders: DriveItemDTO[]; nextPageToken?: string }>> {
  const p = folderInput.safeParse(raw);
  if (!p.success) return fail("invalid_input", "Invalid input", p.error.issues);
  if (!(await getPersona(db, ownerId, p.data.personaId)))
    return fail("not_found", "Persona not found");
  const source = await getToolSource(db, ownerId, p.data.toolSourceId);
  const tools = await listToolsForSource(db, ownerId, p.data.toolSourceId);
  if (
    !source ||
    source.personaId !== p.data.personaId ||
    !isDriveToolSource(tools.map((t) => t.name))
  )
    return fail("not_found", "Google Drive source not found");
  try {
    const page = await withDriveSession(db, ownerId, p.data.toolSourceId, (s) =>
      s.listFolders(p.data.parentId ?? "root", p.data.pageToken),
    );
    return ok({
      folders: page.files.map((f) => ({
        driveId: f.id,
        title: f.title,
        mimeType: f.mimeType,
        isFolder: true,
        modifiedTime: f.modifiedTime,
        supported: false,
        alreadyAdded: false,
      })),
      ...(page.nextPageToken ? { nextPageToken: page.nextPageToken } : {}),
    });
  } catch (e) {
    return driveFailure(e);
  }
}
