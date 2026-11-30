import "server-only";
import { randomUUID } from "node:crypto";
import { and, count, desc, eq, lt, or, sql } from "drizzle-orm";
import { READ_COMMITTED } from "../account/isolation";
import type { Db } from "../db/client";
import {
  artifactCitations,
  artifactNotionExports,
  artifactProposals,
  artifactVersions,
  artifacts,
  conversations,
  knowledgeSources,
  personas,
  runs,
  toolCalls,
  toolSources,
  type ArtifactCitationSnapshot,
} from "../db/schema";
import {
  artifactNotionExportBlobPath,
  artifactProposalBlobPath,
  artifactVersionBlobPath,
} from "../blob";
import type {
  ArtifactOrigin,
  ArtifactType,
  ArtifactVersionOrigin,
} from "@/lib/artifacts/types";

/**
 * Owner-scoped artifacts (011, FR-015). Every function takes `ownerId` first.
 * Reserved skill-run columns are never written here (roadmap Q19).
 */
export type ArtifactRow = typeof artifacts.$inferSelect;
export type ArtifactVersionRow = typeof artifactVersions.$inferSelect;
export type ArtifactCitationRow = typeof artifactCitations.$inferSelect;
export type ArtifactProposalRow = typeof artifactProposals.$inferSelect;
export type ArtifactNotionExportRow = typeof artifactNotionExports.$inferSelect;

export type ArtifactListCursor = { updatedAt: string; id: string };

export type NewArtifactCitation = {
  n: string;
  kind: "passage" | "tool_result";
  sourceId?: string | null;
  sourceVersion?: number | null;
  toolCallId?: string | null;
  sourceTitle: string;
  sourceKind: string;
  sourceLink?: string | null;
  location?: string;
  passage: string;
  contextBefore?: string;
  contextAfter?: string;
};

export type NewArtifactVersion = {
  origin: ArtifactVersionOrigin;
  summary?: string | null;
  filename: string;
  mimeType: string;
  /** Stored as given. When omitted, the canonical version path is used. */
  blobPath?: string;
  byteSize: number;
  sha256: string;
  model?: string | null;
  citations?: NewArtifactCitation[];
};

export type ClaimResult<T extends { status: string }> =
  | { ok: true; row: T }
  | {
      ok: false;
      reason: "not_found" | "persona_mismatch" | "conflict";
      row: T | null;
    };

async function personaOwned(db: Db, ownerId: string, personaId: string) {
  const [row] = await db
    .select({ id: personas.id })
    .from(personas)
    .where(and(eq(personas.ownerId, ownerId), eq(personas.id, personaId)));
  return !!row;
}

async function citationsOwned(
  db: Db,
  ownerId: string,
  citations: NewArtifactCitation[] | undefined,
) {
  for (const citation of citations ?? []) {
    if (citation.sourceId) {
      const [row] = await db
        .select({ id: knowledgeSources.id })
        .from(knowledgeSources)
        .where(
          and(
            eq(knowledgeSources.ownerId, ownerId),
            eq(knowledgeSources.id, citation.sourceId),
          ),
        );
      if (!row) return false;
    }
    if (citation.toolCallId) {
      const [row] = await db
        .select({ id: toolCalls.id })
        .from(toolCalls)
        .where(
          and(
            eq(toolCalls.ownerId, ownerId),
            eq(toolCalls.id, citation.toolCallId),
          ),
        );
      if (!row) return false;
    }
  }
  return true;
}

async function insertVersion(
  db: Db,
  ownerId: string,
  artifactId: string,
  versionNo: number,
  input: NewArtifactVersion,
) {
  const [row] = await db
    .insert(artifactVersions)
    .values({
      id: randomUUID(),
      ownerId,
      artifactId,
      version: versionNo,
      origin: input.origin,
      summary: input.summary ?? null,
      filename: input.filename,
      mimeType: input.mimeType,
      blobPath:
        input.blobPath ??
        artifactVersionBlobPath(ownerId, artifactId, versionNo, input.filename),
      byteSize: input.byteSize,
      sha256: input.sha256,
      model: input.model ?? null,
    })
    .returning();
  if (input.citations?.length) {
    await db.insert(artifactCitations).values(
      input.citations.map((citation) => ({
        id: randomUUID(),
        ownerId,
        artifactVersionId: row.id,
        n: citation.n,
        kind: citation.kind,
        sourceId: citation.sourceId ?? null,
        sourceVersion: citation.sourceVersion ?? null,
        toolCallId: citation.toolCallId ?? null,
        sourceTitle: citation.sourceTitle,
        sourceKind: citation.sourceKind,
        sourceLink: citation.sourceLink ?? null,
        location: citation.location ?? "",
        passage: citation.passage,
        contextBefore: citation.contextBefore ?? "",
        contextAfter: citation.contextAfter ?? "",
      })),
    );
  }
  return row;
}

export async function listArtifacts(
  db: Db,
  ownerId: string,
  filter: {
    personaId?: string;
    type?: ArtifactType;
    cursor?: ArtifactListCursor;
    limit?: number;
  } = {},
): Promise<{ items: ArtifactRow[]; nextCursor: ArtifactListCursor | null }> {
  const limit = Math.min(Math.max(filter.limit ?? 50, 1), 100);
  const cursor = filter.cursor
    ? or(
        lt(artifacts.updatedAt, new Date(filter.cursor.updatedAt)),
        and(
          eq(artifacts.updatedAt, new Date(filter.cursor.updatedAt)),
          lt(artifacts.id, filter.cursor.id),
        ),
      )
    : undefined;
  const items = await db
    .select()
    .from(artifacts)
    .where(
      and(
        eq(artifacts.ownerId, ownerId),
        filter.personaId
          ? eq(artifacts.personaId, filter.personaId)
          : undefined,
        filter.type ? eq(artifacts.type, filter.type) : undefined,
        cursor,
      ),
    )
    .orderBy(desc(artifacts.updatedAt), desc(artifacts.id))
    .limit(limit);
  const last = items.at(-1);
  return {
    items,
    nextCursor:
      items.length === limit && last
        ? { updatedAt: last.updatedAt.toISOString(), id: last.id }
        : null,
  };
}

/** The artifact, one version (current unless `version` is set), and that version's citations. */
export async function getArtifact(
  db: Db,
  ownerId: string,
  artifactId: string,
  opts: { version?: number; personaId?: string } = {},
): Promise<{
  artifact: ArtifactRow;
  version: ArtifactVersionRow;
  citations: ArtifactCitationRow[];
} | null> {
  const [artifact] = await db
    .select()
    .from(artifacts)
    .where(and(eq(artifacts.ownerId, ownerId), eq(artifacts.id, artifactId)));
  if (!artifact) return null;
  if (opts.personaId && artifact.personaId !== opts.personaId) return null;
  const versionNo = opts.version ?? artifact.currentVersion;
  const [version] = await db
    .select()
    .from(artifactVersions)
    .where(
      and(
        eq(artifactVersions.ownerId, ownerId),
        eq(artifactVersions.artifactId, artifact.id),
        eq(artifactVersions.version, versionNo),
      ),
    );
  if (!version) return null;
  const citations = await db
    .select()
    .from(artifactCitations)
    .where(
      and(
        eq(artifactCitations.ownerId, ownerId),
        eq(artifactCitations.artifactVersionId, version.id),
      ),
    )
    .orderBy(artifactCitations.n);
  return { artifact, version, citations };
}

/** Thrown by `insertArtifact` when the persona already has `maxPerPersona` artifacts. */
export class ArtifactLimitReached extends Error {
  constructor() {
    super("The persona is at its artifact limit");
  }
}

/**
 * Inserts an artifact and its immutable v1. Skill-run columns stay NULL. With
 * `maxPerPersona`, refuses (ArtifactLimitReached)
 * when the persona already has that many, counted under a per-persona lock (#41).
 */
export async function insertArtifact(
  db: Db,
  ownerId: string,
  input: {
    id?: string;
    personaId: string;
    type: ArtifactType;
    origin: ArtifactOrigin;
    title: string;
    runId?: string | null;
    originRef?: string | null;
    version: NewArtifactVersion;
  },
  opts: { maxPerPersona?: number } = {},
): Promise<{ artifact: ArtifactRow; version: ArtifactVersionRow } | null> {
  const insert = async (tx: unknown) => {
    const q = tx as unknown as Db;
    if (!(await personaOwned(q, ownerId, input.personaId))) return null;
    if (opts.maxPerPersona !== undefined) {
      // #41: the count and the insert happen under one per-persona lock, so creates made
      // at once can't all pass the count. READ COMMITTED: see account/isolation.ts.
      await q.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`artifact_cap:${ownerId}:${input.personaId}`}))`,
      );
      const [row] = await q
        .select({ n: count() })
        .from(artifacts)
        .where(
          and(
            eq(artifacts.ownerId, ownerId),
            eq(artifacts.personaId, input.personaId),
          ),
        );
      if ((row?.n ?? 0) >= opts.maxPerPersona) throw new ArtifactLimitReached();
    }
    if (input.runId) {
      const [run] = await q
        .select({ id: runs.id })
        .from(runs)
        .where(and(eq(runs.ownerId, ownerId), eq(runs.id, input.runId)));
      if (!run) return null;
    }
    if (!(await citationsOwned(q, ownerId, input.version.citations)))
      return null;
    const id = input.id ?? randomUUID();
    const [artifact] = await q
      .insert(artifacts)
      .values({
        id,
        ownerId,
        personaId: input.personaId,
        type: input.type,
        origin: input.origin,
        title: input.title,
        currentVersion: 1,
        runId: input.runId ?? null,
        originRef: input.originRef ?? null,
      })
      .returning();
    const version = await insertVersion(q, ownerId, id, 1, input.version);
    return { artifact, version };
  };
  return opts.maxPerPersona === undefined
    ? db.transaction(insert)
    : db.transaction(insert, READ_COMMITTED);
}

/**
 * Appends v(N+1) and bumps `current_version`. Prior versions stay unchanged. Null when
 * the artifact is gone, so the caller removes the file it stored. READ COMMITTED (#42):
 * after waiting on a delete the lock finds no row and returns null, rather than failing
 * with a serialization error that would leave that file behind.
 */
export async function appendArtifactVersion(
  db: Db,
  ownerId: string,
  artifactId: string,
  input: NewArtifactVersion & { personaId?: string },
): Promise<{ artifact: ArtifactRow; version: ArtifactVersionRow } | null> {
  return db.transaction(async (tx) => {
    const q = tx as unknown as Db;
    const [current] = await q
      .select()
      .from(artifacts)
      .where(and(eq(artifacts.ownerId, ownerId), eq(artifacts.id, artifactId)))
      .for("update");
    if (!current) return null;
    if (input.personaId && current.personaId !== input.personaId) return null;
    if (!(await citationsOwned(q, ownerId, input.citations))) return null;
    const versionNo = current.currentVersion + 1;
    const version = await insertVersion(
      q,
      ownerId,
      artifactId,
      versionNo,
      input,
    );
    const [artifact] = await q
      .update(artifacts)
      .set({ currentVersion: versionNo, updatedAt: new Date() })
      .where(and(eq(artifacts.ownerId, ownerId), eq(artifacts.id, artifactId)))
      .returning();
    return { artifact, version };
  }, READ_COMMITTED);
}

export async function insertArtifactProposal(
  db: Db,
  ownerId: string,
  input: {
    personaId: string;
    conversationId: string;
    messageId: string;
    action: "create" | "revise";
    targetArtifactId?: string | null;
    baseVersion?: number | null;
    type: ArtifactType;
    title: string;
    summary?: string | null;
    mimeType: string;
    contentBlobPath?: string;
    contentHash: string;
    byteSize: number;
    citationsSnapshot?: ArtifactCitationSnapshot[];
    /** Set when the blob path was chosen before the insert. */
    id?: string;
  },
): Promise<ArtifactProposalRow | null> {
  return db.transaction(async (tx) => {
    const q = tx as unknown as Db;
    if (!(await personaOwned(q, ownerId, input.personaId))) return null;
    const [conversation] = await q
      .select({ id: conversations.id, personaId: conversations.personaId })
      .from(conversations)
      .where(
        and(
          eq(conversations.ownerId, ownerId),
          eq(conversations.id, input.conversationId),
        ),
      );
    if (!conversation) return null;
    if (conversation.personaId && conversation.personaId !== input.personaId)
      return null;
    if (input.action === "revise") {
      if (!input.targetArtifactId || input.baseVersion == null) return null;
      const [target] = await q
        .select({ id: artifacts.id, personaId: artifacts.personaId })
        .from(artifacts)
        .where(
          and(
            eq(artifacts.ownerId, ownerId),
            eq(artifacts.id, input.targetArtifactId),
          ),
        );
      if (!target || target.personaId !== input.personaId) return null;
    } else if (input.targetArtifactId || input.baseVersion != null) {
      return null;
    }
    const id = input.id ?? randomUUID();
    const [row] = await q
      .insert(artifactProposals)
      .values({
        id,
        ownerId,
        personaId: input.personaId,
        conversationId: input.conversationId,
        messageId: input.messageId,
        action: input.action,
        targetArtifactId:
          input.action === "revise" ? input.targetArtifactId : null,
        baseVersion: input.action === "revise" ? input.baseVersion : null,
        type: input.type,
        title: input.title,
        summary: input.summary ?? null,
        mimeType: input.mimeType,
        contentBlobPath:
          input.contentBlobPath ?? artifactProposalBlobPath(ownerId, id),
        contentHash: input.contentHash,
        byteSize: input.byteSize,
        citationsSnapshot: input.citationsSnapshot ?? [],
      })
      .returning();
    return row;
  });
}

/** Conditional claim `proposed` → `approved` or `declined`. A second call conflicts. */
export async function claimArtifactProposal(
  db: Db,
  ownerId: string,
  proposalId: string,
  decision: "approve" | "decline",
  opts: { personaId?: string } = {},
): Promise<ClaimResult<ArtifactProposalRow>> {
  const status = decision === "approve" ? "approved" : "declined";
  const claimed = await db
    .update(artifactProposals)
    .set({ status, decidedAt: new Date() })
    .where(
      and(
        eq(artifactProposals.ownerId, ownerId),
        eq(artifactProposals.id, proposalId),
        eq(artifactProposals.status, "proposed"),
        opts.personaId
          ? eq(artifactProposals.personaId, opts.personaId)
          : undefined,
      ),
    )
    .returning();
  if (claimed[0]) return { ok: true, row: claimed[0] };
  const [row] = await db
    .select()
    .from(artifactProposals)
    .where(
      and(
        eq(artifactProposals.ownerId, ownerId),
        eq(artifactProposals.id, proposalId),
      ),
    );
  if (!row) return { ok: false, reason: "not_found", row: null };
  if (opts.personaId && row.personaId !== opts.personaId) {
    return { ok: false, reason: "persona_mismatch", row: null };
  }
  return { ok: false, reason: "conflict", row };
}

export async function prepareNotionExport(
  db: Db,
  ownerId: string,
  input: {
    personaId: string;
    artifactId: string;
    artifactVersion: number;
    toolSourceId?: string | null;
    origin: "owner" | "persona_proposal";
    originRef?: string | null;
    title: string;
    parentId?: string | null;
    parentTitle?: string | null;
    contentBlobPath?: string;
    contentHash: string;
  },
): Promise<ArtifactNotionExportRow | null> {
  return db.transaction(async (tx) => {
    const q = tx as unknown as Db;
    if (!(await personaOwned(q, ownerId, input.personaId))) return null;
    const [artifact] = await q
      .select({ id: artifacts.id })
      .from(artifacts)
      .where(
        and(
          eq(artifacts.ownerId, ownerId),
          eq(artifacts.id, input.artifactId),
          eq(artifacts.personaId, input.personaId),
        ),
      );
    if (!artifact) return null;
    const [version] = await q
      .select({ id: artifactVersions.id })
      .from(artifactVersions)
      .where(
        and(
          eq(artifactVersions.ownerId, ownerId),
          eq(artifactVersions.artifactId, artifact.id),
          eq(artifactVersions.version, input.artifactVersion),
        ),
      );
    if (!version) return null;
    if (input.toolSourceId) {
      const [source] = await q
        .select({ id: toolSources.id })
        .from(toolSources)
        .where(
          and(
            eq(toolSources.ownerId, ownerId),
            eq(toolSources.id, input.toolSourceId),
            eq(toolSources.personaId, input.personaId),
          ),
        );
      if (!source) return null;
    }
    const id = randomUUID();
    const [row] = await q
      .insert(artifactNotionExports)
      .values({
        id,
        ownerId,
        personaId: input.personaId,
        artifactId: artifact.id,
        artifactVersion: input.artifactVersion,
        toolSourceId: input.toolSourceId ?? null,
        origin: input.origin,
        originRef: input.originRef ?? null,
        title: input.title,
        parentId: input.parentId ?? null,
        parentTitle: input.parentTitle ?? null,
        contentBlobPath:
          input.contentBlobPath ?? artifactNotionExportBlobPath(ownerId, id),
        contentHash: input.contentHash,
        status: "prepared",
      })
      .returning();
    return row;
  });
}

/** Conditional claim `prepared` → `creating`. A second call conflicts. */
export async function claimNotionExport(
  db: Db,
  ownerId: string,
  exportId: string,
  opts: { personaId?: string } = {},
): Promise<ClaimResult<ArtifactNotionExportRow>> {
  const claimed = await db
    .update(artifactNotionExports)
    .set({ status: "creating" })
    .where(
      and(
        eq(artifactNotionExports.ownerId, ownerId),
        eq(artifactNotionExports.id, exportId),
        eq(artifactNotionExports.status, "prepared"),
        opts.personaId
          ? eq(artifactNotionExports.personaId, opts.personaId)
          : undefined,
      ),
    )
    .returning();
  if (claimed[0]) return { ok: true, row: claimed[0] };
  const [row] = await db
    .select()
    .from(artifactNotionExports)
    .where(
      and(
        eq(artifactNotionExports.ownerId, ownerId),
        eq(artifactNotionExports.id, exportId),
      ),
    );
  if (!row) return { ok: false, reason: "not_found", row: null };
  if (opts.personaId && row.personaId !== opts.personaId) {
    return { ok: false, reason: "persona_mismatch", row: null };
  }
  return { ok: false, reason: "conflict", row };
}

function uniquePaths(paths: Array<string | null | undefined>): string[] {
  return [...new Set(paths.filter((path): path is string => !!path))].sort();
}

/** Version, proposal, and Notion-export blob paths for one artifact (009 D3). */
export async function collectArtifactBlobPaths(
  db: Db,
  ownerId: string,
  artifactId: string,
  opts: { personaId?: string } = {},
): Promise<string[]> {
  const [artifact] = await db
    .select({ id: artifacts.id, personaId: artifacts.personaId })
    .from(artifacts)
    .where(and(eq(artifacts.ownerId, ownerId), eq(artifacts.id, artifactId)));
  if (!artifact) return [];
  if (opts.personaId && artifact.personaId !== opts.personaId) return [];
  const versions = await db
    .select({ path: artifactVersions.blobPath })
    .from(artifactVersions)
    .where(
      and(
        eq(artifactVersions.ownerId, ownerId),
        eq(artifactVersions.artifactId, artifactId),
      ),
    );
  const proposals = await db
    .select({ path: artifactProposals.contentBlobPath })
    .from(artifactProposals)
    .where(
      and(
        eq(artifactProposals.ownerId, ownerId),
        or(
          eq(artifactProposals.targetArtifactId, artifactId),
          eq(artifactProposals.createdArtifactId, artifactId),
        ),
      ),
    );
  const exports = await db
    .select({ path: artifactNotionExports.contentBlobPath })
    .from(artifactNotionExports)
    .where(
      and(
        eq(artifactNotionExports.ownerId, ownerId),
        eq(artifactNotionExports.artifactId, artifactId),
      ),
    );
  return uniquePaths([
    ...versions.map((row) => row.path),
    ...proposals.map((row) => row.path),
    ...exports.map((row) => row.path),
  ]);
}

/** Every artifact blob path owned by one persona, including proposals with no artifact yet. */
export async function collectPersonaArtifactBlobPaths(
  db: Db,
  ownerId: string,
  personaId: string,
): Promise<string[]> {
  const versions = await db
    .select({ path: artifactVersions.blobPath })
    .from(artifactVersions)
    .innerJoin(artifacts, eq(artifacts.id, artifactVersions.artifactId))
    .where(
      and(
        eq(artifactVersions.ownerId, ownerId),
        eq(artifacts.ownerId, ownerId),
        eq(artifacts.personaId, personaId),
      ),
    );
  const proposals = await db
    .select({ path: artifactProposals.contentBlobPath })
    .from(artifactProposals)
    .where(
      and(
        eq(artifactProposals.ownerId, ownerId),
        eq(artifactProposals.personaId, personaId),
      ),
    );
  const exports = await db
    .select({ path: artifactNotionExports.contentBlobPath })
    .from(artifactNotionExports)
    .where(
      and(
        eq(artifactNotionExports.ownerId, ownerId),
        eq(artifactNotionExports.personaId, personaId),
      ),
    );
  return uniquePaths([
    ...versions.map((row) => row.path),
    ...proposals.map((row) => row.path),
    ...exports.map((row) => row.path),
  ]);
}
