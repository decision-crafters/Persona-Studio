import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { oauthClients, oauthConnections } from "@/lib/server/db/schema";
import { redirectUri } from "@/lib/server/mcp/oauth/app-origin";
import { findClient } from "@/lib/server/repos/oauth";
import { createPersona } from "@/lib/server/repos/personas";
import {
  completeOAuthSignIn,
  listToolSourcesWithTools,
  saveOAuthClient,
  startOAuthSignIn,
  testToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { completeConsent, seedUser } from "./helpers";
import { addOAuthSource } from "./oauth-helpers";

/**
 * 010 US4, FR-003: when the provider doesn't let the app register itself, the owner
 * enters a client ID (and secret) registered for this deployment's callback address.
 * The secret is stored encrypted and never returned.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.RATE_LIMIT_OAUTH_SIGN_IN_PER_HOUR = "100";
const SECRET = "manual-secret-0123456789";

describe("owner-entered client (US4)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  let sourceId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
    fake = await startFakeMcpServer({ oauth: { registration: false } });
    // The owner registered "Persona Studio" with the provider by hand.
    fake.oauth.clients.set("manual-client", {
      secret: SECRET,
      redirectUris: [redirectUri()],
    });
    sourceId = await addOAuthSource(db, ownerId, personaId, fake.url);
    await testToolSource(db, ownerId, { id: sourceId });
  });
  afterAll(() => fake.close());

  it("asks for a client and shows the exact callback address to register", async () => {
    const r = await startOAuthSignIn(db, ownerId, "session-1", {
      toolSourceId: sourceId,
    });
    expect(r.ok && r.data).toEqual({
      kind: "needs_client",
      redirectUri: "http://localhost:3000/api/tools/oauth/callback",
      provider: new URL(fake.origin).host,
    });
    expect(fake.requests.some((x) => x.startsWith("POST /as/register"))).toBe(
      false,
    );
  });

  it("refuses an empty client ID or a secret with a line break", async () => {
    for (const input of [
      { toolSourceId: sourceId, clientId: "  " },
      { toolSourceId: sourceId, clientId: "x", clientSecret: "a\nb" },
    ]) {
      const r = await saveOAuthClient(db, ownerId, "session-1", input);
      expect(r.ok).toBe(false);
    }
  });

  it("stores it encrypted, signs in with it, and never returns the secret", async () => {
    const r = await saveOAuthClient(db, ownerId, "session-1", {
      toolSourceId: sourceId,
      clientId: "manual-client",
      clientSecret: SECRET,
    });
    expect(r.ok && r.data.kind).toBe("redirect");
    if (!r.ok || r.data.kind !== "redirect") return;
    expect(JSON.stringify(r)).not.toContain(SECRET);
    expect(new URL(r.data.url).searchParams.get("client_id")).toBe(
      "manual-client",
    );

    const [row] = await db
      .select()
      .from(oauthClients)
      .where(eq(oauthClients.ownerId, ownerId));
    expect(row.registration).toBe("manual");
    expect(row.clientSecretCiphertext).not.toBeNull();
    expect(Buffer.from(row.clientSecretCiphertext!).toString()).not.toContain(
      SECRET,
    );

    const back = await completeConsent(r.data.url);
    const done = await completeOAuthSignIn(db, ownerId, "session-1", back);
    expect(done.outcome).toBe("connected");

    const sources = await listToolSourcesWithTools(db, ownerId, personaId);
    expect(sources[0].oauth).toMatchObject({
      status: "connected",
      hasClientSecret: true,
    });
    expect(JSON.stringify(sources)).not.toContain(SECRET);
  });

  it("a different callback address (another deployment) doesn't reuse the client", async () => {
    const issuer = `${fake.origin}/as`;
    expect(await findClient(db, ownerId, issuer, redirectUri())).not.toBeNull();
    const before = process.env.BETTER_AUTH_URL;
    process.env.BETTER_AUTH_URL = "https://preview-123.example.app";
    try {
      const other = await addOAuthSource(db, ownerId, personaId, fake.url);
      await db
        .delete(oauthConnections)
        .where(eq(oauthConnections.ownerId, ownerId));
      const r = await startOAuthSignIn(db, ownerId, "session-1", {
        toolSourceId: other,
      });
      expect(r.ok && r.data).toMatchObject({
        kind: "needs_client",
        redirectUri: "https://preview-123.example.app/api/tools/oauth/callback",
      });
    } finally {
      if (before === undefined) delete process.env.BETTER_AUTH_URL;
      else process.env.BETTER_AUTH_URL = before;
    }
  });
});
