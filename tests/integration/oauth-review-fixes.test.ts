import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { oauthConnections, toolSources } from "@/lib/server/db/schema";
import { discoverResource } from "@/lib/server/mcp/oauth/metadata";
import {
  openSourceClient,
  RenewalTimeoutError,
} from "@/lib/server/mcp/oauth/sign-in";
import { SignInNeededError } from "@/lib/server/mcp/oauth/resource";
import { createPersona } from "@/lib/server/repos/personas";
import {
  completeOAuthSignIn,
  signOutOAuth,
  testToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer, type FakeOAuthOptions } from "../fake-mcp/server";
import { completeConsent, seedUser } from "./helpers";
import { addOAuthSource, connectedSource, startSignIn } from "./oauth-helpers";

/**
 * Fixes from the owner's review of #41 (010 review record, findings 1–4):
 * 1. (T7) a sign-out during a refresh never brings tokens back, and the new tokens are
 *    revoked; 2. (T3) `iss` is required when the server says it sends it; 3. (T6) the
 *    refresh has a time limit below the lease, and a timeout keeps the tokens;
 * 4. metadata reading stops at the size cap.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.RATE_LIMIT_OAUTH_SIGN_IN_PER_HOUR = "100";

describe("owner review of #41: fixes", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>> | undefined;

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
  });
  afterEach(async () => {
    await fake?.close();
    fake = undefined;
    await db
      .delete(oauthConnections)
      .where(eq(oauthConnections.ownerId, ownerId));
  });

  async function connect(oauth: FakeOAuthOptions = {}) {
    fake = await startFakeMcpServer({ oauth });
    const id = await connectedSource(db, ownerId, personaId, fake.url);
    const [conn] = await db
      .select()
      .from(oauthConnections)
      .where(eq(oauthConnections.ownerId, ownerId));
    return { fake, id, connectionId: conn.id };
  }
  const expire = () =>
    db
      .update(oauthConnections)
      .set({ expiresAt: new Date(Date.now() - 1_000) })
      .where(eq(oauthConnections.ownerId, ownerId));
  const row = async (id: string) =>
    (
      await db
        .select()
        .from(oauthConnections)
        .where(eq(oauthConnections.id, id))
    )[0];
  const source = async (id: string) =>
    (await db.select().from(toolSources).where(eq(toolSources.id, id)))[0];

  it("1 (Medium, T7): signing out during a refresh keeps the tokens deleted and revokes the new ones", async () => {
    const { fake, id, connectionId } = await connect();
    await expire();
    // The provider issues new tokens, then answers slowly; the owner signs out meanwhile.
    fake.options.oauth!.tokenDelayMs = 400;
    const renewing = openSourceClient(db, ownerId, await source(id));
    await new Promise((r) => setTimeout(r, 150));
    const out = await signOutOAuth(db, ownerId, { connectionId });
    expect(out.ok).toBe(true);
    await expect(renewing).rejects.toBeInstanceOf(SignInNeededError);

    const after = await row(connectionId);
    expect(after.status).toBe("not_connected");
    expect(after.accessTokenCiphertext).toBeNull();
    expect(after.refreshTokenCiphertext).toBeNull();
    // Sign-out revoked the old pair; the renewal revoked the pair it received.
    expect(fake.oauth.revoked).toHaveLength(4);
    expect(fake.oauth.refreshed).toBe(1);
  });

  it("2 (Low, T3): a callback without `iss` is refused when the server says it sends it", async () => {
    fake = await startFakeMcpServer({ oauth: {} });
    const id = await addOAuthSource(db, ownerId, personaId, fake.url);
    const start = await startSignIn(db, ownerId, id);
    if (start.kind !== "redirect") throw new Error("expected a redirect");
    const back = await completeConsent(start.url);
    const r = await completeOAuthSignIn(db, ownerId, "session-1", {
      code: back.code,
      state: back.state,
    });
    expect(r.outcome).toBe("refused");
    expect(
      (
        await db
          .select()
          .from(oauthConnections)
          .where(eq(oauthConnections.ownerId, ownerId))
      ).filter((c) => c.accessTokenCiphertext),
    ).toEqual([]);
  });

  it("2 (Low, T3): without that promise in the metadata, a missing `iss` is fine", async () => {
    fake = await startFakeMcpServer({ oauth: { issParameter: false } });
    const id = await addOAuthSource(db, ownerId, personaId, fake.url);
    const start = await startSignIn(db, ownerId, id);
    if (start.kind !== "redirect") throw new Error("expected a redirect");
    const back = await completeConsent(start.url);
    expect(back.iss).toBeNull();
    const r = await completeOAuthSignIn(db, ownerId, "session-1", back);
    expect(r.outcome).toBe("connected");
  });

  it("3 (Low, T6): a refresh slower than its time limit gives up, keeps the tokens and frees the lease", async () => {
    const { fake, id, connectionId } = await connect();
    await expire();
    const before = await row(connectionId);
    fake.options.oauth!.tokenDelayMs = 600;
    fake.options.oauth!.tokenDelayPhase = "before";
    await expect(
      openSourceClient(db, ownerId, await source(id), {
        refreshTimeoutMs: 150,
      }),
    ).rejects.toBeInstanceOf(RenewalTimeoutError);
    const after = await row(connectionId);
    expect(after.status).toBe("connected");
    expect(after.refreshTokenCiphertext).toEqual(before.refreshTokenCiphertext);
    expect(after.refreshLeaseUntil).toBeNull();

    // Once the provider answers in time, the next use renews normally.
    fake.options.oauth!.tokenDelayMs = undefined;
    await new Promise((r) => setTimeout(r, 700));
    const ok = await testToolSource(db, ownerId, { id });
    expect(ok.ok && ok.data.status).toBe("connected");
  });

  it("3 (Low, T6): the default time limit is below the lease", async () => {
    const mod = await import("@/lib/server/mcp/oauth/sign-in");
    expect(mod.REFRESH_TIMEOUT_MS).toBeLessThan(30_000);
  });

  it("4 (Low): an endless metadata response is cut off at the size cap, not read in full", async () => {
    fake = await startFakeMcpServer({ oauth: { endlessMetadata: true } });
    const started = Date.now();
    await expect(discoverResource(fake.url)).resolves.toBeNull();
    expect(Date.now() - started).toBeLessThan(4_000);
    await new Promise((r) => setTimeout(r, 50));
    expect(fake.oauth.endlessBytes).toBeLessThan(1024 * 1024);
  });
});
