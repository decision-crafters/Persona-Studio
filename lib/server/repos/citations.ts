import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "../db/client";
import {
  citations,
  driveFiles,
  knowledgeChunks,
  knowledgeSources,
  messages,
} from "../db/schema";
import type { CitationSnapshot } from "../ai/citations";
import type { CitationDTO, CitationStatus } from "@/lib/chat/types";

/** Owner-scoped citation snapshots (T056, FR-013, FR-014). */
export async function insertCitations(
  db: Db,
  ownerId: string,
  messageId: string,
  list: CitationSnapshot[],
) {
  if (!list.length) return;
  await db
    .insert(citations)
    .values(
      list.map((c) => ({
        id: c.citationId,
        ownerId,
        messageId,
        n: c.n,
        kind: c.kind,
        chunkId: c.chunkId ?? null,
        sourceId: c.sourceId ?? null,
        sourceVersion: c.sourceVersion ?? null,
        toolCallId: c.toolCallId ?? null,
        sourceTitle: c.sourceTitle,
        sourceKind: c.sourceKind,
        location: c.location,
        passage: c.passage,
        contextBefore: c.contextBefore ?? null,
        contextAfter: c.contextAfter ?? null,
      })),
    )
    .onConflictDoNothing();
}

function statusOf(
  sourceVersion: number | null,
  source: { status: string; version: number } | null,
): CitationStatus {
  if (!source || source.status === "deleted") return "removed";
  if (sourceVersion != null && source.version !== sourceVersion)
    return "changed";
  return "current";
}

/** getCitation with the computed status (server-actions.md › Conversations). */
export async function getCitation(
  db: Db,
  ownerId: string,
  citationId: string,
): Promise<CitationDTO | null> {
  const [row] = await db
    .select({
      c: citations,
      conversationId: messages.conversationId,
      sourceStatus: knowledgeSources.status,
      sourceVersionNow: knowledgeSources.version,
      liveChunk: knowledgeChunks.id,
      // 006 R6: joined live, so the link survives renames; owner-scoped like the rest.
      driveLink: driveFiles.viewUrl,
    })
    .from(citations)
    .innerJoin(messages, eq(messages.id, citations.messageId))
    .leftJoin(knowledgeSources, eq(knowledgeSources.id, citations.sourceId))
    .leftJoin(knowledgeChunks, eq(knowledgeChunks.id, citations.chunkId))
    .leftJoin(
      driveFiles,
      and(
        eq(driveFiles.sourceId, citations.sourceId),
        eq(driveFiles.ownerId, ownerId),
      ),
    )
    .where(and(eq(citations.ownerId, ownerId), eq(citations.id, citationId)));
  if (!row) return null;
  const c = row.c;
  return {
    citationId: c.id,
    n: c.n,
    kind: c.kind,
    sourceId: c.sourceId ?? undefined,
    sourceVersion: c.sourceVersion ?? undefined,
    sourceTitle: c.sourceTitle,
    sourceKind: c.sourceKind as CitationDTO["sourceKind"],
    location: c.location,
    passage: c.passage,
    contextBefore: c.contextBefore ?? undefined,
    contextAfter: c.contextAfter ?? undefined,
    toolCallId: c.toolCallId ?? undefined,
    status: statusOf(
      c.sourceVersion,
      row.sourceStatus
        ? { status: row.sourceStatus, version: row.sourceVersionNow! }
        : null,
    ),
    conversationId: row.conversationId,
    messageId: c.messageId,
    liveChunkAvailable: !!row.liveChunk,
    ...(row.driveLink?.startsWith("https://")
      ? { sourceLink: row.driveLink }
      : {}),
  };
}

/** Current status for every citation in a set of messages (used when loading a transcript). */
export async function citationStatuses(
  db: Db,
  ownerId: string,
  messageIds: string[],
) {
  if (!messageIds.length) return new Map<string, CitationStatus>();
  const rows = await db
    .select({
      id: citations.id,
      sourceVersion: citations.sourceVersion,
      status: knowledgeSources.status,
      version: knowledgeSources.version,
    })
    .from(citations)
    .leftJoin(knowledgeSources, eq(knowledgeSources.id, citations.sourceId))
    .where(
      and(
        eq(citations.ownerId, ownerId),
        inArray(citations.messageId, messageIds),
      ),
    );
  return new Map(
    rows.map((r) => [
      r.id,
      statusOf(
        r.sourceVersion,
        r.status ? { status: r.status, version: r.version! } : null,
      ),
    ]),
  );
}
