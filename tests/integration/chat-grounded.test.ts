import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/server/db/client";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import { createPersona } from "@/lib/server/repos/personas";
import { insertSource } from "@/lib/server/repos/knowledge";
import { ingestSource } from "@/lib/server/ingestion/ingest";
import {
  createConversation,
  listMessages,
} from "@/lib/server/repos/conversations";
import { getCitation } from "@/lib/server/repos/citations";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { createMockChatModel } from "@/lib/server/ai/mock-model";
import { citations } from "@/lib/server/db/schema";
import { seedUser } from "./helpers";

const noEmbed = async () => null;

async function readStream(res: Response) {
  const text = await res.text();
  return text
    .split("\n")
    .filter((l) => l.startsWith("data: ") && l !== "data: [DONE]")
    .map((l) => JSON.parse(l.slice(6)));
}

function chatRequest(body: unknown) {
  return new Request("http://test/api/chat", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

describe("POST /api/chat (mock model)", () => {
  let ctx: { ownerId: string; personaId: string };
  beforeAll(async () => {
    process.env.EMBEDDING_MODEL = "none";
    const blob = memoryBlobStore();
    setBlobStoreForTests(blob);
    const db = await getDb();
    const ownerId = await seedUser();
    const persona = await createPersona(db, ownerId, { name: "Keeper" });
    const path = `knowledge/${ownerId}/${persona.id}/${crypto.randomUUID()}-lighthouse.txt`;
    await blob.put(
      path,
      await readFile("tests/fixtures/lighthouse.txt"),
      "text/plain",
    );
    const s = await insertSource(db, ownerId, {
      personaId: persona.id,
      kind: "text",
      title: "Lighthouse log",
      blobPath: path,
    });
    await ingestSource(db, {
      v: 1,
      ownerId,
      personaId: persona.id,
      sourceId: s.id,
      sourceVersion: 1,
      reason: "upload",
    });
    ctx = { ownerId, personaId: persona.id };
  });

  it("streams a cited reply and persists data-citation snapshots", async () => {
    const db = await getDb();
    const conv = await createConversation(db, ctx.ownerId, ctx.personaId);
    const res = await handleChat(
      chatRequest({
        conversationId: conv.id,
        personaId: ctx.personaId,
        message: {
          id: "u1",
          role: "user",
          parts: [{ type: "text", text: "When was the lamp relit?" }],
        },
      }),
      {
        db,
        ownerId: ctx.ownerId,
        model: createMockChatModel(),
        embed: noEmbed,
      },
    );
    expect(res.status).toBe(200);
    const chunks = await readStream(res);
    const types = chunks.map((c) => c.type);
    expect(types).toContain("source-document");
    expect(types).toContain("data-retrieval");
    const cit = chunks.find((c) => c.type === "data-citation");
    expect(cit.data).toMatchObject({
      n: "1",
      kind: "passage",
      sourceTitle: "Lighthouse log",
    });
    expect(cit.data.passage).toContain("1923");
    const meta = chunks.find((c) => c.type === "message-metadata");
    expect(meta.messageMetadata).toMatchObject({
      grounded: true,
      status: "complete",
    });

    const saved = await listMessages(db, ctx.ownerId, conv.id);
    expect(saved.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(saved[1].metadata).toMatchObject({ grounded: true });
    expect(
      (saved[1].parts as { type: string }[]).some(
        (p) => p.type === "data-citation",
      ),
    ).toBe(true);
    const rows = await db
      .select()
      .from(citations)
      .where(eq(citations.messageId, saved[1].id));
    expect(rows).toHaveLength(1);
    const dto = await getCitation(db, ctx.ownerId, rows[0].id);
    expect(dto).toMatchObject({
      status: "current",
      conversationId: conv.id,
      liveChunkAvailable: true,
    });
    // A second request continues the same conversation from server history.
    const res2 = await handleChat(
      chatRequest({
        conversationId: conv.id,
        personaId: ctx.personaId,
        message: {
          id: "u2",
          role: "user",
          parts: [{ type: "text", text: "Tell me more about the lamp" }],
        },
      }),
      {
        db,
        ownerId: ctx.ownerId,
        model: createMockChatModel(),
        embed: noEmbed,
      },
    );
    await res2.text();
    expect(await listMessages(db, ctx.ownerId, conv.id)).toHaveLength(4);
  });

  it("marks an uncovered question grounded:false with no citations (FR-010, FR-012)", async () => {
    const db = await getDb();
    const conv = await createConversation(db, ctx.ownerId, ctx.personaId);
    const res = await handleChat(
      chatRequest({
        conversationId: conv.id,
        personaId: ctx.personaId,
        message: {
          id: "q1",
          role: "user",
          parts: [{ type: "text", text: "What is quantum chromodynamics?" }],
        },
      }),
      {
        db,
        ownerId: ctx.ownerId,
        model: createMockChatModel(),
        embed: noEmbed,
      },
    );
    const chunks = await readStream(res);
    expect(chunks.some((c) => c.type === "data-citation")).toBe(false);
    expect(
      chunks.find((c) => c.type === "message-metadata").messageMetadata,
    ).toMatchObject({ grounded: false });
    const saved = await listMessages(db, ctx.ownerId, conv.id);
    expect(saved[1].metadata).toMatchObject({
      grounded: false,
      invalidMarkers: [],
    });
  });

  it("returns 404 for another owner's conversation and 400 for bad input", async () => {
    const db = await getDb();
    const conv = await createConversation(db, ctx.ownerId, ctx.personaId);
    const stranger = await seedUser("Stranger");
    const body = {
      conversationId: conv.id,
      personaId: ctx.personaId,
      message: { id: "x", role: "user", parts: [{ type: "text", text: "hi" }] },
    };
    expect(
      (
        await handleChat(chatRequest(body), {
          db,
          ownerId: stranger,
          model: createMockChatModel(),
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await handleChat(chatRequest({ ...body, message: undefined }), {
          db,
          ownerId: ctx.ownerId,
        })
      ).status,
    ).toBe(400);
  });

  it("records the mock model when AI_PROVIDER=mock answers (not the configured default)", async () => {
    const db = await getDb();
    const conv = await createConversation(db, ctx.ownerId, ctx.personaId);
    const saved = process.env.AI_PROVIDER;
    process.env.AI_PROVIDER = "mock";
    try {
      const res = await handleChat(
        chatRequest({
          conversationId: conv.id,
          personaId: ctx.personaId,
          message: {
            id: "mock-label-1",
            role: "user",
            parts: [{ type: "text", text: "When was the lamp relit?" }],
          },
        }),
        { db, ownerId: ctx.ownerId, embed: noEmbed },
      );
      await readStream(res);
    } finally {
      if (saved === undefined) delete process.env.AI_PROVIDER;
      else process.env.AI_PROVIDER = saved;
    }
    const messages = await listMessages(db, ctx.ownerId, conv.id);
    expect(messages[1].metadata).toMatchObject({ model: "mock" });
  });

  it("returns 424 when no provider is configured", async () => {
    const db = await getDb();
    const conv = await createConversation(db, ctx.ownerId, ctx.personaId);
    const saved = { ...process.env };
    delete process.env.OLLAMA_API_KEY;
    delete process.env.OLLAMA_CLOUD_API_KEY;
    delete process.env.AI_GATEWAY_API_KEY;
    delete process.env.VERCEL_OIDC_TOKEN;
    delete process.env.AI_PROVIDER;
    try {
      const res = await handleChat(
        chatRequest({
          conversationId: conv.id,
          personaId: ctx.personaId,
          message: {
            id: "p1",
            role: "user",
            parts: [{ type: "text", text: "hi" }],
          },
        }),
        { db, ownerId: ctx.ownerId },
      );
      expect(res.status).toBe(424);
    } finally {
      Object.assign(process.env, saved);
    }
  });
});
