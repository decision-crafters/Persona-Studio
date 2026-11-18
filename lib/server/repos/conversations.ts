import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { Db } from "../db/client";
import {
  conversations,
  messages,
  type MessageMetadataJson,
} from "../db/schema";

/** Owner-scoped conversations and messages (T056). */
export type ConversationRow = typeof conversations.$inferSelect;
export type MessageRow = typeof messages.$inferSelect;

export async function createConversation(
  db: Db,
  ownerId: string,
  personaId: string,
) {
  const [row] = await db
    .insert(conversations)
    .values({ id: randomUUID(), ownerId, personaId, kind: "direct" })
    .returning();
  return row;
}

export async function getConversation(db: Db, ownerId: string, id: string) {
  const [row] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.ownerId, ownerId), eq(conversations.id, id)));
  return row ?? null;
}

export async function listConversations(db: Db, ownerId: string) {
  return db
    .select()
    .from(conversations)
    .where(
      and(eq(conversations.ownerId, ownerId), eq(conversations.kind, "direct")),
    )
    .orderBy(desc(conversations.lastMessageAt));
}

export async function renameConversation(
  db: Db,
  ownerId: string,
  id: string,
  title: string,
) {
  // Direct conversations only: a room's conversation belongs to its room (002).
  const [row] = await db
    .update(conversations)
    .set({ title })
    .where(
      and(
        eq(conversations.ownerId, ownerId),
        eq(conversations.id, id),
        eq(conversations.kind, "direct"),
      ),
    )
    .returning();
  return row ?? null;
}

export async function deleteConversation(db: Db, ownerId: string, id: string) {
  // Direct conversations only: deleting a room's conversation would orphan the room;
  // it goes when its room is deleted (002).
  const rows = await db
    .delete(conversations)
    .where(
      and(
        eq(conversations.ownerId, ownerId),
        eq(conversations.id, id),
        eq(conversations.kind, "direct"),
      ),
    )
    .returning({ id: conversations.id });
  return rows.length > 0;
}

export async function listMessages(
  db: Db,
  ownerId: string,
  conversationId: string,
) {
  return db
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.ownerId, ownerId),
        eq(messages.conversationId, conversationId),
      ),
    )
    .orderBy(asc(messages.createdAt), asc(messages.id));
}

/** Insert or replace one message (the server is the source of truth for history). */
export async function upsertMessage(
  db: Db,
  ownerId: string,
  conversationId: string,
  m: {
    id: string;
    role: "user" | "assistant" | "system";
    parts: unknown[];
    metadata?: MessageMetadataJson | null;
    authorPersonaId?: string | null;
    createdAt?: Date;
  },
) {
  await db
    .insert(messages)
    .values({
      id: m.id,
      ownerId,
      conversationId,
      role: m.role,
      parts: m.parts,
      metadata: m.metadata ?? null,
      authorPersonaId: m.authorPersonaId ?? null,
      createdAt: m.createdAt ?? new Date(),
    })
    .onConflictDoUpdate({
      target: messages.id,
      set: { parts: m.parts, metadata: m.metadata ?? null },
      setWhere: and(
        eq(messages.ownerId, ownerId),
        eq(messages.conversationId, conversationId),
      ),
    });
  await db
    .update(conversations)
    .set({ lastMessageAt: new Date() })
    .where(
      and(
        eq(conversations.ownerId, ownerId),
        eq(conversations.id, conversationId),
      ),
    );
}

/** Titles a new conversation from its first user message. */
export async function titleFromFirstMessage(
  db: Db,
  ownerId: string,
  id: string,
  text: string,
) {
  const title =
    text.replace(/\s+/g, " ").trim().slice(0, 80) || "New conversation";
  await db
    .update(conversations)
    .set({ title })
    .where(
      and(
        eq(conversations.ownerId, ownerId),
        eq(conversations.id, id),
        eq(conversations.title, sql`'New conversation'`),
      ),
    );
}
