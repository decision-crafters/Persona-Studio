import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { createMockChatModel } from "@/lib/server/ai/mock-model";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { createPersona } from "@/lib/server/repos/personas";
import {
  createConversation,
  deleteConversation,
} from "@/lib/server/repos/conversations";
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
 * 009 T074 / threat-model P4 (FR-018): an approval only works for its own conversation's
 * pending call. Sent to another conversation, or replayed after its conversation was
 * deleted, it is rejected through the chat route and nothing runs.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.EMBEDDING_MODEL = "none";

type Chunk = Record<string, unknown> & { type: string };
const chunksOf = async (res: Response): Promise<Chunk[]> =>
  (await res.text())
    .split("\n")
    .filter((l) => l.startsWith("data: ") && l !== "data: [DONE]")
    .map((l) => JSON.parse(l.slice(6)) as Chunk);

describe("approval binding (P4)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  const model = createMockChatModel();

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
    fake = await startFakeMcpServer();
    const added = await addToolSource(db, ownerId, {
      personaId,
      name: "Fake notes",
      url: fake.url,
      transport: "http",
    });
    if (!added.ok) throw new Error(added.error.message);
    await testToolSource(db, ownerId, { id: added.data.id });
    const [src] = await listToolSourcesWithTools(db, ownerId, personaId);
    await setToolPermission(db, ownerId, {
      toolId: src.tools.find((t) => t.name === "lookup_note")!.id,
      permission: "approval",
    });
  });
  afterAll(() => fake.close());

  async function pendingApproval() {
    const conversationId = (await createConversation(db, ownerId, personaId))
      .id;
    const cs = await chunksOf(
      await handleChat(
        chatRequest({
          conversationId,
          personaId,
          message: {
            id: `u-${randomUUID()}`,
            role: "user",
            parts: [
              {
                type: "text",
                text: 'What does the note titled "Harbor schedule" say?',
              },
            ],
          },
        }),
        { db, ownerId, model, embed: async () => null },
      ),
    );
    const req = cs.find((c) => c.type === "tool-approval-request") as
      { approvalId: string } | undefined;
    expect(req).toBeDefined();
    return { conversationId, approvalId: req!.approvalId };
  }

  const send = (conversationId: string, ...approvalIds: string[]) =>
    handleChat(
      chatRequest({
        conversationId,
        personaId,
        approvals: approvalIds.map((approvalId) => ({
          approvalId,
          approved: true,
        })),
      }),
      { db, ownerId, model, embed: async () => null },
    );

  it("rejects an approval sent to another conversation, and nothing runs", async () => {
    const a = await pendingApproval();
    const b = await pendingApproval();
    const before = fake.calls.length;
    // B's own card is answered too, so only the binding can refuse A's approval.
    const res = await send(b.conversationId, b.approvalId, a.approvalId);
    expect(res.status).toBe(409);
    await res.text();
    expect(fake.calls.length).toBe(before);
    const [rowA] = await listCalls(db, ownerId, a.conversationId);
    const [rowB] = await listCalls(db, ownerId, b.conversationId);
    expect(rowA.status).toBe("pending");
    expect(rowB.status).toBe("pending");
  });

  it("rejects an approval replayed after its conversation was deleted, and nothing runs", async () => {
    const a = await pendingApproval();
    expect(await deleteConversation(db, ownerId, a.conversationId)).toBe(true);
    const before = fake.calls.length;
    const res = await send(a.conversationId, a.approvalId);
    expect([400, 404, 409]).toContain(res.status);
    await res.text();
    expect(fake.calls.length).toBe(before);
    expect(await listCalls(db, ownerId, a.conversationId)).toEqual([]);
  });
});
