import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { oauthConnections, toolSources } from "@/lib/server/db/schema";
import { createObedientMockModel } from "@/lib/server/ai/mock-model";
import {
  openSourceClient,
  RenewalTimeoutError,
} from "@/lib/server/mcp/oauth/sign-in";
import { createPersona } from "@/lib/server/repos/personas";
import {
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";
import { approve, askForTool } from "./oauth-chat-helpers";
import { connectedSource } from "./oauth-helpers";

/**
 * 010 US2, FR-009, FR-011, SC-002; threat-model T6: an expiring access token is renewed
 * on use, under a lease, so concurrent replies cause exactly one refresh and a provider
 * that rotates refresh tokens never sees one used twice.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.EMBEDDING_MODEL = "none";

describe("renewal on use (US2, T6)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  let sourceId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  const model = createObedientMockModel();

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
    fake = await startFakeMcpServer({ oauth: {} });
    sourceId = await connectedSource(db, ownerId, personaId, fake.url);
    const [src] = await listToolSourcesWithTools(db, ownerId, personaId);
    await setToolPermission(db, ownerId, {
      toolId: src.tools.find((t) => t.name === "lookup_note")!.id,
      permission: "approval",
    });
  });
  afterAll(() => fake.close());

  const connection = async () =>
    (
      await db
        .select()
        .from(oauthConnections)
        .where(eq(oauthConnections.ownerId, ownerId))
    )[0];
  const source = async () =>
    (
      await db.select().from(toolSources).where(eq(toolSources.id, sourceId))
    )[0];
  async function expire() {
    await db
      .update(oauthConnections)
      .set({ expiresAt: new Date(Date.now() - 1_000) })
      .where(eq(oauthConnections.ownerId, ownerId));
  }

  it("after expiry, the next use renews once and works", async () => {
    await expire();
    const before = fake.oauth.refreshed;
    const version = (await connection()).version;
    const r = await testToolSource(db, ownerId, { id: sourceId });
    expect(r.ok && r.data.status).toBe("connected");
    expect(fake.oauth.refreshed).toBe(before + 1);
    const after = await connection();
    expect(after.version).toBe(version + 1);
    expect(after.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 60_000);
  });

  it("five concurrent uses cause exactly one refresh, and all of them work", async () => {
    await expire();
    const before = fake.oauth.refreshed;
    const row = await source();
    const clients = await Promise.all(
      Array.from({ length: 5 }, () =>
        openSourceClient(db, ownerId, row, { pollMs: 20 }),
      ),
    );
    const lists = await Promise.all(clients.map((c) => c.listTools()));
    await Promise.all(clients.map((c) => c.close()));
    expect(lists.every((l) => l.tools.length === 2)).toBe(true);
    expect(fake.oauth.refreshed).toBe(before + 1);
    expect(fake.oauth.reuseDetected).toBe(0);
  });

  it("the rotated refresh token is the one used next time (no reuse)", async () => {
    const before = fake.oauth.refreshed;
    await expire();
    await testToolSource(db, ownerId, { id: sourceId });
    await expire();
    await testToolSource(db, ownerId, { id: sourceId });
    expect(fake.oauth.refreshed).toBe(before + 2);
    expect(fake.oauth.reuseDetected).toBe(0);
    expect((await connection()).status).toBe("connected");
  });

  it("a lease that is never released leaves the waiting caller without a token", async () => {
    await expire();
    await db
      .update(oauthConnections)
      .set({ refreshLeaseUntil: new Date(Date.now() + 60_000) })
      .where(eq(oauthConnections.ownerId, ownerId));
    const before = fake.oauth.refreshed;
    await expect(
      openSourceClient(db, ownerId, await source(), {
        renewWaitMs: 200,
        pollMs: 20,
      }),
    ).rejects.toBeInstanceOf(RenewalTimeoutError);
    expect(fake.oauth.refreshed).toBe(before);
    await db
      .update(oauthConnections)
      .set({ refreshLeaseUntil: null })
      .where(eq(oauthConnections.ownerId, ownerId));
  });

  it("a card approved after the token expired renews once, then runs once", async () => {
    const { conversationId, card } = await askForTool(
      db,
      ownerId,
      personaId,
      model,
    );
    expect(card).toBeDefined();
    await expire();
    const refreshed = fake.oauth.refreshed;
    const lookups = fake.calls.filter((c) => c.name === "lookup_note").length;
    await approve(
      db,
      ownerId,
      personaId,
      model,
      conversationId,
      card!.approvalId,
    );
    expect(fake.oauth.refreshed).toBe(refreshed + 1);
    expect(fake.calls.filter((c) => c.name === "lookup_note").length).toBe(
      lookups + 1,
    );
  });
});
