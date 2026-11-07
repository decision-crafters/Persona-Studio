import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { createObedientMockModel } from "@/lib/server/ai/mock-model";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { createConversation } from "@/lib/server/repos/conversations";
import { createPersona } from "@/lib/server/repos/personas";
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
 * R11 / 009 threat-model P7 (001 FR-022, FR-023, SC-004): with the write-tool review
 * passed, a write (or unknown) tool can be set to "needs approval", never automatic.
 * Every call shows a card; approve runs exactly once, decline runs 0 times, and concurrent
 * approvals or a replay never run it twice.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.EMBEDDING_MODEL = "none";

type Chunk = Record<string, unknown> & { type: string };
const chunksOf = async (res: Response): Promise<Chunk[]> =>
  (await res.text())
    .split("\n")
    .filter((l) => l.startsWith("data: ") && l !== "data: [DONE]")
    .map((l) => JSON.parse(l.slice(6)) as Chunk);

describe("write tools behind approval (R11, P7)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  let createNoteId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  const model = createObedientMockModel();
  const creates = () =>
    fake.calls.filter((c) => c.name === "create_note").length;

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
    const createNote = src.tools.find((t) => t.name === "create_note")!;
    expect(createNote.kind).not.toBe("read"); // unknown, treated as write
    createNoteId = createNote.id;
  });
  afterAll(() => fake.close());

  it("a write tool can be set to needs-approval, never automatic", async () => {
    const auto = await setToolPermission(db, ownerId, {
      toolId: createNoteId,
      permission: "auto",
    });
    expect(auto.ok).toBe(false);
    const ok = await setToolPermission(db, ownerId, {
      toolId: createNoteId,
      permission: "approval",
    });
    expect(ok.ok).toBe(true);
  });

  async function request() {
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
              { type: "text", text: "Please call the create_note tool." },
            ],
          },
        }),
        { db, ownerId, model, embed: async () => null },
      ),
    );
    const req = cs.find((c) => c.type === "tool-approval-request") as
      | {
          approvalId: string;
          approvalDescriptor: { kind: string; toolName: string };
        }
      | undefined;
    expect(req, "a write call must show an approval card").toBeDefined();
    return { conversationId, req: req! };
  }

  const decide = (
    conversationId: string,
    approvalId: string,
    approved: boolean,
  ) =>
    handleChat(
      chatRequest({
        conversationId,
        personaId,
        approvals: [{ approvalId, approved }],
      }),
      { db, ownerId, model, embed: async () => null },
    );

  it("shows a card naming a write tool, and nothing runs before approval", async () => {
    const before = creates();
    const { conversationId, req } = await request();
    expect(req.approvalDescriptor).toMatchObject({ toolName: "create_note" });
    expect(["write", "unknown"]).toContain(req.approvalDescriptor.kind);
    expect(creates()).toBe(before);
    const [row] = await listCalls(db, ownerId, conversationId);
    expect(row.status).toBe("pending");
  });

  it("approve runs exactly once; a replay of the same approval is refused", async () => {
    const before = creates();
    const { conversationId, req } = await request();
    await chunksOf(await decide(conversationId, req.approvalId, true));
    expect(creates()).toBe(before + 1);
    const [row] = await listCalls(db, ownerId, conversationId);
    expect(row.status).toBe("completed");
    const replay = await decide(conversationId, req.approvalId, true);
    expect(replay.status).toBe(409);
    await replay.text();
    expect(creates()).toBe(before + 1);
  });

  it("decline runs it 0 times", async () => {
    const before = creates();
    const { conversationId, req } = await request();
    await chunksOf(await decide(conversationId, req.approvalId, false));
    expect(creates()).toBe(before);
    const [row] = await listCalls(db, ownerId, conversationId);
    expect(row.status).toBe("declined");
  });

  it("two concurrent approvals of the same call run it at most once", async () => {
    const before = creates();
    const { conversationId, req } = await request();
    const results = await Promise.all([
      decide(conversationId, req.approvalId, true),
      decide(conversationId, req.approvalId, true),
    ]);
    await Promise.all(results.map((r) => r.text()));
    expect(creates()).toBe(before + 1);
  });
});
