"use server";
import { getDb } from "../db/client";
import { withOwner } from "../require-owner";
import * as selections from "../drive/selections";
import * as status from "../drive/status";
import * as documents from "../drive/documents";

/**
 * 006 Drive Server Actions (contracts/server-actions.md). Thin wrappers: each re-checks
 * the owner (FR-029) and passes the input to a service that validates it with zod.
 */
export async function listDriveToolSources(input: { personaId: string }) {
  return withOwner(async (o) =>
    selections.listDriveToolSources(await getDb(), o.ownerId, input),
  );
}

export async function browseDrive(input: {
  personaId: string;
  toolSourceId: string;
  folderId?: string;
  query?: string;
  pageToken?: string;
}) {
  return withOwner(async (o) =>
    selections.browseDrive(await getDb(), o.ownerId, input),
  );
}

export async function addDriveFiles(input: {
  personaId: string;
  toolSourceId: string;
  fileIds: string[];
}) {
  return withOwner(async (o) =>
    selections.addDriveFiles(await getDb(), o.ownerId, input),
  );
}

export async function checkDriveNow(input: { personaId: string }) {
  return withOwner(async (o) =>
    status.checkDriveNow(await getDb(), o.ownerId, input),
  );
}

export async function setDriveAutoCheck(input: {
  personaId: string;
  enabled: boolean;
}) {
  return withOwner(async (o) =>
    status.setDriveAutoCheck(await getDb(), o.ownerId, input),
  );
}

export async function getDriveStatus(input: { personaId: string }) {
  return withOwner(async (o) =>
    status.getDriveStatus(await getDb(), o.ownerId, input),
  );
}

export async function dismissRemovedDriveSource(input: { sourceId: string }) {
  return withOwner(async (o) =>
    status.dismissRemovedDriveSource(await getDb(), o.ownerId, input),
  );
}

export async function previewDriveFolder(input: {
  personaId: string;
  toolSourceId: string;
  folderId: string;
}) {
  return withOwner(async (o) =>
    selections.previewDriveFolder(await getDb(), o.ownerId, input),
  );
}

export async function addDriveFolder(input: {
  personaId: string;
  toolSourceId: string;
  folderId: string;
  confirm: true;
}) {
  return withOwner(async (o) =>
    selections.addDriveFolder(await getDb(), o.ownerId, input),
  );
}

export async function removeDriveSelection(input: { selectionId: string }) {
  return withOwner(async (o) =>
    selections.removeDriveSelection(await getDb(), o.ownerId, input),
  );
}

export async function listPendingDriveFiles(input: { personaId: string }) {
  return withOwner(async (o) =>
    selections.listPendingDriveFiles(await getDb(), o.ownerId, input),
  );
}

export async function decidePendingDriveFiles(input: {
  personaId: string;
  ids: string[];
  decision: "confirm" | "decline";
}) {
  return withOwner(async (o) =>
    selections.decidePendingDriveFiles(await getDb(), o.ownerId, input),
  );
}

export async function prepareDriveDocument(input: {
  personaId: string;
  toolSourceId: string;
  origin: "reply" | "brief" | "owner_text";
  messageId?: string;
  runId?: string;
  text?: string;
  docType?: "doc" | "sheet";
}) {
  return withOwner(async (o) =>
    documents.prepareDriveDocument(await getDb(), o.ownerId, input),
  );
}

export async function confirmDriveDocument(input: {
  creationId: string;
  title: string;
  parentId?: string | null;
}) {
  return withOwner(async (o) =>
    documents.confirmDriveDocument(await getDb(), o.ownerId, input),
  );
}

export async function decideDriveDocumentProposal(input: {
  creationId: string;
  decision: "approve" | "decline";
}) {
  return withOwner(async (o) =>
    documents.decideDriveDocumentProposal(await getDb(), o.ownerId, input),
  );
}

export async function listDriveFolders(input: {
  personaId: string;
  toolSourceId: string;
  parentId?: string;
  pageToken?: string;
}) {
  return withOwner(async (o) =>
    documents.listDriveFolders(await getDb(), o.ownerId, input),
  );
}
