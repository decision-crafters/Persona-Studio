import "server-only";
import { tool } from "ai";
import { z } from "zod";
import type { Db } from "../db/client";
import { PROPOSE_MEMORY_TOOL } from "../mcp/policy";
import { acceptedMemoryTexts, insertProposal } from "../repos/memory";
import { ToolCallError } from "../chat/tools";
import {
  MEMORY_TEXT_MAX,
  cleanMemoryText,
  isSimilarMemory,
} from "@/lib/memory-states";
import type { MemoryProposalPartData } from "@/lib/chat/types";
import { memoryOrigin, type MemoryOriginSources } from "@/lib/memory-origin";

/**
 * The internal `propose_memory` tool (T092; FR-026, roadmap C-12). It is the only way
 * a persona can ask to remember something, and all it does is write a `proposed` row:
 * nothing is used in a reply until the owner accepts the proposal card. It needs no
 * tool approval card for that reason (`chatApprovalFor`).
 *
 * Proposals made in this request are kept in `proposals` by AI SDK toolCallId so the
 * chat route can emit a `data-memory-proposal` part right after the tool output.
 */
export const MAX_PROPOSALS_PER_REPLY = 3;

export function createMemoryTool(
  db: Db,
  ownerId: string,
  ctx: {
    personaId: string;
    originMessageId: string | null;
    /** What this turn could have drawn on, read when a proposal is made (009 I5). */
    origins?: () => MemoryOriginSources;
  },
) {
  const proposals = new Map<string, MemoryProposalPartData>();
  const proposeMemory = tool({
    description:
      "Ask the user to let you remember something about them or their work for later conversations. The user decides on a card; nothing is saved until they accept.",
    inputSchema: z.object({
      text: z
        .string()
        .min(1)
        .max(MEMORY_TEXT_MAX)
        .describe("One short sentence to remember, in the third person."),
    }),
    execute: async ({ text }, { toolCallId }) => {
      if (proposals.size >= MAX_PROPOSALS_PER_REPLY)
        throw new ToolCallError("Too many memory proposals in one reply.");
      const clean = cleanMemoryText(text);
      if (!clean) throw new ToolCallError("That memory is empty or too long.");
      const accepted = await acceptedMemoryTexts(db, ownerId, ctx.personaId);
      const row = await insertProposal(db, ownerId, {
        personaId: ctx.personaId,
        text: clean,
        originMessageId: ctx.originMessageId,
      });
      proposals.set(toolCallId, {
        memoryId: row.id,
        text: clean,
        status: "proposed",
        ...(ctx.originMessageId
          ? { originMessageId: ctx.originMessageId }
          : {}),
        similarExists: accepted.some((a) => isSimilarMemory(a, clean)),
        ...(ctx.origins ? memoryOrigin(clean, ctx.origins()) : {}),
      });
      return { proposalId: row.id, status: "pending_user_approval" as const };
    },
  });
  return { tools: { [PROPOSE_MEMORY_TOOL]: proposeMemory }, proposals };
}
