import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { tool, type ToolSet } from "ai";
import { z } from "zod";
import type { Db } from "../db/client";
import { artifactProposals } from "../db/schema";
import { artifactProposalBlobPath, getBlobStore } from "../blob";
import { computeLineDiff } from "@/lib/artifacts/diff";
import type { ArtifactProposalPartData } from "@/lib/artifacts/types";
import {
  buildCitations,
  type RetrievedPassage,
  type ToolResultForCitation,
} from "../ai/citations";
import { ToolCallError } from "../chat/tools";
import {
  ARTIFACT_PROPOSALS_REVIEWED,
  PROPOSE_ARTIFACT_REVISION_TOOL,
  PROPOSE_ARTIFACT_TOOL,
} from "../mcp/policy";
import { getArtifact, insertArtifactProposal } from "../repos/artifacts";
import type { ArtifactCitationSnapshot } from "../db/schema";

/** Planted text cannot flood a reply (011 AR5). Counted before any await. */
export const MAX_ARTIFACT_PROPOSALS_PER_REPLY = 3;

const MAX_TEXT_BYTES = 200 * 1024;

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function isText(mime: string): boolean {
  const base = mime.split(";")[0]?.trim().toLowerCase() ?? "";
  return base === "text/markdown" || base === "text/plain";
}

function citationsFor(
  content: string,
  passages: RetrievedPassage[],
  toolResults: ToolResultForCitation[],
): ArtifactCitationSnapshot[] {
  return buildCitations(
    content,
    passages,
    () => randomUUID(),
    toolResults,
  ).citations.map((citation) => ({
    n: citation.n,
    kind: citation.kind,
    sourceId: citation.sourceId ?? null,
    sourceVersion: citation.sourceVersion ?? null,
    toolCallId: null,
    sourceTitle: citation.sourceTitle,
    sourceKind: citation.sourceKind,
    location: citation.location,
    passage: citation.passage,
    contextBefore: (citation.contextBefore ?? "").slice(0, 600),
    contextAfter: (citation.contextAfter ?? "").slice(0, 600),
  }));
}

/**
 * `propose_artifact` and `propose_artifact_revision` (011 US2, C-11). They write only
 * `artifact_proposals`. The owner approves the card before any artifact version exists.
 * Offered only while ARTIFACT_PROPOSALS_REVIEWED is on.
 */
export async function createArtifactProposalTools(
  db: Db,
  ownerId: string,
  ctx: {
    personaId: string;
    conversationId: string;
    messageId: string;
    passages: RetrievedPassage[];
    toolResults: () => ToolResultForCitation[];
  },
): Promise<{
  tools: ToolSet;
  proposals: Map<string, ArtifactProposalPartData>;
}> {
  const proposals = new Map<string, ArtifactProposalPartData>();
  if (!ARTIFACT_PROPOSALS_REVIEWED) return { tools: {}, proposals };
  let started = (
    await db
      .select({ id: artifactProposals.id })
      .from(artifactProposals)
      .where(
        and(
          eq(artifactProposals.ownerId, ownerId),
          eq(artifactProposals.messageId, ctx.messageId),
        ),
      )
  ).length;

  const reserve = () => {
    if (started >= MAX_ARTIFACT_PROPOSALS_PER_REPLY)
      throw new ToolCallError(
        "Only three artifact proposals can be made in one reply.",
      );
    started++;
  };

  const storeProposal = async (input: {
    toolCallId: string;
    action: "create" | "revise";
    title: string;
    content: string;
    summary?: string;
    targetArtifactId?: string;
    baseVersion?: number;
    diffPreview?: ArtifactProposalPartData["diffPreview"];
  }) => {
    const bytes = new TextEncoder().encode(input.content);
    if (bytes.byteLength > MAX_TEXT_BYTES)
      throw new ToolCallError("That artifact is larger than 200 KB.");
    const id = randomUUID();
    const contentBlobPath = artifactProposalBlobPath(ownerId, id);
    const snapshot = citationsFor(
      input.content,
      ctx.passages,
      ctx.toolResults(),
    );
    await getBlobStore().put(
      contentBlobPath,
      bytes,
      "text/plain; charset=utf-8",
    );
    const row = await insertArtifactProposal(db, ownerId, {
      id,
      personaId: ctx.personaId,
      conversationId: ctx.conversationId,
      messageId: ctx.messageId,
      action: input.action,
      targetArtifactId: input.targetArtifactId ?? null,
      baseVersion: input.baseVersion ?? null,
      type: "markdown",
      title: input.title,
      summary: input.summary ?? null,
      mimeType: "text/markdown",
      contentBlobPath,
      contentHash: sha256(bytes),
      byteSize: bytes.byteLength,
      citationsSnapshot: snapshot,
    });
    if (!row) {
      await getBlobStore().del([contentBlobPath]);
      throw new ToolCallError("That artifact isn't available to this persona.");
    }
    const part: ArtifactProposalPartData = {
      proposalId: row.id,
      action: input.action,
      ...(input.targetArtifactId
        ? { targetArtifactId: input.targetArtifactId }
        : {}),
      ...(input.action === "revise" ? { targetTitle: input.title } : {}),
      ...(input.baseVersion != null ? { baseVersion: input.baseVersion } : {}),
      type: "markdown",
      title: input.title,
      ...(input.summary ? { summary: input.summary } : {}),
      content: input.content,
      ...(input.diffPreview ? { diffPreview: input.diffPreview } : {}),
      citationCount: snapshot.length,
      status: "proposed",
    };
    proposals.set(input.toolCallId, part);
    return { proposalId: row.id, status: "pending_user_approval" as const };
  };

  const proposeArtifact = tool({
    description:
      "Propose a new Markdown artifact for the user to keep. They see the full text on a card and decide. Nothing is saved unless they approve. Cite sources with [n] or [Tn].",
    inputSchema: z.object({
      title: z.string().trim().min(1).max(200),
      content: z.string().min(1),
      summary: z.string().trim().max(500).optional(),
    }),
    execute: async ({ title, content, summary }, { toolCallId }) => {
      reserve();
      return storeProposal({
        toolCallId,
        action: "create",
        title,
        content,
        summary,
      });
    },
  });

  const proposeRevision = tool({
    description:
      "Propose a new version of one of this persona's Markdown artifacts. The user sees a before/after diff and decides. Nothing changes unless they approve.",
    inputSchema: z.object({
      artifactId: z.string().uuid(),
      title: z.string().trim().min(1).max(200).optional(),
      content: z.string().min(1),
      summary: z.string().trim().min(1).max(500),
    }),
    execute: async (
      { artifactId, title, content, summary },
      { toolCallId },
    ) => {
      reserve();
      const current = await getArtifact(db, ownerId, artifactId, {
        personaId: ctx.personaId,
      });
      if (!current || !isText(current.version.mimeType))
        throw new ToolCallError(
          "That artifact isn't a text artifact for this persona.",
        );
      const stored = await getBlobStore().get(current.version.blobPath);
      const before = stored ? new TextDecoder().decode(stored.bytes) : "";
      const diff = computeLineDiff(before, content);
      return storeProposal({
        toolCallId,
        action: "revise",
        title: title ?? current.artifact.title,
        content,
        summary,
        targetArtifactId: current.artifact.id,
        baseVersion: current.artifact.currentVersion,
        diffPreview: diff.tooLargeToDiff ? undefined : diff.lines,
      });
    },
  });

  return {
    tools: {
      [PROPOSE_ARTIFACT_TOOL]: proposeArtifact,
      [PROPOSE_ARTIFACT_REVISION_TOOL]: proposeRevision,
    },
    proposals,
  };
}
