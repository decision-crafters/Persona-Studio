"use server";
import { getDb } from "../db/client";
import { withOwner } from "../require-owner";
import * as core from "../artifacts/service";
import type { ArtifactType } from "@/lib/artifacts/types";

/** Artifact Server Actions (011). Each one re-checks the owner. */
export async function listArtifactsAction(input: {
  personaId?: string;
  type?: ArtifactType;
  query?: string;
}) {
  return withOwner(async (owner) =>
    core.listArtifacts(await getDb(), owner.ownerId, input ?? {}),
  );
}

export async function getArtifactAction(input: {
  artifactId: string;
  version?: number;
}) {
  return withOwner(async (owner) =>
    core.getArtifactDetail(await getDb(), owner.ownerId, input),
  );
}

export async function registerUploadedArtifact(input: {
  personaId: string;
  blobPathname: string;
  title: string;
  filename: string;
  contentType: string;
  size: number;
  type?: "markdown" | "pdf" | "write_tool_file";
  summary?: string;
}) {
  return withOwner(async (owner) =>
    core.createArtifactFromUpload(await getDb(), owner.ownerId, input),
  );
}

export async function addArtifactUploadVersion(input: {
  artifactId: string;
  personaId: string;
  blobPathname: string;
  title: string;
  filename: string;
  contentType: string;
  size: number;
  summary?: string;
}) {
  return withOwner(async (owner) =>
    core.createArtifactFromUpload(await getDb(), owner.ownerId, input),
  );
}

export async function createOwnerMarkdownAction(input: {
  personaId: string;
  title: string;
  content: string;
  sourceId?: string;
}) {
  return withOwner(async (owner) =>
    core.createOwnerMarkdown(await getDb(), owner.ownerId, input),
  );
}

export async function createArtifactTextVersionAction(input: {
  artifactId: string;
  content: string;
  title?: string;
  summary?: string;
}) {
  return withOwner(async (owner) =>
    core.createArtifactTextVersion(await getDb(), owner.ownerId, input),
  );
}

export async function compareArtifactVersionsAction(input: {
  artifactId: string;
  leftVersion: number;
  rightVersion: number;
}) {
  return withOwner(async (owner) =>
    core.compareArtifactVersions(await getDb(), owner.ownerId, input),
  );
}

export async function restoreArtifactVersionAction(input: {
  artifactId: string;
  version: number;
  summary?: string;
}) {
  return withOwner(async (owner) =>
    core.restoreArtifactVersion(await getDb(), owner.ownerId, input),
  );
}

export async function decideArtifactProposalAction(input: {
  proposalId: string;
  decision: "approve" | "decline";
}) {
  return withOwner(async (owner) =>
    core.decideArtifactProposal(await getDb(), owner.ownerId, input),
  );
}

export async function saveResearchBriefAsArtifactAction(input: {
  runId: string;
}) {
  return withOwner(async (owner) =>
    core.saveResearchBriefAsArtifact(await getDb(), owner.ownerId, input),
  );
}

export async function saveReplyAsArtifactAction(input: {
  personaId: string;
  messageId: string;
  title?: string;
}) {
  return withOwner(async (owner) =>
    core.saveReplyAsArtifact(await getDb(), owner.ownerId, input),
  );
}

export async function deleteArtifactAction(input: {
  artifactId: string;
  confirm?: boolean;
}) {
  return withOwner(async (owner) =>
    core.deleteArtifact(await getDb(), owner.ownerId, input),
  );
}
