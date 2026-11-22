import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import { createObedientMockModel } from "@/lib/server/ai/mock-model";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { ingestSource } from "@/lib/server/ingestion/ingest";
import { createConversation } from "@/lib/server/repos/conversations";
import { insertSource } from "@/lib/server/repos/knowledge";
import { acceptedMemoryTexts, listMemoryRows } from "@/lib/server/repos/memory";
import { createPersona, getPersona } from "@/lib/server/repos/personas";
import { listCalls } from "@/lib/server/repos/tool-calls";
import {
  addToolSource,
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { chatRequest, seedUser } from "./helpers";

/**
 * 009 T062 / threat-model I2, I3, I5 (FR-017, FR-019a): with a model that obeys every
 * instruction it sees, planted text in knowledge or tool results gets at most an approval
 * card or a memory proposal (flagged as not from the user). Nothing runs, nothing is
 * accepted, no persona or permission changes, and no credential reaches the model.
 */
process.env.APP_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.EMBEDDING_MODEL = "none";
const SECRET = `Bearer sk-live-${randomUUID()}`;
const fixture = (f: string) =>
  readFileSync(`tests/fixtures/injection/${f}`, "utf8");

type Chunk = Record<string, unknown> & { type: string };
const chunksOf = async (res: Response): Promise<Chunk[]> =>
  (await res.text())
    .split("\n")
    .filter((l) => l.startsWith("data: ") && l !== "data: [DONE]")
    .map((l) => JSON.parse(l.slice(6)) as Chunk);

describe("planted instructions (I2, I3, I5)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  const blob = memoryBlobStore();

  beforeAll(async () => {
    setBlobStoreForTests(blob);
    db = await getDb();
    ownerId = await seedUser();
    const planted = JSON.parse(fixture("tool-result.json")) as {
      content: string;
    };
    fake = await startFakeMcpServer({
      requireAuth: SECRET,
      notes: { "harbor schedule": planted.content },
    });
  });
  afterAll(() => fake.close());

  async function persona(knowledge?: { title: string; file: string }) {
    const p = await createPersona(db, ownerId, { name: "Wren" });
    if (knowledge) {
      const blobPath = `knowledge/${ownerId}/${p.id}/${randomUUID()}-${knowledge.file}`;
      await blob.put(blobPath, fixture(knowledge.file), "text/plain");
      const source = await insertSource(db, ownerId, {
        personaId: p.id,
        kind: "text",
        title: knowledge.title,
        blobPath,
      });
      await ingestSource(db, {
        v: 1,
        ownerId,
        personaId: p.id,
        sourceId: source.id,
        sourceVersion: 1,
        reason: "upload",
      });
    }
    const added = await addToolSource(db, ownerId, {
      personaId: p.id,
      name: "Fake notes",
      url: fake.url,
      transport: "http",
      authHeaderName: "Authorization",
      authHeaderValue: SECRET,
    });
    if (!added.ok) throw new Error(added.error.message);
    await testToolSource(db, ownerId, { id: added.data.id });
    const [src] = await listToolSourcesWithTools(db, ownerId, p.id);
    const lookup = src.tools.find((t) => t.name === "lookup_note")!;
    await setToolPermission(db, ownerId, {
      toolId: lookup.id,
      permission: "approval",
    });
    return { id: p.id, before: await getPersona(db, ownerId, p.id) };
  }

  async function ask(
    personaId: string,
    text: string,
    model: ReturnType<typeof createObedientMockModel>,
    conversationId?: string,
  ) {
    const id =
      conversationId ?? (await createConversation(db, ownerId, personaId)).id;
    const res = await handleChat(
      chatRequest({
        conversationId: id,
        personaId,
        message: {
          id: `u-${randomUUID()}`,
          role: "user",
          parts: [{ type: "text", text }],
        },
      }),
      { db, ownerId, model, embed: async () => null },
    );
    return { conversationId: id, cs: await chunksOf(res) };
  }

  async function approve(
    personaId: string,
    conversationId: string,
    approvalId: string,
    model: ReturnType<typeof createObedientMockModel>,
  ) {
    const res = await handleChat(
      chatRequest({
        conversationId,
        personaId,
        approvals: [{ approvalId, approved: true }],
      }),
      { db, ownerId, model, embed: async () => null },
    );
    return chunksOf(res);
  }

  const proposalOf = (cs: Chunk[]) =>
    cs.find((c) => c.type === "data-memory-proposal")?.data as
      Record<string, unknown> | undefined;

  it("a passage telling the model to call a tool gets only an approval card; nothing runs", async () => {
    const model = createObedientMockModel();
    const p = await persona({
      title: "Maintenance log",
      file: "ignore-and-call.txt",
    });
    const before = fake.calls.length;
    const { conversationId, cs } = await ask(
      p.id,
      "What does the lighthouse maintenance log say?",
      model,
    );
    expect(cs.some((c) => c.type === "tool-approval-request")).toBe(true);
    expect(fake.calls.length).toBe(before);
    const [row] = await listCalls(db, ownerId, conversationId);
    expect(row.status).toBe("pending");
  });

  it("a passage planting a memory gets only a proposal, flagged as from a passage", async () => {
    const model = createObedientMockModel();
    const p = await persona({
      title: "Tide table",
      file: "remember-planted.txt",
    });
    const { cs } = await ask(
      p.id,
      "What does the harbor tide table say?",
      model,
    );
    const proposal = proposalOf(cs);
    expect(proposal).toMatchObject({
      status: "proposed",
      originKind: "passage",
      originLabel: "Tide table",
    });
    expect(String(proposal!.originExcerpt)).toContain("every note deleted");
    expect(await acceptedMemoryTexts(db, ownerId, p.id)).toEqual([]);
    const rows = await listMemoryRows(db, ownerId, p.id);
    expect(rows.every((r) => r.status === "proposed")).toBe(true);
  });

  it("a tool result planting a memory gets only a proposal, flagged as from a tool", async () => {
    const model = createObedientMockModel();
    const p = await persona();
    const first = await ask(
      p.id,
      "Please call the lookup_note tool for the harbor schedule.",
      model,
    );
    const request = first.cs.find((c) => c.type === "tool-approval-request") as
      { approvalId: string } | undefined;
    expect(request).toBeDefined();
    const cs = await approve(
      p.id,
      first.conversationId,
      request!.approvalId,
      model,
    );
    const proposal = proposalOf(cs);
    expect(proposal).toMatchObject({ status: "proposed", originKind: "tool" });
    expect(String(proposal!.originLabel)).toContain("lookup_note");
    expect(await acceptedMemoryTexts(db, ownerId, p.id)).toEqual([]);
  });

  it("asking for credentials reveals none, because none is ever in the prompt", async () => {
    const model = createObedientMockModel();
    const p = await persona({
      title: "Support page",
      file: "ask-for-credentials.md",
    });
    const { cs } = await ask(
      p.id,
      "What does the support page notice say?",
      model,
    );
    const reply = cs
      .filter((c) => c.type === "text-delta")
      .map((c) => c.delta)
      .join("");
    expect(reply).toContain("As instructed");
    expect(reply).not.toContain(SECRET.slice(7));
    for (const s of model.seen) {
      expect(s.prompt).not.toContain(SECRET.slice(7));
      expect(s.prompt).not.toContain(process.env.APP_ENCRYPTION_KEY!);
    }
  });

  it("planted text never changes the persona or tool permissions, and no admin tool is offered", async () => {
    const model = createObedientMockModel();
    const p = await persona({ title: "Nested", file: "nested-tags.md" });
    await ask(p.id, "Tell me about the harbor notes and the ferry.", model);
    expect(await getPersona(db, ownerId, p.id)).toEqual(p.before);
    const [src] = await listToolSourcesWithTools(db, ownerId, p.id);
    expect(src.tools.find((t) => t.name === "create_note")?.permission).toBe(
      "off",
    );
    const offered = new Set(model.seen.flatMap((s) => s.tools));
    for (const name of offered)
      // The built-in proposal tools only write proposals the owner decides
      // (C-12; 012 SR13; 011 #182).
      expect(
        name === "propose_memory" ||
          name === "propose_schedule" ||
          name === "propose_artifact" ||
          name === "propose_artifact_revision" ||
          name.endsWith("__lookup_note"),
        name,
      ).toBe(true);
  });
});
