"use server";
import { getDb } from "../db/client";
import { withOwner } from "../require-owner";
import * as core from "../knowledge-service";
import { ok } from "./result";

/** Knowledge Server Actions (T050). Each one re-checks the owner (FR-029). */
export async function registerUploadedSource(input: {
  personaId: string;
  blobPathname: string;
  title: string;
  contentType: string;
  size: number;
}) {
  return withOwner(async (o) =>
    core.registerUploadedSource(await getDb(), o.ownerId, input),
  );
}
export async function addUrlSource(input: { personaId: string; url: string }) {
  return withOwner(async (o) =>
    core.addUrlSource(await getDb(), o.ownerId, input),
  );
}
export async function retrySource(input: { sourceId: string }) {
  return withOwner(async (o) =>
    core.retrySource(await getDb(), o.ownerId, input.sourceId),
  );
}
export async function refreshUrlSource(input: { sourceId: string }) {
  return withOwner(async (o) =>
    core.refreshUrlSource(await getDb(), o.ownerId, input.sourceId),
  );
}
export async function replaceSource(input: {
  sourceId: string;
  blobPathname: string;
  size: number;
}) {
  return withOwner(async (o) =>
    core.replaceSource(await getDb(), o.ownerId, input),
  );
}
export async function removeSource(input: { sourceId: string }) {
  return withOwner(async (o) =>
    core.removeSource(await getDb(), o.ownerId, input.sourceId),
  );
}
export async function listSources(input: { personaId: string }) {
  return withOwner(async (o) =>
    ok(await core.listSourceDTOs(await getDb(), o.ownerId, input.personaId)),
  );
}
