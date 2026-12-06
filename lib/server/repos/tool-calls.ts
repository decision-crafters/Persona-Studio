import "server-only";
import { and, asc, eq, gte, isNotNull } from "drizzle-orm";
import { createHash } from "node:crypto";
import type { Db } from "../db/client";
import {
  conversations,
  rooms,
  toolCalls,
  toolSources,
  tools,
} from "../db/schema";
import { canonicalJson } from "../mcp/fingerprint";
import type { ApprovalRow } from "../approvals/summary";

/**
 * Owner-scoped tool calls and approvals (T077; FR-022, FR-023, SC-004).
 *
 * Lifecycle in R3 (every call needs approval):
 *   pending ──decide(approve)──▶ approved ──claim──▶ running ──▶ completed | failed
 *   pending ──decide(decline)──▶ declined (terminal)
 * 012 (C-11 as amended): a call a schedule pre-approved skips the card. It is inserted
 * straight into `running` (`insertAutoCall`), and only the request that inserted it runs it.
 * Each transition is one conditional UPDATE, so concurrent requests can't decide or
 * run a call twice. Only the request that wins the claim runs the tool.
 */
export type ToolCallRow = typeof toolCalls.$inferSelect;

export function hashArgs(args: unknown): string {
  return createHash("sha256")
    .update(canonicalJson(args ?? {}))
    .digest("hex");
}

/** Row id for an AI SDK tool call in a conversation. */
export function toolCallRowId(conversationId: string, toolCallId: string) {
  return `${conversationId}:${toolCallId}`;
}

export async function insertPendingCall(
  db: Db,
  ownerId: string,
  input: {
    conversationId: string;
    messageId: string;
    personaId: string;
    toolId: string;
    toolCallId: string;
    approvalId: string;
    args: Record<string, unknown>;
  },
) {
  const [row] = await db
    .insert(toolCalls)
    .values({
      id: toolCallRowId(input.conversationId, input.toolCallId),
      ownerId,
      conversationId: input.conversationId,
      messageId: input.messageId,
      personaId: input.personaId,
      toolId: input.toolId,
      approvalId: input.approvalId,
      args: input.args,
      argsHash: hashArgs(input.args),
      status: "pending",
    })
    .onConflictDoNothing()
    .returning();
  return row ?? null;
}

/**
 * A call a schedule pre-approved (012 FR-021; threat-model SR6), inserted as `running`
 * with `decided_by = 'schedule'`. Returns the row only to the request that inserted it,
 * which alone may run the tool; a replayed or concurrent call id gets null.
 */
export async function insertAutoCall(
  db: Db,
  ownerId: string,
  input: {
    conversationId: string;
    messageId: string;
    personaId: string;
    toolId: string;
    toolCallId: string;
    scheduleId: string;
    args: Record<string, unknown>;
  },
) {
  const now = new Date();
  const [row] = await db
    .insert(toolCalls)
    .values({
      id: toolCallRowId(input.conversationId, input.toolCallId),
      ownerId,
      conversationId: input.conversationId,
      messageId: input.messageId,
      personaId: input.personaId,
      toolId: input.toolId,
      args: input.args,
      argsHash: hashArgs(input.args),
      status: "running",
      decidedBy: "schedule",
      scheduleId: input.scheduleId,
      decidedAt: now,
      startedAt: now,
    })
    .onConflictDoNothing()
    .returning();
  return row ?? null;
}

export async function getCallByApproval(
  db: Db,
  ownerId: string,
  approvalId: string,
) {
  const [row] = await db
    .select()
    .from(toolCalls)
    .where(
      and(eq(toolCalls.ownerId, ownerId), eq(toolCalls.approvalId, approvalId)),
    );
  return row ?? null;
}

export async function getCall(db: Db, ownerId: string, id: string) {
  const [row] = await db
    .select()
    .from(toolCalls)
    .where(and(eq(toolCalls.ownerId, ownerId), eq(toolCalls.id, id)));
  return row ?? null;
}

export async function listCalls(
  db: Db,
  ownerId: string,
  conversationId: string,
) {
  return db
    .select()
    .from(toolCalls)
    .where(
      and(
        eq(toolCalls.ownerId, ownerId),
        eq(toolCalls.conversationId, conversationId),
      ),
    )
    .orderBy(asc(toolCalls.id));
}

/**
 * Records the owner's decision on a pending call. Returns the updated row, or null
 * when the call is not pending in this conversation (already decided, unknown,
 * another owner's, or another conversation's).
 */
export async function decideCall(
  db: Db,
  ownerId: string,
  input: { conversationId: string; approvalId: string; approved: boolean },
) {
  const [row] = await db
    .update(toolCalls)
    .set({
      status: input.approved ? "approved" : "declined",
      decidedAt: new Date(),
      decidedBy: "owner",
    })
    .where(
      and(
        eq(toolCalls.ownerId, ownerId),
        eq(toolCalls.conversationId, input.conversationId),
        eq(toolCalls.approvalId, input.approvalId),
        eq(toolCalls.status, "pending"),
      ),
    )
    .returning();
  return row ?? null;
}

/** approved → running. Only the caller that gets a row back may run the tool. */
export async function claimCall(db: Db, ownerId: string, id: string) {
  const [row] = await db
    .update(toolCalls)
    .set({ status: "running", startedAt: new Date() })
    .where(
      and(
        eq(toolCalls.ownerId, ownerId),
        eq(toolCalls.id, id),
        eq(toolCalls.status, "approved"),
      ),
    )
    .returning();
  return row ?? null;
}

export async function finishCall(
  db: Db,
  ownerId: string,
  id: string,
  outcome: { result: unknown } | { error: string },
) {
  const [row] = await db
    .update(toolCalls)
    .set(
      "error" in outcome
        ? { status: "failed", error: outcome.error, finishedAt: new Date() }
        : {
            status: "completed",
            result: outcome.result as never,
            finishedAt: new Date(),
          },
    )
    .where(
      and(
        eq(toolCalls.ownerId, ownerId),
        eq(toolCalls.id, id),
        eq(toolCalls.status, "running"),
      ),
    )
    .returning();
  return row ?? null;
}

/**
 * Settings → Tool approvals: the owner's calls in conversations active since `since`, with
 * each tool's name, server and kind (null once the tool is removed). Names and states only:
 * a call's arguments and results are never selected.
 */
export async function listApprovalRows(
  db: Db,
  ownerId: string,
  since: Date,
): Promise<ApprovalRow[]> {
  const rows = await db
    .select({
      callId: toolCalls.id,
      conversationId: toolCalls.conversationId,
      conversationTitle: conversations.title,
      conversationKind: conversations.kind,
      conversationPersonaId: conversations.personaId,
      roomId: conversations.roomId,
      roomName: rooms.name,
      personaId: toolCalls.personaId,
      toolId: toolCalls.toolId,
      toolName: tools.name,
      serverName: toolSources.name,
      toolKind: tools.kind,
      status: toolCalls.status,
      decidedBy: toolCalls.decidedBy,
      hasCard: isNotNull(toolCalls.approvalId),
      decidedAt: toolCalls.decidedAt,
    })
    .from(toolCalls)
    .innerJoin(
      conversations,
      and(
        eq(conversations.id, toolCalls.conversationId),
        eq(conversations.ownerId, ownerId),
      ),
    )
    .leftJoin(
      rooms,
      and(eq(rooms.id, conversations.roomId), eq(rooms.ownerId, ownerId)),
    )
    .leftJoin(
      tools,
      and(eq(tools.id, toolCalls.toolId), eq(tools.ownerId, ownerId)),
    )
    .leftJoin(
      toolSources,
      and(
        eq(toolSources.id, tools.toolSourceId),
        eq(toolSources.ownerId, ownerId),
      ),
    )
    .where(
      and(
        eq(toolCalls.ownerId, ownerId),
        gte(conversations.lastMessageAt, since),
      ),
    );
  return rows.map((r) => ({
    ...r,
    hasCard: Boolean(r.hasCard),
  }));
}
