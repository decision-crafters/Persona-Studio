import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { oauthClients, oauthConnections } from "@/lib/server/db/schema";
import { redirectUri } from "@/lib/server/mcp/oauth/app-origin";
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
 * 010 follow-up (owner, 2026-11-19): a deployment can hold one OAuth client for a sign-in
 * server that doesn't let apps register themselves (Google, for example), in
 * TOOL_OAUTH_CLIENT_ISSUER / _ID / _SECRET. Sign-in then needs no client form. Nothing
 * provider-specific is in code (Q12): the client applies only to the configured issuer.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.RATE_LIMIT_OAUTH_SIGN_IN_PER_HOUR = "100";
const SECRET = "deployment-secret-0123456789";
const KEYS = [
  "TOOL_OAUTH_CLIENT_ISSUER",
  "TOOL_OAUTH_CLIENT_ID",
  "TOOL_OAUTH_CLIENT_SECRET",
] as const;

describe("deployment OAuth client", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  let sourceId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  const issuer = () => `${fake.origin}/as`;
  const setEnv = (v: Partial<Record<(typeof KEYS)[number], string>>) => {
    for (const k of KEYS) delete process.env[k];
    Object.assign(process.env, v);
  };
  const reset = async () => {
    await db
      .delete(oauthConnections)
      .where(eq(oauthConnections.ownerId, ownerId));
    await db.delete(oauthClients).where(eq(oauthClients.ownerId, ownerId));
  };

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Ash" })).id;
    fake = await startFakeMcpServer({ oauth: { registration: false } });
    for (const id of ["deploy-client", "deploy-client-2", "owner-client"])
      fake.oauth.clients.set(id, {
        secret: SECRET,
        redirectUris: [redirectUri()],
      });
    sourceId = await addOAuthSource(db, ownerId, personaId, fake.url);
    await testToolSource(db, ownerId, { id: sourceId });
  });
  afterEach(() => setEnv({}));
  afterAll(() => fake.close());

  it("signs in with the deployment's client: no client form, no registration", async () => {
    await reset();
    setEnv({
      TOOL_OAUTH_CLIENT_ISSUER: issuer(),
      TOOL_OAUTH_CLIENT_ID: "deploy-client",
      TOOL_OAUTH_CLIENT_SECRET: SECRET,
    });
    const r = await startOAuthSignIn(db, ownerId, "session-1", {
      toolSourceId: sourceId,
    });
    expect(r.ok && r.data.kind).toBe("redirect");
    if (!r.ok || r.data.kind !== "redirect") return;
    expect(new URL(r.data.url).searchParams.get("client_id")).toBe(
      "deploy-client",
    );
    expect(JSON.stringify(r)).not.toContain(SECRET);
    expect(fake.requests.some((x) => x.startsWith("POST /as/register"))).toBe(
      false,
    );
    const [row] = await db
      .select()
      .from(oauthClients)
      .where(eq(oauthClients.ownerId, ownerId));
    expect(row.clientId).toBe("deploy-client");
    expect(Buffer.from(row.clientSecretCiphertext!).toString()).not.toContain(
      SECRET,
    );

    const back = await completeConsent(r.data.url);
    const done = await completeOAuthSignIn(db, ownerId, "session-1", back);
    expect(done.outcome).toBe("connected");
    const sources = await listToolSourcesWithTools(db, ownerId, personaId);
    expect(sources[0].oauth).toMatchObject({ status: "connected" });
    expect(JSON.stringify(sources)).not.toContain(SECRET);
  });

  it("issuer matching ignores a trailing slash", async () => {
    await reset();
    setEnv({
      TOOL_OAUTH_CLIENT_ISSUER: `${issuer()}/`,
      TOOL_OAUTH_CLIENT_ID: "deploy-client",
      TOOL_OAUTH_CLIENT_SECRET: SECRET,
    });
    const r = await startOAuthSignIn(db, ownerId, "session-1", {
      toolSourceId: sourceId,
    });
    expect(r.ok && r.data.kind).toBe("redirect");
  });

  it("doesn't apply to another sign-in server, or when half configured", async () => {
    for (const env of [
      {
        TOOL_OAUTH_CLIENT_ISSUER: "https://accounts.example.com",
        TOOL_OAUTH_CLIENT_ID: "deploy-client",
        TOOL_OAUTH_CLIENT_SECRET: SECRET,
      },
      { TOOL_OAUTH_CLIENT_ISSUER: issuer(), TOOL_OAUTH_CLIENT_SECRET: SECRET },
      { TOOL_OAUTH_CLIENT_ID: "deploy-client" },
    ]) {
      await reset();
      setEnv(env);
      const r = await startOAuthSignIn(db, ownerId, "session-1", {
        toolSourceId: sourceId,
      });
      expect(r.ok && r.data.kind).toBe("needs_client");
    }
  });

  it("replaces a stored client for that issuer when the deployment's client changes", async () => {
    await reset();
    // The owner had entered a client by hand before the deployment had one.
    const manual = await saveOAuthClient(db, ownerId, "session-1", {
      toolSourceId: sourceId,
      clientId: "owner-client",
      clientSecret: SECRET,
    });
    expect(manual.ok).toBe(true);
    setEnv({
      TOOL_OAUTH_CLIENT_ISSUER: issuer(),
      TOOL_OAUTH_CLIENT_ID: "deploy-client-2",
      TOOL_OAUTH_CLIENT_SECRET: SECRET,
    });
    const r = await startOAuthSignIn(db, ownerId, "session-1", {
      toolSourceId: sourceId,
    });
    expect(r.ok && r.data.kind).toBe("redirect");
    if (!r.ok || r.data.kind !== "redirect") return;
    expect(new URL(r.data.url).searchParams.get("client_id")).toBe(
      "deploy-client-2",
    );
    const rows = await db
      .select()
      .from(oauthClients)
      .where(eq(oauthClients.ownerId, ownerId));
    expect(rows).toHaveLength(1);
    expect(rows[0].clientId).toBe("deploy-client-2");
  });
});
