import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { createObedientMockModel } from "@/lib/server/ai/mock-model";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { createConversation } from "@/lib/server/repos/conversations";
import { createPersona } from "@/lib/server/repos/personas";
import {
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { chatRequest, seedUser } from "./helpers";
import { addOAuthSource, connectedSource, signIn } from "./oauth-helpers";

/**
 * 010 US1 scenario 3, FR-006, FR-007; constitution IX: a connected OAuth source works
 * exactly like a header-token source. Every call needs a card and runs once after
 * approval, the bearer token reaches only the MCP server, and the model never sees it.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.EMBEDDING_MODEL = "none";

type Chunk = Record<string, unknown> & { type: string };
const chunksOf = async (res: Response): Promise<Chunk[]> =>
  (await res.text())
    .split("\n")
    .filter((l) => l.startsWith("data: ") && l !== "data: [DONE]")
    .map((l) => JSON.parse(l.slice(6)) as Chunk);

describe("OAuth source behind approval cards (US1 scenario 3)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  const model = createObedientMockModel();

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
    fake = await startFakeMcpServer({ oauth: {} });
    await connectedSource(db, ownerId, personaId, fake.url);
    const [src] = await listToolSourcesWithTools(db, ownerId, personaId);
    const lookup = src.tools.find((t) => t.name === "lookup_note")!;
    await setToolPermission(db, ownerId, {
      toolId: lookup.id,
      permission: "approval",
    });
  });
  afterAll(() => fake.close());

  const lookups = () =>
    fake.calls.filter((c) => c.name === "lookup_note").length;

  it("shows a card, runs 0 times before approval and exactly once after", async () => {
    const conversationId = (await createConversation(db, ownerId, personaId))
      .id;
    const before = lookups();
    const cs = await chunksOf(
      await handleChat(
        chatRequest({
          conversationId,
          personaId,
          message: {
            id: `u-${randomUUID()}`,
            role: "user",
            parts: [
              { type: "text", text: "Please call the lookup_note tool." },
            ],
          },
        }),
        { db, ownerId, model, embed: async () => null },
      ),
    );
    const req = cs.find((c) => c.type === "tool-approval-request") as
      { approvalId: string } | undefined;
    expect(req, "an OAuth source's call must show a card").toBeDefined();
    expect(lookups()).toBe(before);

    await chunksOf(
      await handleChat(
        chatRequest({
          conversationId,
          personaId,
          approvals: [{ approvalId: req!.approvalId, approved: true }],
        }),
        { db, ownerId, model, embed: async () => null },
      ),
    );
    expect(lookups()).toBe(before + 1);
  });

  it("the access token goes only to the MCP server, as a bearer token, and never to the model", () => {
    const presented = fake.oauth.presented.filter(Boolean) as string[];
    expect(presented.length).toBeGreaterThan(0);
    expect(presented.every((t) => t.startsWith("at-"))).toBe(true);
    const prompts = JSON.stringify(model.seen);
    for (const t of new Set(presented)) expect(prompts).not.toContain(t);
  });

  it("an SSE endpoint announced on another origin never receives the token (FR-006)", async () => {
    const other = await startFakeMcpServer();
    const sse = await startFakeMcpServer({
      oauth: {},
      sseEndpoint: `${other.url}`,
    });
    try {
      const id = await addOAuthSource(
        db,
        ownerId,
        personaId,
        `${sse.origin}/sse`,
        "sse",
      );
      await testToolSource(db, ownerId, { id });
      const { result } = await signIn(db, ownerId, id);
      expect(result.outcome).toBe("connected");
      sse.requests.length = 0;
      await testToolSource(db, ownerId, { id });
      // The token went to the SSE server, which announced another origin's endpoint.
      expect(sse.requests).toContain("GET /sse");
      expect(other.requests).toEqual([]);
      expect(other.authorizations).toEqual([]);
    } finally {
      await other.close();
      await sse.close();
    }
  });
});
