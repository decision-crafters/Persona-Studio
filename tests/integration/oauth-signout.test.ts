import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { oauthConnections } from "@/lib/server/db/schema";
import { createObedientMockModel } from "@/lib/server/ai/mock-model";
import { createPersona } from "@/lib/server/repos/personas";
import {
  listToolSourcesWithTools,
  oauthSignOutImpact,
  setToolPermission,
  signOutOAuth,
  testToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer, type FakeOAuthOptions } from "../fake-mcp/server";
import { seedUser } from "./helpers";
import { askForTool } from "./oauth-chat-helpers";
import { addOAuthSource, connectedSource } from "./oauth-helpers";

/**
 * 010 US3, FR-012, FR-018, SC-006; threat-model T7: signing out names the personas it
 * disconnects, asks the provider to revoke (refresh token first), and deletes the tokens
 * whatever the provider answers. Every source that shared the sign-in is disconnected.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.EMBEDDING_MODEL = "none";
process.env.RATE_LIMIT_OAUTH_SIGN_IN_PER_HOUR = "100";

describe("sign out (US3, T7)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let wren: string;
  let arlo: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>> | undefined;
  const model = createObedientMockModel();

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    wren = (await createPersona(db, ownerId, { name: "Wren" })).id;
    arlo = (await createPersona(db, ownerId, { name: "Arlo" })).id;
  });
  afterEach(async () => {
    await fake?.close();
    fake = undefined;
    await db
      .delete(oauthConnections)
      .where(eq(oauthConnections.ownerId, ownerId));
  });

  async function shared(oauth: FakeOAuthOptions = {}) {
    fake = await startFakeMcpServer({ oauth });
    await connectedSource(db, ownerId, wren, fake.url);
    const b = await addOAuthSource(db, ownerId, arlo, fake.url);
    await testToolSource(db, ownerId, { id: b });
    const [conn] = await db
      .select()
      .from(oauthConnections)
      .where(eq(oauthConnections.ownerId, ownerId));
    return { fake, connectionId: conn.id };
  }
  /** Each case adds sources; pick the one that uses this sign-in. */
  const sourceUsing = async (personaId: string, connectionId: string) =>
    (await listToolSourcesWithTools(db, ownerId, personaId)).find(
      (s) => s.oauth?.connectionId === connectionId,
    )!;
  const connection = async (id: string) =>
    (
      await db
        .select()
        .from(oauthConnections)
        .where(eq(oauthConnections.id, id))
    )[0];

  it("names every persona that shares the sign-in before signing out", async () => {
    const { connectionId } = await shared();
    const r = await oauthSignOutImpact(db, ownerId, { connectionId });
    expect(r.ok && r.data.personas.map((p) => p.name).sort()).toEqual([
      "Arlo",
      "Wren",
    ]);
  });

  it("revokes the refresh token, then the access token, deletes both, and disconnects every persona", async () => {
    const { fake, connectionId } = await shared();
    const r = await signOutOAuth(db, ownerId, { connectionId });
    expect(r.ok && r.data.revoked).toBe("yes");
    expect(fake.oauth.revoked).toHaveLength(2);
    expect(fake.oauth.revoked[0]).toMatch(/^rt-/);
    expect(fake.oauth.revoked[1]).toMatch(/^at-/);
    const row = await connection(connectionId);
    expect(row.status).toBe("not_connected");
    expect(row.accessTokenCiphertext).toBeNull();
    expect(row.refreshTokenCiphertext).toBeNull();
    for (const p of [wren, arlo]) {
      const src = await sourceUsing(p, connectionId);
      expect(src.oauth?.status).toBe("not_connected");
    }
  });

  it("a reply after sign-out continues without the source and says to sign in", async () => {
    const { connectionId } = await shared();
    const src = await sourceUsing(wren, connectionId);
    await setToolPermission(db, ownerId, {
      toolId: src.tools.find((t) => t.name === "lookup_note")!.id,
      permission: "approval",
    });
    await signOutOAuth(db, ownerId, { connectionId });
    const { chunks, card } = await askForTool(db, ownerId, wren, model);
    expect(card).toBeUndefined();
    const banner = chunks.find((c) => c.type === "data-tool-source-error") as
      { data: { signIn?: boolean } } | undefined;
    expect(banner?.data.signIn).toBe(true);
  });

  it("no revocation offered: tokens are still deleted (not_offered)", async () => {
    const { connectionId } = await shared({ revocation: false });
    const r = await signOutOAuth(db, ownerId, { connectionId });
    expect(r.ok && r.data.revoked).toBe("not_offered");
    expect((await connection(connectionId)).accessTokenCiphertext).toBeNull();
  });

  it("revocation fails: tokens are still deleted (failed)", async () => {
    const { connectionId } = await shared({ revokeStatus: 500 });
    const r = await signOutOAuth(db, ownerId, { connectionId });
    expect(r.ok && r.data.revoked).toBe("failed");
    const row = await connection(connectionId);
    expect(row.accessTokenCiphertext).toBeNull();
    expect(row.refreshTokenCiphertext).toBeNull();
  });

  it("another owner can neither see nor sign out of the sign-in", async () => {
    const { fake, connectionId } = await shared();
    const stranger = await seedUser("Stranger");
    expect((await oauthSignOutImpact(db, stranger, { connectionId })).ok).toBe(
      false,
    );
    expect((await signOutOAuth(db, stranger, { connectionId })).ok).toBe(false);
    expect(fake.oauth.revoked).toEqual([]);
    expect((await connection(connectionId)).status).toBe("connected");
  });
});
