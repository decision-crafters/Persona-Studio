import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/server/db/client";
import { citations, user } from "@/lib/server/db/schema";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import { createPersona } from "@/lib/server/repos/personas";
import { insertSource } from "@/lib/server/repos/knowledge";
import { ingestSource } from "@/lib/server/ingestion/ingest";
import {
  createConversation,
  listMessages,
} from "@/lib/server/repos/conversations";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { createMockChatModel } from "@/lib/server/ai/mock-model";

/** Inserts a synthetic user row and returns its id. */
export async function seedUser(name = "Test Owner"): Promise<string> {
  const db = await getDb();
  const id = randomUUID();
  await db.insert(user).values({ id, name, email: `${id}@example.test` });
  return id;
}

export function chatRequest(body: unknown, signal?: AbortSignal) {
  return new Request("http://test/api/chat", {
    method: "POST",
    body: JSON.stringify(body),
    signal,
  });
}

/**
 * A persona with `lighthouse.txt` ingested (version 1) and one conversation holding
 * a cited answer to "When was the lamp relit?". Uses an in-memory blob store.
 */
export async function seedCitedConversation() {
  process.env.EMBEDDING_MODEL = "none";
  const blob = memoryBlobStore();
  setBlobStoreForTests(blob);
  const db = await getDb();
  const ownerId = await seedUser();
  const persona = await createPersona(db, ownerId, { name: "Keeper" });
  const blobPath = `knowledge/${ownerId}/${persona.id}/${randomUUID()}-lighthouse.txt`;
  await blob.put(
    blobPath,
    await readFile("tests/fixtures/lighthouse.txt"),
    "text/plain",
  );
  const source = await insertSource(db, ownerId, {
    personaId: persona.id,
    kind: "text",
    title: "Lighthouse log",
    blobPath,
  });
  await ingestSource(db, {
    v: 1,
    ownerId,
    personaId: persona.id,
    sourceId: source.id,
    sourceVersion: 1,
    reason: "upload",
  });
  const conversation = await createConversation(db, ownerId, persona.id);
  const res = await handleChat(
    chatRequest({
      conversationId: conversation.id,
      personaId: persona.id,
      message: {
        id: `u-${randomUUID()}`,
        role: "user",
        parts: [{ type: "text", text: "When was the lamp relit?" }],
      },
    }),
    { db, ownerId, model: createMockChatModel(), embed: async () => null },
  );
  await res.text();
  const [, answer] = await listMessages(db, ownerId, conversation.id);
  const [citation] = await db
    .select()
    .from(citations)
    .where(eq(citations.messageId, answer.id));
  return {
    db,
    blob,
    ownerId,
    personaId: persona.id,
    sourceId: source.id,
    conversationId: conversation.id,
    citation,
  };
}

/**
 * 010 T002: follows the fake authorization server's `/authorize` the way a browser
 * would (one redirect, not followed further) and returns the callback query.
 */
export async function completeConsent(authorizationUrl: string | URL) {
  const res = await fetch(authorizationUrl, { redirect: "manual" });
  const location = res.headers.get("location");
  if (res.status !== 302 || !location)
    throw new Error(`Consent did not redirect (HTTP ${res.status})`);
  const back = new URL(location);
  return {
    url: back,
    code: back.searchParams.get("code"),
    state: back.searchParams.get("state"),
    iss: back.searchParams.get("iss"),
    error: back.searchParams.get("error"),
  };
}

/**
 * 001 R5: ingests a text document for a persona (in-memory blob store) and returns the
 * source id. For isolation tests that need several personas with their own knowledge.
 */
export async function ingestText(
  db: Awaited<ReturnType<typeof getDb>>,
  ownerId: string,
  personaId: string,
  title: string,
  text: string,
) {
  process.env.EMBEDDING_MODEL = "none";
  const blob = memoryBlobStore();
  setBlobStoreForTests(blob);
  const blobPath = `knowledge/${ownerId}/${personaId}/${randomUUID()}-${title}.txt`;
  await blob.put(blobPath, new TextEncoder().encode(text), "text/plain");
  const source = await insertSource(db, ownerId, {
    personaId,
    kind: "text",
    title,
    blobPath,
  });
  await ingestSource(db, {
    v: 1,
    ownerId,
    personaId,
    sourceId: source.id,
    sourceVersion: 1,
    reason: "upload",
  });
  return source.id;
}
