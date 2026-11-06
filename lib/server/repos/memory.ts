import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Db } from "../db/client";
import { memoryItems, messages } from "../db/schema";
import {
  transition,
  type MemoryAction,
  type MemoryStatus,
  type Transition,
} from "@/lib/memory-states";

/**
 * Owner-scoped private memory (T091; FR-026–FR-028, SC-005, SC-012).
 *
 * Every query filters on owner, and every read for a persona also on persona and
 * `scope = 'private'`, so no persona sees another's memory. A change is one
 * conditional UPDATE on the status it was checked against, so two concurrent
 * decisions can't both win.
 */
export type MemoryRow = typeof memoryItems.$inferSelect;

export async function insertProposal(
  db: Db,
  ownerId: string,
  input: { personaId: string; text: string; originMessageId: string | null },
): Promise<MemoryRow> {
  const [row] = await db
    .insert(memoryItems)
    .values({
      id: randomUUID(),
      ownerId,
      personaId: input.personaId,
      scope: "private",
      proposedText: input.text,
      originMessageId: input.originMessageId,
      status: "proposed",
    })
    .returning();
  return row;
}

/** Every memory row of a persona (any status), oldest first. */
export async function listMemoryRows(
  db: Db,
  ownerId: string,
  personaId: string,
): Promise<MemoryRow[]> {
  return db
    .select()
    .from(memoryItems)
    .where(
      and(
        eq(memoryItems.ownerId, ownerId),
        eq(memoryItems.personaId, personaId),
        eq(memoryItems.scope, "private"),
      ),
    )
    .orderBy(asc(memoryItems.createdAt), asc(memoryItems.id));
}

/** Pending and accepted memories with the text of the message each came from. */
export async function listMemoryWithOrigin(
  db: Db,
  ownerId: string,
  personaId: string,
) {
  return db
    .select({
      memory: memoryItems,
      originText: messages.parts,
      originConversationId: messages.conversationId,
    })
    .from(memoryItems)
    .leftJoin(
      messages,
      and(
        eq(messages.id, memoryItems.originMessageId),
        eq(messages.ownerId, ownerId),
      ),
    )
    .where(
      and(
        eq(memoryItems.ownerId, ownerId),
        eq(memoryItems.personaId, personaId),
        eq(memoryItems.scope, "private"),
        inArray(memoryItems.status, ["proposed", "accepted"]),
      ),
    )
    .orderBy(asc(memoryItems.createdAt), asc(memoryItems.id));
}

/** The only memory text that reaches the model: accepted, private, this persona (FR-009). */
export async function acceptedMemoryTexts(
  db: Db,
  ownerId: string,
  personaId: string,
): Promise<string[]> {
  const rows = await db
    .select({ text: memoryItems.text })
    .from(memoryItems)
    .where(
      and(
        eq(memoryItems.ownerId, ownerId),
        eq(memoryItems.personaId, personaId),
        eq(memoryItems.scope, "private"),
        eq(memoryItems.status, "accepted"),
      ),
    )
    .orderBy(asc(memoryItems.createdAt), asc(memoryItems.id));
  return rows.flatMap((r) => (r.text ? [r.text] : []));
}

export async function getMemory(db: Db, ownerId: string, id: string) {
  const [row] = await db
    .select()
    .from(memoryItems)
    .where(and(eq(memoryItems.ownerId, ownerId), eq(memoryItems.id, id)));
  return row ?? null;
}

/** Current status per id, for refreshing proposal cards in a reopened conversation. */
export async function memoryStatuses(
  db: Db,
  ownerId: string,
  ids: string[],
): Promise<Map<string, MemoryStatus>> {
  if (!ids.length) return new Map();
  const rows = await db
    .select({ id: memoryItems.id, status: memoryItems.status })
    .from(memoryItems)
    .where(and(eq(memoryItems.ownerId, ownerId), inArray(memoryItems.id, ids)));
  return new Map(rows.map((r) => [r.id, r.status]));
}

/**
 * Applies one action to one memory. Returns the updated row, `not_found` for an
 * unknown id or another owner's, or the refusal from the state machine. A concurrent
 * change between the check and the update also comes back as `conflict`.
 */
export async function applyMemoryAction(
  db: Db,
  ownerId: string,
  memoryId: string,
  action: MemoryAction,
): Promise<
  | { ok: true; row: MemoryRow }
  | { ok: false; code: "not_found" }
  | Extract<Transition, { ok: false }>
> {
  const current = await getMemory(db, ownerId, memoryId);
  if (!current) return { ok: false, code: "not_found" };
  const next = transition(current.status, action, current.proposedText);
  if (!next.ok) return next;
  const now = new Date();
  const [row] = await db
    .update(memoryItems)
    .set({
      status: next.status,
      updatedAt: now,
      ...(next.text !== undefined ? { text: next.text } : {}),
      ...(action.type === "accept" || action.type === "reject"
        ? { decidedAt: now }
        : {}),
    })
    .where(
      and(
        eq(memoryItems.ownerId, ownerId),
        eq(memoryItems.id, memoryId),
        eq(memoryItems.status, current.status),
      ),
    )
    .returning();
  return row
    ? { ok: true, row }
    : {
        ok: false,
        code: "conflict",
        message: "This memory was already decided.",
      };
}
