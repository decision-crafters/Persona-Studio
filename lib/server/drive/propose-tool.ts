import "server-only";
import { tool, type ToolSet } from "ai";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client";
import {
  driveDocumentCreations,
  driveFiles,
  knowledgeSources,
} from "../db/schema";
import { PROPOSE_DRIVE_DOCUMENT_TOOL } from "../mcp/policy";
import { listToolSources, listToolsForSource } from "../repos/tools";
import { ToolCallError } from "../chat/tools";
import type { RetrievedPassage } from "../ai/citations";
import type { DriveDocumentProposalPartData } from "@/lib/chat/types";
import type { SourceEntry } from "./document-format";
import { OWNER_TEXT_MAX, storeCreation } from "./documents";
import { isDriveToolSource } from "./recognize";

/**
 * The internal `propose_drive_document` tool (006 US5-3, FR-019). A persona can only
 * *propose* a Drive document: the tool writes a `proposed` creation with the content and
 * a Sources section built on the server from this turn's passages, and nothing else.
 * Nothing reaches Drive until the owner approves the proposal card and confirms the
 * save. The tool takes no folder: the owner picks it when saving (FR-020).
 *
 * Offered only when the persona has a Drive tool source whose create_file is on.
 */
export const MAX_DRIVE_PROPOSALS_PER_REPLY = 1;

/** The persona's Drive tool source that can create files, if any. */
async function creatingDriveSource(db: Db, ownerId: string, personaId: string) {
  for (const source of await listToolSources(db, ownerId, personaId)) {
    if (!source.enabled) continue;
    const tools = await listToolsForSource(db, ownerId, source.id);
    if (!isDriveToolSource(tools.map((t) => t.name))) continue;
    const create = tools.find((t) => t.name === "create_file");
    if (create && create.permission !== "off" && !create.drifted) return source;
  }
  return null;
}

/** Sources for the markers [n] the content uses, from this turn's passages. */
async function sourcesFor(
  db: Db,
  ownerId: string,
  content: string,
  passages: RetrievedPassage[],
): Promise<SourceEntry[]> {
  const used = new Set(
    [...content.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])),
  );
  const cited = passages.filter((p) => used.has(p.n));
  if (!cited.length) return [];
  const ids = [...new Set(cited.map((p) => p.sourceId))];
  const links = new Map<string, string>();
  for (const f of await db
    .select({ sourceId: driveFiles.sourceId, viewUrl: driveFiles.viewUrl })
    .from(driveFiles)
    .where(
      and(eq(driveFiles.ownerId, ownerId), inArray(driveFiles.sourceId, ids)),
    ))
    links.set(f.sourceId, f.viewUrl);
  for (const s of await db
    .select({ id: knowledgeSources.id, url: knowledgeSources.url })
    .from(knowledgeSources)
    .where(
      and(
        eq(knowledgeSources.ownerId, ownerId),
        inArray(knowledgeSources.id, ids),
      ),
    ))
    if (s.url && !links.has(s.id)) links.set(s.id, s.url);
  return cited.map((p) => ({
    n: String(p.n),
    sourceTitle: p.sourceTitle,
    location: p.location,
    link: links.get(p.sourceId),
  }));
}

export async function createDriveProposalTool(
  db: Db,
  ownerId: string,
  ctx: {
    personaId: string;
    messageId: string;
    passages: RetrievedPassage[];
  },
): Promise<{
  tools: ToolSet;
  proposals: Map<string, DriveDocumentProposalPartData>;
}> {
  const proposals = new Map<string, DriveDocumentProposalPartData>();
  // Counted before any await: calls in one step run concurrently (DR9). A reply resumed
  // after an approval card keeps its message id, so its earlier proposals count too.
  let started = (
    await db
      .select({ id: driveDocumentCreations.id })
      .from(driveDocumentCreations)
      .where(
        and(
          eq(driveDocumentCreations.ownerId, ownerId),
          eq(driveDocumentCreations.origin, "persona_proposal"),
          eq(driveDocumentCreations.originRef, ctx.messageId),
        ),
      )
  ).length;
  const source = await creatingDriveSource(db, ownerId, ctx.personaId);
  if (!source) return { tools: {}, proposals };

  const proposeDriveDocument = tool({
    description:
      "Propose saving a new document to the user's Google Drive. The user sees the full content on a card and decides; nothing is saved unless they approve and confirm. Cite your sources with [n] markers.",
    inputSchema: z.object({
      title: z.string().trim().min(1).max(200).describe("The document's name."),
      content: z
        .string()
        .trim()
        .min(1)
        .max(OWNER_TEXT_MAX)
        .describe(
          "The document's text in Markdown, with [n] citation markers.",
        ),
    }),
    execute: async ({ title, content }, { toolCallId }) => {
      if (started >= MAX_DRIVE_PROPOSALS_PER_REPLY)
        throw new ToolCallError("Only one document proposal per reply.");
      started++;
      const entries = await sourcesFor(db, ownerId, content, ctx.passages);
      const stored = await storeCreation(db, ownerId, {
        personaId: ctx.personaId,
        toolSourceId: source.id,
        origin: "persona_proposal",
        originRef: ctx.messageId,
        title,
        body: content,
        entries,
        status: "proposed",
      });
      proposals.set(toolCallId, {
        creationId: stored.id,
        title,
        content: stored.content,
        sourceCount: stored.sourceCount,
        status: "proposed",
      });
      return {
        proposalId: stored.id,
        status: "pending_user_approval" as const,
      };
    },
  });
  return {
    tools: { [PROPOSE_DRIVE_DOCUMENT_TOOL]: proposeDriveDocument },
    proposals,
  };
}
