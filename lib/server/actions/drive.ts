"use server";
import { getDb } from "../db/client";
import { withOwner } from "../require-owner";
import * as selections from "../drive/selections";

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
