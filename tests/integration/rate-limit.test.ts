import { randomBytes, randomUUID } from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { getDb } from "@/lib/server/db/client";
import { consumeRateLimit, rateLimitFor } from "@/lib/server/rate-limit";
import { createMockChatModel } from "@/lib/server/ai/mock-model";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { createPersona } from "@/lib/server/repos/personas";
import { createConversation } from "@/lib/server/repos/conversations";
import { listCalls } from "@/lib/server/repos/tool-calls";
import {
  addToolSource,
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import { addUrlSource } from "@/lib/server/knowledge-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { chatRequest, seedCitedConversation, seedUser } from "./helpers";

/**
 * 009 T029 / threat-model U4 (FR-021): per-owner limits on model replies, tool
 * executions and ingestion, shared across instances (Postgres), with a plain 429.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.EMBEDDING_MODEL = "none";

type Chunk = Record<string, unknown> & { type: string };
const chunks = async (res: Response): Promise<Chunk[]> =>
  (await res.text())
    .split("\n")
    .filter((l) => l.startsWith("data: ") && l !== "data: [DONE]")
    .map((l) => JSON.parse(l.slice(6)) as Chunk);

describe("rate limits (U4)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("allows exactly the limit per window, per owner, and resets with the window", async () => {
    const db = await getDb();
    const a = await seedUser();
    const b = await seedUser();
    const now = new Date("2026-11-07T10:00:00Z");
    const opts = { limit: 3, windowMs: 60_000, now };
    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        consumeRateLimit(db, a, "chat_reply", opts),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(3);
    const refused = results.find((r) => !r.ok)!;
    expect(refused.ok).toBe(false);
    expect(!refused.ok && refused.retryAfterSeconds).toBeGreaterThan(0);
    // Another owner has its own budget.
    expect((await consumeRateLimit(db, b, "chat_reply", opts)).ok).toBe(true);
    // The next window starts fresh.
    const later = { ...opts, now: new Date(now.getTime() + 60_000) };
    expect((await consumeRateLimit(db, a, "chat_reply", later)).ok).toBe(true);
  });

  it("reads limits from the documented env names, with defaults", () => {
    expect(rateLimitFor("chat_reply", {})).toEqual({
      limit: 60,
      windowMs: 600_000,
    });
    expect(rateLimitFor("tool_execution", {})).toEqual({
      limit: 120,
      windowMs: 3_600_000,
    });
    expect(rateLimitFor("source_ingest", {})).toEqual({
      limit: 50,
      windowMs: 3_600_000,
    });
    expect(
      rateLimitFor("chat_reply", { RATE_LIMIT_CHAT_PER_10_MIN: "5" }).limit,
    ).toBe(5);
  });

  it("answers 429 with Retry-After and a plain message once replies hit the limit", async () => {
    vi.stubEnv("RATE_LIMIT_CHAT_PER_10_MIN", "1");
    const ctx = await seedCitedConversation(); // uses the one allowed reply
    const conversation = await createConversation(
      ctx.db,
      ctx.ownerId,
      ctx.personaId,
    );
    const res = await handleChat(
      chatRequest({
        conversationId: conversation.id,
        personaId: ctx.personaId,
        message: {
          id: `u-${randomUUID()}`,
          role: "user",
          parts: [{ type: "text", text: "Again?" }],
        },
      }),
      {
        db: ctx.db,
        ownerId: ctx.ownerId,
        model: createMockChatModel(),
        embed: async () => null,
      },
    );
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    const body = (await res.json()) as {
      error: { code: string; message: string };
    };
    expect(body.error.code).toBe("rate_limited");
    expect(body.error.message).toMatch(
      /limit for replies.*Try again in \d+ min/,
    );
  });

  it("refuses new sources once ingestion hits the limit", async () => {
    vi.stubEnv("RATE_LIMIT_INGEST_PER_HOUR", "0");
    const db = await getDb();
    const ownerId = await seedUser();
    const persona = await createPersona(db, ownerId, { name: "Ada" });
    const r = await addUrlSource(db, ownerId, {
      personaId: persona.id,
      url: "https://example.com/page",
    });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error.code).toBe("rate_limited");
  });

  describe("tool executions", () => {
    let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
    beforeAll(async () => {
      fake = await startFakeMcpServer();
    });
    afterAll(() => fake.close());

    it("records a call past the limit as failed and never sends it", async () => {
      vi.stubEnv("RATE_LIMIT_TOOL_EXECUTIONS_PER_HOUR", "1");
      const db = await getDb();
      const ownerId = await seedUser();
      const personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
      const added = await addToolSource(db, ownerId, {
        personaId,
        name: "Fake notes",
        url: fake.url,
        transport: "http",
      });
      if (!added.ok) throw new Error(added.error.message);
      await testToolSource(db, ownerId, { id: added.data.id });
      const [source] = await listToolSourcesWithTools(db, ownerId, personaId);
      const lookup = source.tools.find((t) => t.name === "lookup_note")!;
      await setToolPermission(db, ownerId, {
        toolId: lookup.id,
        permission: "approval",
      });
      const model = createMockChatModel();
      const deps = { db, ownerId, model, embed: async () => null };

      async function askAndApprove() {
        const conversationId = (
          await createConversation(db, ownerId, personaId)
        ).id;
        const first = await chunks(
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
                    text: 'Look up the note titled "Harbor schedule".',
                  },
                ],
              },
            }),
            deps,
          ),
        );
        const req = first.find((c) => c.type === "tool-approval-request") as
          { approvalId: string } | undefined;
        expect(req).toBeDefined();
        await chunks(
          await handleChat(
            chatRequest({
              conversationId,
              personaId,
              approvals: [{ approvalId: req!.approvalId, approved: true }],
            }),
            deps,
          ),
        );
        return (await listCalls(db, ownerId, conversationId))[0];
      }

      const before = fake.calls.length;
      expect((await askAndApprove()).status).toBe("completed");
      expect(fake.calls.length).toBe(before + 1);
      const limited = await askAndApprove();
      expect(limited.status).toBe("failed");
      expect(limited.error).toMatch(/limit for tool calls/);
      expect(fake.calls.length).toBe(before + 1);
    });
  });
});
