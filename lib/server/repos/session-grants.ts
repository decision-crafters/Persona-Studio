import "server-only";
import { randomUUID } from "node:crypto";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { READ_COMMITTED } from "../account/isolation";
import type { Db } from "../db/client";
import {
  conversations,
  grantSessions,
  messages,
  personas,
  roomRounds,
  roomRuns,
  runs,
  sessionReadGrants,
  toolCalls,
  tools,
  toolSources,
} from "../db/schema";
import { copiesPassage, passageSet } from "../grants/passage";
import {
  grantOffer,
  passageWindowStart,
  sessionOpen,
  type GrantRow,
  type SessionState,
} from "../grants/rules";
import {
  argumentsWithinLimit,
  GRANT_IDLE_MS,
  type PolicyTool,
} from "../mcp/policy";
import { hashArgs, toolCallRowId } from "./tool-calls";

/**
 * 027: owner-scoped reads and writes for session read grants (data-model.md; contract
 * "Granting" and "Reservation"). Every write is reached only behind
 * `SESSION_READ_GRANT_REVIEWED`, so with the gate off nothing here touches the 0028 tables.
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

/** 027 FR-015: one open session and its grants, as "Allowed in this session" shows them. */
export type SessionGrantsView = {
  id: string;
  kind: "own" | "run";
  /** When it ends if nothing happens; null while a round runs, or for a run's session. */
  endsAt: string | null;
  grants: {
    id: string;
    personaName: string;
    toolName: string;
    serverName: string;
    callsUsed: number;
    allowance: number;
    stopped: boolean;
  }[];
};

/**
 * 027 T039 (FR-015): the conversation's open sessions (its own and a run's) with their
 * grants, oldest first. A session the rules find closed is recorded as ended, not shown.
 */
export async function sessionGrantsView(
  db: Db,
  ownerId: string,
  conversationId: string,
  now: Date = new Date(),
): Promise<SessionGrantsView[]> {
  const runRows = await db
    .select({ roomRunId: grantSessions.roomRunId })
    .from(grantSessions)
    .where(
      and(
        eq(grantSessions.ownerId, ownerId),
        eq(grantSessions.conversationId, conversationId),
        isNotNull(grantSessions.roomRunId),
        isNull(grantSessions.endedAt),
      ),
    );
  const open = [
    await currentSession(db, ownerId, { conversationId, roomRunId: null }, now),
    ...(await Promise.all(
      runRows.map((r) =>
        currentSession(
          db,
          ownerId,
          { conversationId, roomRunId: r.roomRunId },
          now,
        ),
      ),
    )),
  ].filter((x): x is GrantSessionRow => !!x);
  const out: SessionGrantsView[] = [];
  for (const session of open) {
    const state = await stateOf(db, ownerId, session);
    const grants = await db
      .select({
        id: sessionReadGrants.id,
        personaName: personas.name,
        toolName: tools.name,
        serverName: toolSources.name,
        callsUsed: sessionReadGrants.callsUsed,
        allowance: sessionReadGrants.allowance,
        stoppedAt: sessionReadGrants.stoppedAt,
      })
      .from(sessionReadGrants)
      .innerJoin(personas, eq(personas.id, sessionReadGrants.personaId))
      .innerJoin(tools, eq(tools.id, sessionReadGrants.toolId))
      .innerJoin(toolSources, eq(toolSources.id, tools.toolSourceId))
      .where(
        and(
          eq(sessionReadGrants.ownerId, ownerId),
          eq(sessionReadGrants.sessionId, session.id),
        ),
      )
      .orderBy(asc(sessionReadGrants.createdAt), asc(sessionReadGrants.id));
    out.push({
      id: session.id,
      kind: session.roomRunId ? "run" : "own",
      endsAt:
        state.kind === "own" && !state.roundRunning
          ? new Date(
              session.lastActivityAt.getTime() + GRANT_IDLE_MS,
            ).toISOString()
          : null,
      grants: grants.map(({ stoppedAt, ...g }) => ({
        ...g,
        stopped: stoppedAt !== null,
      })),
    });
  }
  return out;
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

/** A tool as it is now, with its server's address, for the checks at every grant and call. */
export type ToolNow = PolicyTool & {
  toolId: string;
  personaId: string;
  fingerprint: string | null;
  serverUrl: string;
};

async function toolNow(
  db: Db,
  ownerId: string,
  toolId: string,
): Promise<ToolNow | null> {
  const [row] = await db
    .select({ tool: tools, source: toolSources })
    .from(tools)
    .innerJoin(toolSources, eq(toolSources.id, tools.toolSourceId))
    .where(
      and(
        eq(tools.ownerId, ownerId),
        eq(tools.id, toolId),
        eq(toolSources.ownerId, ownerId),
      ),
    );
  if (!row) return null;
  return {
    toolId: row.tool.id,
    personaId: row.source.personaId,
    kind: row.tool.kind,
    permission: row.tool.permission,
    drifted: row.tool.drifted,
    sourceEnabled: row.source.enabled,
    fingerprint: row.tool.fingerprint,
    serverUrl: row.source.url,
  };
}

const asGrantRow = (g: SessionGrantRow): GrantRow => ({
  grantsMade: g.grantsMade,
  allowance: g.allowance,
  callsUsed: g.callsUsed,
  fingerprint: g.fingerprint,
  serverUrl: g.serverUrl,
  stopped: g.stoppedAt !== null,
});

/**
 * 027 T026: a room's round started or ended. Bumps the activity of the conversation's own
 * session, if one is open (a session past its idle time is ended, never revived).
 */
export async function touchOwnSession(
  db: Db,
  ownerId: string,
  conversationId: string,
  now: Date = new Date(),
): Promise<void> {
  const open = await currentSession(
    db,
    ownerId,
    { conversationId, roomRunId: null },
    now,
  );
  if (!open) return;
  await db
    .update(grantSessions)
    .set({ lastActivityAt: now })
    .where(
      and(
        eq(grantSessions.ownerId, ownerId),
        eq(grantSessions.id, open.id),
        isNull(grantSessions.endedAt),
      ),
    );
}

/**
 * 027 data-model.md "Passage window": where a session's text starts, for a session not yet
 * started. A run's start for a run's session; for an own session, the previous own session's
 * last activity, or the conversation's start. Over-covers rather than under-covers.
 */
async function windowStartFor(
  db: Db,
  ownerId: string,
  scope: { conversationId: string; roomRunId: string | null },
  now: Date,
): Promise<Date> {
  if (scope.roomRunId) {
    const [run] = await db
      .select({ startedAt: runs.startedAt, createdAt: runs.createdAt })
      .from(runs)
      .where(and(eq(runs.ownerId, ownerId), eq(runs.id, scope.roomRunId)));
    return passageWindowStart({
      run: { startedAt: run?.startedAt ?? run?.createdAt ?? now },
      previousOwnSession: null,
      conversationStartedAt: now,
    });
  }
  const [previous] = await db
    .select({ lastActivityAt: grantSessions.lastActivityAt })
    .from(grantSessions)
    .where(
      and(
        eq(grantSessions.ownerId, ownerId),
        eq(grantSessions.conversationId, scope.conversationId),
        isNull(grantSessions.roomRunId),
        sql`${grantSessions.endedAt} is not null`,
      ),
    )
    .orderBy(desc(grantSessions.lastActivityAt))
    .limit(1);
  const [conversation] = await db
    .select({ createdAt: conversations.createdAt })
    .from(conversations)
    .where(
      and(
        eq(conversations.ownerId, ownerId),
        eq(conversations.id, scope.conversationId),
      ),
    );
  return passageWindowStart({
    run: null,
    previousOwnSession: previous ?? null,
    conversationStartedAt: conversation?.createdAt ?? now,
  });
}

/**
 * 027 T034 (FR-011, research R6): whether `args` repeat 8 consecutive words from the session's
 * text: other members' replies and every tool result since `from`. The owner's words, and the
 * persona's own replies, don't count.
 */
async function copiesSessionPassage(
  db: Db,
  ownerId: string,
  input: {
    conversationId: string;
    personaId: string;
    from: Date;
    args: unknown;
  },
): Promise<boolean> {
  const texts = await sessionText(db, ownerId, {
    conversationId: input.conversationId,
    from: input.from,
    excludePersonaId: input.personaId,
  });
  return copiesPassage(input.args, passageSet(texts));
}

/** Where a grant lives: a chat's or a room's own session, or a room run's (PR2b). */
export type GrantScope = { conversationId: string; roomRunId: string | null };

/**
 * The open session for `scope`, or a new one started now. A run has one session only
 * (owner, 2026-12-06): once its session has ended, none is started again for that run.
 */
/**
 * Whether a run could start its one session: the run hasn't ended and has never had one (the
 * database refuses a second). With `lock`, the run's row is locked, the one `endRoomRun` ends.
 */
async function runCanStartSession(
  db: Db,
  ownerId: string,
  roomRunId: string,
  lock: boolean,
): Promise<boolean> {
  const q = db
    .select({ endedAt: roomRuns.endedAt })
    .from(roomRuns)
    .where(and(eq(roomRuns.ownerId, ownerId), eq(roomRuns.runId, roomRunId)));
  const [run] = lock ? await q.for("update") : await q;
  if (!run || run.endedAt) return false;
  const [any] = await db
    .select({ id: grantSessions.id })
    .from(grantSessions)
    .where(
      and(
        eq(grantSessions.ownerId, ownerId),
        eq(grantSessions.roomRunId, roomRunId),
      ),
    );
  return !any;
}

async function openOrStartSession(
  db: Db,
  ownerId: string,
  scope: GrantScope,
  now: Date,
): Promise<GrantSessionRow | null> {
  if (scope.roomRunId) {
    // Lock the run's row first: no session starts for an ended run.
    const [run] = await db
      .select({ endedAt: roomRuns.endedAt })
      .from(roomRuns)
      .where(
        and(eq(roomRuns.ownerId, ownerId), eq(roomRuns.runId, scope.roomRunId)),
      )
      .for("update");
    if (!run || run.endedAt) return null;
  }
  const open = await currentSession(db, ownerId, scope, now);
  if (open) return open;
  if (
    scope.roomRunId &&
    !(await runCanStartSession(db, ownerId, scope.roomRunId, false))
  )
    return null;
  const [row] = await db
    .insert(grantSessions)
    .values({
      id: randomUUID(),
      ownerId,
      conversationId: scope.conversationId,
      roomRunId: scope.roomRunId,
      startedAt: await windowStartFor(db, ownerId, scope, now),
      lastActivityAt: now,
    })
    .onConflictDoNothing()
    .returning();
  // Another request started it first: use theirs.
  return row ?? (await currentSession(db, ownerId, scope, now));
}

/**
 * 027 T017 (contract "Granting"): makes or raises the grant the owner chose on a card, in the
 * caller's transaction, after the card was decided as approved. Re-checks everything: the
 * gate, the tool as it is now (an exposed read tool set to "Needs approval", unchanged), that
 * the card wasn't an early one (arguments over the limit), and the session. Then, under the
 * grant row's lock, the first grant (25), an escalation, or a re-grant after a change, as
 * `grantOffer` says; the card's own call counts. Returns false, changing nothing, when any
 * check fails: the card stays a plain approval.
 */
export async function grantOnDecision(
  db: Db,
  ownerId: string,
  input: GrantScope & {
    reviewed: boolean;
    personaId: string;
    toolId: string;
    /** The decided card's `tool_calls` row. */
    callRowId: string;
    args: unknown;
    /**
     * The calls the stored card offered (its descriptor's `grantOffer.allowance`), or null.
     * A grant is made only for that figure: if the session or grant changed since the card
     * was shown, the card stays a plain approval (CodeRabbit, #138).
     */
    offered: number | null;
    now?: Date;
  },
): Promise<boolean> {
  if (!input.reviewed || input.offered === null) return false;
  const now = input.now ?? new Date();
  const tool = await toolNow(db, ownerId, input.toolId);
  if (!tool || tool.personaId !== input.personaId) return false;
  if (!argumentsWithinLimit(input.args)) return false;
  // An early card (a copied passage) can't make or raise a grant, or start a session.
  const open = await currentSession(db, ownerId, input, now);
  if (
    await copiesSessionPassage(db, ownerId, {
      conversationId: input.conversationId,
      personaId: input.personaId,
      from: open?.startedAt ?? (await windowStartFor(db, ownerId, input, now)),
      args: input.args,
    })
  )
    return false;
  const session = await openOrStartSession(db, ownerId, input, now);
  if (!session) return false;
  if (!(await lockOpenSession(db, ownerId, session.id))) return false;
  const [locked] = await db
    .select()
    .from(sessionReadGrants)
    .where(
      and(
        eq(sessionReadGrants.ownerId, ownerId),
        eq(sessionReadGrants.sessionId, session.id),
        eq(sessionReadGrants.personaId, input.personaId),
        eq(sessionReadGrants.toolId, input.toolId),
      ),
    )
    .for("update");
  const offer = grantOffer({
    reviewed: true,
    tool,
    current: { fingerprint: tool.fingerprint, serverUrl: tool.serverUrl },
    grant: locked ? asGrantRow(locked) : null,
    early: false,
  });
  if (!offer || !tool.fingerprint || offer.allowance !== input.offered)
    return false;
  let grantId: string;
  if (!locked) {
    grantId = randomUUID();
    const [made] = await db
      .insert(sessionReadGrants)
      .values({
        id: grantId,
        ownerId,
        sessionId: session.id,
        personaId: input.personaId,
        toolId: input.toolId,
        fingerprint: tool.fingerprint,
        serverUrl: tool.serverUrl,
        grantsMade: 1,
        allowance: offer.allowance,
        callsUsed: 1,
      })
      .onConflictDoNothing()
      .returning({ id: sessionReadGrants.id });
    // Another decision made it between our read and insert: leave this card plain.
    if (!made) return false;
  } else {
    grantId = locked.id;
    const escalate = offer.kind === "escalate";
    await db
      .update(sessionReadGrants)
      .set({
        grantsMade: escalate ? locked.grantsMade + 1 : locked.grantsMade,
        allowance: escalate
          ? locked.allowance + offer.allowance
          : locked.allowance,
        callsUsed: locked.callsUsed + 1,
        fingerprint: tool.fingerprint,
        serverUrl: tool.serverUrl,
        updatedAt: now,
      })
      .where(
        and(
          eq(sessionReadGrants.ownerId, ownerId),
          eq(sessionReadGrants.id, locked.id),
        ),
      );
  }
  await db
    .update(toolCalls)
    .set({ sessionGrantId: grantId })
    .where(
      and(eq(toolCalls.ownerId, ownerId), eq(toolCalls.id, input.callRowId)),
    );
  await db
    .update(grantSessions)
    .set({ lastActivityAt: now })
    .where(
      and(eq(grantSessions.ownerId, ownerId), eq(grantSessions.id, session.id)),
    );
  return true;
}

/**
 * Locks an open session's row, or returns false if it has ended. Taken before any grant's
 * lock, in the reservation and at the decision, so the order is always session then grant.
 */
async function lockOpenSession(
  db: Db,
  ownerId: string,
  sessionId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: grantSessions.id })
    .from(grantSessions)
    .where(
      and(
        eq(grantSessions.ownerId, ownerId),
        eq(grantSessions.id, sessionId),
        isNull(grantSessions.endedAt),
      ),
    )
    .for("update");
  return !!row;
}

/**
 * 027 T038 (FR-016; research R9): Stop allowing. Stops one grant; the next call under it gets
 * a card, including in a running turn (the reservation reads it under the grant's lock).
 * Nothing restarts it: a new grant in this session is refused while it's stopped.
 */
export async function stopGrant(
  db: Db,
  ownerId: string,
  input: { grantId: string; reason?: "owner" | "left"; now?: Date },
): Promise<boolean> {
  const now = input.now ?? new Date();
  const rows = await db
    .update(sessionReadGrants)
    .set({
      stoppedAt: now,
      stopReason: input.reason ?? "owner",
      updatedAt: now,
    })
    .where(
      and(
        eq(sessionReadGrants.ownerId, ownerId),
        eq(sessionReadGrants.id, input.grantId),
        isNull(sessionReadGrants.stoppedAt),
      ),
    )
    .returning({ id: sessionReadGrants.id });
  return rows.length > 0;
}

/**
 * 027 T038 (FR-016; contract "Actions"): End session. Ends every open session of the
 * conversation: its own and, during a room run, the run's. The next call gets a card; the
 * run's session doesn't come back (one session per run).
 */
export async function endOpenSessions(
  db: Db,
  ownerId: string,
  input: { conversationId: string; now?: Date },
): Promise<number> {
  const now = input.now ?? new Date();
  const rows = await db
    .update(grantSessions)
    .set({ endedAt: now, endReason: "owner" })
    .where(
      and(
        eq(grantSessions.ownerId, ownerId),
        eq(grantSessions.conversationId, input.conversationId),
        isNull(grantSessions.endedAt),
      ),
    )
    .returning({ id: grantSessions.id });
  return rows.length;
}

/**
 * 027 T038 (FR-017): personas who left a room. Stops their grants in every open session of
 * the room's conversation, with `stop_reason = 'left'`; rejoining doesn't bring them back.
 */
export async function stopLeftMembers(
  db: Db,
  ownerId: string,
  input: { conversationId: string; personaIds: string[]; now?: Date },
): Promise<number> {
  if (!input.personaIds.length) return 0;
  const now = input.now ?? new Date();
  const open = db
    .select({ id: grantSessions.id })
    .from(grantSessions)
    .where(
      and(
        eq(grantSessions.ownerId, ownerId),
        eq(grantSessions.conversationId, input.conversationId),
        isNull(grantSessions.endedAt),
      ),
    );
  const rows = await db
    .update(sessionReadGrants)
    .set({ stoppedAt: now, stopReason: "left", updatedAt: now })
    .where(
      and(
        eq(sessionReadGrants.ownerId, ownerId),
        inArray(sessionReadGrants.personaId, input.personaIds),
        inArray(sessionReadGrants.sessionId, open),
        isNull(sessionReadGrants.stoppedAt),
      ),
    )
    .returning({ id: sessionReadGrants.id });
  return rows.length;
}

/** Why a granted call was or wasn't reserved (contract "Reservation"). */
export type ReserveResult =
  | "reserved"
  | "replayed"
  | "no_grant"
  | "stopped"
  | "session_closed"
  | "tool_changed"
  | "allowance_used"
  | "copied_passage";

/**
 * 027 T019 (FR-013; contract "Reservation"): reserves one call under the persona's grant
 * for this tool in the open session, in one READ COMMITTED transaction holding the grant
 * row's lock: not stopped, the tool unchanged and still eligible, calls left. Inserts the
 * call's row as `approved` with `decided_by = 'session'` before anything is sent, counts it
 * and bumps the session's activity. The same call id with the same arguments under the same
 * grant is `replayed` and counts once; `execute` then answers it from its row or claims it,
 * so it is sent at most once.
 */
export async function reserveGrantedCall(
  db: Db,
  ownerId: string,
  input: GrantScope & {
    messageId: string;
    personaId: string;
    toolId: string;
    /**
     * The address the turn's MCP client opened on. The call goes out over that client, so the
     * grant holds only while it, the grant's and the tool's current address all agree (#141:
     * an address changed mid-turn, then a grant recorded on the new one).
     */
    clientUrl: string;
    toolCallId: string;
    args: Record<string, unknown>;
    /** In a room, the round the call was made in (022's caps count only its own rows). */
    roomRoundId?: string | null;
    now?: Date;
  },
): Promise<ReserveResult> {
  const now = input.now ?? new Date();
  const id = toolCallRowId(input.conversationId, input.toolCallId);
  const argsHash = hashArgs(input.args);
  return db.transaction(async (t) => {
    const tx = t as unknown as Db;
    const session = await currentSession(tx, ownerId, input, now);
    if (!session) return "no_grant";
    // The session's lock first, then the grant's: End session waits for this reservation, or
    // this one sees the session ended (FR-016).
    if (!(await lockOpenSession(tx, ownerId, session.id)))
      return "session_closed";
    const [grant] = await tx
      .select()
      .from(sessionReadGrants)
      .where(
        and(
          eq(sessionReadGrants.ownerId, ownerId),
          eq(sessionReadGrants.sessionId, session.id),
          eq(sessionReadGrants.personaId, input.personaId),
          eq(sessionReadGrants.toolId, input.toolId),
        ),
      )
      .for("update");
    if (!grant) return "no_grant";
    if (grant.stoppedAt) return "stopped";
    const tool = await toolNow(tx, ownerId, input.toolId);
    if (
      !tool ||
      tool.personaId !== input.personaId ||
      tool.kind !== "read" ||
      tool.permission !== "approval" ||
      !tool.sourceEnabled ||
      tool.drifted ||
      !tool.fingerprint ||
      tool.fingerprint !== grant.fingerprint ||
      tool.serverUrl !== grant.serverUrl ||
      tool.serverUrl !== input.clientUrl
    )
      return "tool_changed";

    const [existing] = await tx
      .select({
        decidedBy: toolCalls.decidedBy,
        sessionGrantId: toolCalls.sessionGrantId,
        argsHash: toolCalls.argsHash,
      })
      .from(toolCalls)
      .where(and(eq(toolCalls.ownerId, ownerId), eq(toolCalls.id, id)));
    if (existing)
      return existing.decidedBy === "session" &&
        existing.sessionGrantId === grant.id &&
        existing.argsHash === argsHash
        ? "replayed"
        : "no_grant";
    // The copied-passage check comes first: "whatever is left of the allowance" (FR-011).
    if (
      await copiesSessionPassage(tx, ownerId, {
        conversationId: input.conversationId,
        personaId: input.personaId,
        from: session.startedAt,
        args: input.args,
      })
    )
      return "copied_passage";
    if (grant.callsUsed >= grant.allowance) return "allowance_used";

    const [row] = await tx
      .insert(toolCalls)
      .values({
        id,
        ownerId,
        conversationId: input.conversationId,
        messageId: input.messageId,
        personaId: input.personaId,
        toolId: input.toolId,
        args: input.args,
        argsHash,
        status: "approved",
        decidedBy: "session",
        sessionGrantId: grant.id,
        roomRoundId: input.roomRoundId ?? null,
        decidedAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: toolCalls.id });
    if (!row) return "no_grant";
    await tx
      .update(sessionReadGrants)
      .set({ callsUsed: grant.callsUsed + 1, updatedAt: now })
      .where(
        and(
          eq(sessionReadGrants.ownerId, ownerId),
          eq(sessionReadGrants.id, grant.id),
        ),
      );
    await tx
      .update(grantSessions)
      .set({ lastActivityAt: now })
      .where(
        and(
          eq(grantSessions.ownerId, ownerId),
          eq(grantSessions.id, session.id),
        ),
      );
    return "reserved";
  }, READ_COMMITTED);
}

/**
 * 027 T012b (research R7): what a read tool's card offers, for its descriptor. Display only:
 * `grantOnDecision` re-checks everything. `early` is set when the call came back with a card
 * although its tool has a grant (or would get one): arguments over the limit, or the
 * allowance used with no step left.
 */
export async function cardGrantOffer(
  db: Db,
  ownerId: string,
  input: GrantScope & {
    reviewed: boolean;
    personaId: string;
    toolId: string;
    args: unknown;
    now?: Date;
  },
): Promise<{
  grantOffer: { allowance: number } | null;
  earlyReason?: "too_long" | "copied_passage" | "allowance_used";
}> {
  if (!input.reviewed) return { grantOffer: null };
  const tool = await toolNow(db, ownerId, input.toolId);
  if (!tool || tool.personaId !== input.personaId) return { grantOffer: null };
  const current = { fingerprint: tool.fingerprint, serverUrl: tool.serverUrl };
  if (!argumentsWithinLimit(input.args)) {
    const eligible = grantOffer({
      reviewed: true,
      tool,
      current,
      grant: null,
      early: false,
    });
    return eligible
      ? { grantOffer: null, earlyReason: "too_long" }
      : { grantOffer: null };
  }
  const now = input.now ?? new Date();
  const session = await currentSession(db, ownerId, input, now);
  // A run has one session: once it has ended (End session, or the run ended), the run's later
  // cards offer nothing, as the decision would refuse it (owner, #137 and #138 reviews).
  if (
    !session &&
    input.roomRunId &&
    !(await runCanStartSession(db, ownerId, input.roomRunId, false))
  )
    return { grantOffer: null };
  const copied = await copiesSessionPassage(db, ownerId, {
    conversationId: input.conversationId,
    personaId: input.personaId,
    from: session?.startedAt ?? (await windowStartFor(db, ownerId, input, now)),
    args: input.args,
  });
  if (copied) {
    const eligible = grantOffer({
      reviewed: true,
      tool,
      current,
      grant: null,
      early: false,
    });
    return eligible
      ? { grantOffer: null, earlyReason: "copied_passage" }
      : { grantOffer: null };
  }
  const grant = session
    ? await getGrant(db, ownerId, {
        sessionId: session.id,
        personaId: input.personaId,
        toolId: input.toolId,
      })
    : null;
  const offer = grantOffer({
    reviewed: true,
    tool,
    current,
    grant: grant ? asGrantRow(grant) : null,
    early: false,
  });
  if (offer) return { grantOffer: { allowance: offer.allowance } };
  if (grant && !grant.stoppedAt && grant.callsUsed >= grant.allowance)
    return { grantOffer: null, earlyReason: "allowance_used" };
  return { grantOffer: null };
}
