import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import { createMockChatModel } from "@/lib/server/ai/mock-model";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { ingestSource } from "@/lib/server/ingestion/ingest";
import { createConversation } from "@/lib/server/repos/conversations";
import { getSource, insertSource } from "@/lib/server/repos/knowledge";
import { createPersona } from "@/lib/server/repos/personas";
import {
  addToolSource,
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { chatRequest, seedUser } from "./helpers";

/**
 * 009 T055, T084 / threat-model K4, K5, K7 (FR-016): when things fail, no credential,
 * key, auth header (name or value), storage path or owner id reaches the logs, a
 * response, or a stored error message.
 */
const KEY = randomBytes(32).toString("base64");
process.env.APP_ENCRYPTION_KEY = KEY;
process.env.EMBEDDING_MODEL = "none";
const SECRET = `Bearer sk-live-${randomUUID()}`;
const HEADER_NAME = "X-Very-Private-Header";

function capture() {
  const lines: string[] = [];
  for (const level of ["log", "info", "warn", "error", "debug"] as const)
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      lines.push(
        args
          .map((a) =>
            a instanceof Error
              ? `${a.message} ${a.stack}`
              : typeof a === "string"
                ? a
                : JSON.stringify(a),
          )
          .join(" "),
      );
    });
  return lines;
}

function expectClean(where: string, text: string, extra: string[] = []) {
  for (const needle of [SECRET, SECRET.slice(7), KEY, ...extra])
    expect(text, `${where} leaks ${needle.slice(0, 12)}…`).not.toContain(
      needle,
    );
}

describe("no secrets in logs, responses or stored errors (K4, K5, K7)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("a source with a credential that fails to connect or is rejected leaks nothing", async () => {
    const logs = capture();
    const db = await getDb();
    const ownerId = await seedUser();
    const persona = await createPersona(db, ownerId, { name: "Wren" });
    const fake = await startFakeMcpServer({
      requireAuth: "Bearer right-one",
      echoHeadersOn401: true,
    });
    const dead = await startFakeMcpServer();
    const deadUrl = dead.url;
    await dead.close();
    try {
      const results: unknown[] = [];
      for (const url of [fake.url, deadUrl]) {
        const added = await addToolSource(db, ownerId, {
          personaId: persona.id,
          name: `Src ${url}`,
          url,
          transport: "http",
          authHeaderName: HEADER_NAME,
          authHeaderValue: SECRET,
        });
        if (!added.ok) throw new Error(added.error.message);
        results.push(
          added,
          await testToolSource(db, ownerId, { id: added.data.id }),
        );
      }
      results.push(await listToolSourcesWithTools(db, ownerId, persona.id));
      expectClean("action results", JSON.stringify(results));
      expectClean("logs", logs.join("\n"), [HEADER_NAME]);
    } finally {
      await fake.close();
    }
  });

  it("a chat whose tool source is down leaks nothing", async () => {
    const logs = capture();
    const db = await getDb();
    const ownerId = await seedUser();
    const persona = await createPersona(db, ownerId, { name: "Wren" });
    const fake = await startFakeMcpServer({ requireAuth: SECRET });
    const added = await addToolSource(db, ownerId, {
      personaId: persona.id,
      name: "Notes",
      url: fake.url,
      transport: "http",
      authHeaderName: HEADER_NAME,
      authHeaderValue: SECRET,
    });
    if (!added.ok) throw new Error(added.error.message);
    await testToolSource(db, ownerId, { id: added.data.id });
    const [src] = await listToolSourcesWithTools(db, ownerId, persona.id);
    const lookup = src.tools.find((t) => t.name === "lookup_note");
    if (lookup)
      await setToolPermission(db, ownerId, {
        toolId: lookup.id,
        permission: "approval",
      });
    await fake.close(); // the source goes down before the chat
    const conversation = await createConversation(db, ownerId, persona.id);
    const res = await handleChat(
      chatRequest({
        conversationId: conversation.id,
        personaId: persona.id,
        message: {
          id: `u-${randomUUID()}`,
          role: "user",
          parts: [
            {
              type: "text",
              text: 'Look up the note titled "Harbor schedule".',
            },
          ],
        },
      }),
      { db, ownerId, model: createMockChatModel(), embed: async () => null },
    );
    expectClean("chat stream", await res.text(), [HEADER_NAME]);
    expectClean("logs", logs.join("\n"), [HEADER_NAME]);
  });

  it("a failed ingestion stores a plain error with no path or owner id", async () => {
    const logs = capture();
    setBlobStoreForTests(memoryBlobStore());
    const db = await getDb();
    const ownerId = await seedUser();
    const persona = await createPersona(db, ownerId, { name: "Ada" });
    const blobPath = `knowledge/${ownerId}/${persona.id}/${randomUUID()}-missing.txt`;
    const source = await insertSource(db, ownerId, {
      personaId: persona.id,
      kind: "text",
      title: "missing.txt",
      blobPath,
    });
    await ingestSource(
      db,
      {
        v: 1,
        ownerId,
        personaId: persona.id,
        sourceId: source.id,
        sourceVersion: 1,
        reason: "upload",
      },
      { inline: true },
    );
    const row = await getSource(db, ownerId, source.id);
    expect(row!.status).toBe("failed");
    expectClean("stored error", row!.error ?? "", [ownerId, blobPath]);
    expect(row!.error).toBe(
      "Processing failed. Try again, or upload the file again.",
    );
    expectClean("logs", logs.join("\n"), [blobPath]);
  });
});
