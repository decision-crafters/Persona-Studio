import "server-only";
import { and, asc, eq, gte, isNull, ne, or, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import {
  conversations,
  grantSessions,
  messages,
  roomRounds,
  roomRuns,
  sessionReadGrants,
  toolCalls,
} from "../db/schema";
import { sessionOpen, type SessionState } from "../grants/rules";

/**
 * 027: owner-scoped reads for session read grants (data-model.md). PR1 has reads only; the
 * writes that make, raise, reserve and stop grants come with the decision path (PR2), behind
 * `SESSION_READ_GRANT_REVIEWED`.
 */

export type GrantSessionRow = typeof grantSessions.$inferSelect;
export type SessionGrantRow = typeof sessionReadGrants.$inferSelect;

/**
 * The open session for a conversation (its own) or for a room run, or null. A session the
 * rules find closed (idle, or its run ended) is recorded as ended here, before answering, so
 * nothing later reads it as open (research R2).
 */
export async function currentSession(
  db: Db,
  ownerId: string,
  where: { conversationId: string; roomRunId: string | null },
  now: Date = new Date(),
): Promise<GrantSessionRow | null> {
  const [row] = await db
    .select()
    .from(grantSessions)
    .where(
      and(
        eq(grantSessions.ownerId, ownerId),
        eq(grantSessions.conversationId, where.conversationId),
        where.roomRunId
          ? eq(grantSessions.roomRunId, where.roomRunId)
          : isNull(grantSessions.roomRunId),
        isNull(grantSessions.endedAt),
      ),
    );
  if (!row) return null;
  const check = sessionOpen(await stateOf(db, ownerId, row), now);
  if (check.open) return row;
  if (check.reason !== "ended")
    await db
      .update(grantSessions)
      .set({ endedAt: now, endReason: check.reason })
      .where(
        and(
          eq(grantSessions.ownerId, ownerId),
          eq(grantSessions.id, row.id),
          isNull(grantSessions.endedAt),
        ),
      );
  return null;
}

async function stateOf(
  db: Db,
  ownerId: string,
  row: GrantSessionRow,
): Promise<SessionState> {
  if (row.roomRunId) {
    const [run] = await db
      .select({ endedAt: roomRuns.endedAt })
      .from(roomRuns)
      .where(
        and(eq(roomRuns.ownerId, ownerId), eq(roomRuns.runId, row.roomRunId)),
      );
    return {
      kind: "run",
      endedAt: row.endedAt,
      runEnded: !run || run.endedAt !== null,
    };
  }
  const [running] = await db
    .select({ id: roomRounds.id })
    .from(roomRounds)
    .innerJoin(conversations, eq(conversations.roomId, roomRounds.roomId))
    .where(
      and(
        eq(conversations.ownerId, ownerId),
        eq(conversations.id, row.conversationId),
        eq(roomRounds.ownerId, ownerId),
        eq(roomRounds.status, "running"),
      ),
    )
    .limit(1);
  return {
    kind: "own",
    endedAt: row.endedAt,
    lastActivityAt: row.lastActivityAt,
    roundRunning: !!running,
  };
}

/** The grant of one persona's tool in one session, or null. */
export async function getGrant(
  db: Db,
  ownerId: string,
  where: { sessionId: string; personaId: string; toolId: string },
): Promise<SessionGrantRow | null> {
  const [row] = await db
    .select()
    .from(sessionReadGrants)
    .where(
      and(
        eq(sessionReadGrants.ownerId, ownerId),
        eq(sessionReadGrants.sessionId, where.sessionId),
        eq(sessionReadGrants.personaId, where.personaId),
        eq(sessionReadGrants.toolId, where.toolId),
      ),
    );
  return row ?? null;
}

/** Every grant in a session, oldest first ("Allowed in this session", FR-015). */
export async function listGrantsForSession(
  db: Db,
  ownerId: string,
  sessionId: string,
): Promise<SessionGrantRow[]> {
  return db
    .select()
    .from(sessionReadGrants)
    .where(
      and(
        eq(sessionReadGrants.ownerId, ownerId),
        eq(sessionReadGrants.sessionId, sessionId),
      ),
    )
    .orderBy(asc(sessionReadGrants.createdAt), asc(sessionReadGrants.id));
}

/** Every string inside a stored value: a message part or an MCP result. */
function strings(value: unknown, out: string[] = []): string[] {
  const stack: unknown[] = [value];
  while (stack.length) {
    const v = stack.pop();
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) stack.push(...v);
    else if (v && typeof v === "object") stack.push(...Object.values(v));
  }
  return out;
}

/**
 * The text the copied-passage check compares against (research R6): from `from` on, every
 * reply in the conversation by a persona other than `excludePersonaId`, and every tool result.
 * The owner's messages are left out. Only text leaves here; it is never logged.
 */
export async function sessionText(
  db: Db,
  ownerId: string,
  input: { conversationId: string; from: Date; excludePersonaId: string },
): Promise<string[]> {
  const replies = await db
    .select({ parts: messages.parts })
    .from(messages)
    .where(
      and(
        eq(messages.ownerId, ownerId),
        eq(messages.conversationId, input.conversationId),
        eq(messages.role, "assistant"),
        gte(messages.createdAt, input.from),
        or(
          isNull(messages.authorPersonaId),
          ne(messages.authorPersonaId, input.excludePersonaId),
        ),
      ),
    );
  const results = await db
    .select({ result: toolCalls.result })
    .from(toolCalls)
    .where(
      and(
        eq(toolCalls.ownerId, ownerId),
        eq(toolCalls.conversationId, input.conversationId),
        sql`${toolCalls.result} is not null`,
        gte(
          sql`coalesce(${toolCalls.finishedAt}, ${toolCalls.startedAt}, ${toolCalls.decidedAt})`,
          input.from,
        ),
      ),
    );
  const out: string[] = [];
  for (const r of replies)
    for (const p of r.parts as { type?: string; text?: unknown }[])
      if (p?.type === "text" && typeof p.text === "string") out.push(p.text);
  for (const r of results) strings(r.result, out);
  return out;
}
