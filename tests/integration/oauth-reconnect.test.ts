import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { oauthConnections } from "@/lib/server/db/schema";
import { createObedientMockModel } from "@/lib/server/ai/mock-model";
import { createPersona } from "@/lib/server/repos/personas";
import { listCalls } from "@/lib/server/repos/tool-calls";
import {
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";
import { approve, askForTool, type Chunk } from "./oauth-chat-helpers";
import { addOAuthSource, connectedSource, signIn } from "./oauth-helpers";

/**
 * 010 US2 scenarios 2–3, FR-010: when the provider revokes access, the sign-in moves to
 * "reconnect needed" (tokens deleted), replies continue without the source and say so,
 * and signing in again from any persona reconnects every source that shares it.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.EMBEDDING_MODEL = "none";
process.env.RATE_LIMIT_OAUTH_SIGN_IN_PER_HOUR = "100";

describe("reconnect needed (US2, FR-010)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let wren: string;
  let arlo: string;
  let wrenSource: string;
  let arloSource: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  const model = createObedientMockModel();

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    wren = (await createPersona(db, ownerId, { name: "Wren" })).id;
    arlo = (await createPersona(db, ownerId, { name: "Arlo" })).id;
    fake = await startFakeMcpServer({ oauth: {} });
    wrenSource = await connectedSource(db, ownerId, wren, fake.url);
    arloSource = await addOAuthSource(db, ownerId, arlo, fake.url);
    await testToolSource(db, ownerId, { id: arloSource });
    for (const p of [wren, arlo]) {
      const [src] = await listToolSourcesWithTools(db, ownerId, p);
      await setToolPermission(db, ownerId, {
        toolId: src.tools.find((t) => t.name === "lookup_note")!.id,
        permission: "approval",
      });
    }
  });
  afterAll(() => fake.close());

  const connection = async () =>
    (
      await db
        .select()
        .from(oauthConnections)
        .where(eq(oauthConnections.ownerId, ownerId))
    )[0];
  const banner = (chunks: Chunk[]) =>
    chunks.find((c) => c.type === "data-tool-source-error") as
      | { data: { sourceName: string; message: string; signIn?: boolean } }
      | undefined;

  it("a revoked sign-in found at expiry: reconnect needed, tokens deleted, the reply says so", async () => {
    fake.revokeAllRefreshTokens();
    await db
      .update(oauthConnections)
      .set({ expiresAt: new Date(Date.now() - 1_000) })
      .where(eq(oauthConnections.ownerId, ownerId));
    const { chunks, card } = await askForTool(db, ownerId, wren, model);
    expect(card).toBeUndefined();
    expect(banner(chunks)?.data).toMatchObject({
      sourceName: "Fake notes",
      message: "Fake notes needs you to sign in again",
      signIn: true,
    });
    const row = await connection();
    expect(row.status).toBe("reconnect_needed");
    expect(row.accessTokenCiphertext).toBeNull();
    expect(row.refreshTokenCiphertext).toBeNull();
    for (const p of [wren, arlo]) {
      const [src] = await listToolSourcesWithTools(db, ownerId, p);
      expect(src.oauth?.status).toBe("reconnect_needed");
    }
  });

  it("signing in again from the other persona reconnects both, with permissions unchanged", async () => {
    const { result } = await signIn(db, ownerId, arloSource);
    expect(result.outcome).toBe("connected");
    for (const p of [wren, arlo]) {
      const [src] = await listToolSourcesWithTools(db, ownerId, p);
      expect(src.oauth?.status).toBe("connected");
      expect(src.tools.find((t) => t.name === "lookup_note")!.permission).toBe(
        "approval",
      );
    }
  });

  it("a token revoked before its expiry (401 on use) also moves to reconnect needed", async () => {
    fake.revokeAllRefreshTokens();
    const { chunks } = await askForTool(db, ownerId, wren, model);
    expect(banner(chunks)?.data.signIn).toBe(true);
    expect((await connection()).status).toBe("reconnect_needed");
    await signIn(db, ownerId, wrenSource);
  });

  it("approving a card whose sign-in lapsed records the call as failed, and nothing runs", async () => {
    const { conversationId, card } = await askForTool(db, ownerId, wren, model);
    expect(card).toBeDefined();
    fake.revokeAllRefreshTokens();
    await db
      .update(oauthConnections)
      .set({ expiresAt: new Date(Date.now() - 1_000) })
      .where(eq(oauthConnections.ownerId, ownerId));
    const lookups = fake.calls.filter((c) => c.name === "lookup_note").length;
    await approve(db, ownerId, wren, model, conversationId, card!.approvalId);
    expect(fake.calls.filter((c) => c.name === "lookup_note").length).toBe(
      lookups,
    );
    const [row] = await listCalls(db, ownerId, conversationId);
    expect(row.status).toBe("failed");
    expect(row.error).toBe("Fake notes needs you to sign in again");
  });
});
