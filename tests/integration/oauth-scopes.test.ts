import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { oauthConnections, oauthPendingSignIns } from "@/lib/server/db/schema";
import { redirectUri } from "@/lib/server/mcp/oauth/app-origin";
import { createPersona } from "@/lib/server/repos/personas";
import { saveOAuthClient, startOAuthSignIn } from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";
import { addOAuthSource } from "./oauth-helpers";

/**
 * 006 live check (L1): sign-in requested every scope the server listed, so Google Drive
 * got full `drive` access. Now the owner chooses: a server listing more than one scope
 * gets a choice first (the narrowest set suggested), and only the chosen scopes, all of
 * them listed by the server, are requested.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.RATE_LIMIT_OAUTH_SIGN_IN_PER_HOUR = "100";

const SCOPES = ["files", "files.readonly", "files.create"];
const scopeOf = (url: string) => new URL(url).searchParams.get("scope");

describe("choosing what a sign-in can access", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
    fake = await startFakeMcpServer({ oauth: { scopes: SCOPES } });
  });
  afterAll(() => fake.close());

  const fresh = async () => {
    await db
      .delete(oauthConnections)
      .where(eq(oauthConnections.ownerId, ownerId));
    return addOAuthSource(db, ownerId, personaId, fake.url);
  };
  const start = (toolSourceId: string, scopes?: string[]) =>
    startOAuthSignIn(db, ownerId, "session-1", {
      toolSourceId,
      ...(scopes ? { scopes } : {}),
    });
  const pending = async () =>
    db
      .select()
      .from(oauthPendingSignIns)
      .where(eq(oauthPendingSignIns.ownerId, ownerId));

  it("asks first, suggesting the narrowest scopes, and starts nothing", async () => {
    const id = await fresh();
    const before = (await pending()).length;
    const r = await start(id);
    expect(r.ok && r.data).toEqual({
      kind: "choose_scopes",
      advertised: SCOPES,
      suggested: ["files.readonly", "files.create"],
    });
    expect((await pending()).length).toBe(before);
    expect(fake.requests.some((x) => x.includes("/as/register"))).toBe(false);
  });

  it("requests exactly the chosen scopes", async () => {
    const id = await fresh();
    const r = await start(id, ["files.readonly", "files.create"]);
    expect(r.ok && r.data.kind).toBe("redirect");
    if (!r.ok || r.data.kind !== "redirect") return;
    expect(scopeOf(r.data.url)).toBe("files.readonly files.create");
  });

  it("refuses scopes the server doesn't list, and an empty choice", async () => {
    const id = await fresh();
    for (const scopes of [[], ["files.readonly", "admin"], ["x".repeat(201)]]) {
      const r = await start(id, scopes);
      expect(!r.ok && r.error.code).toBe("invalid_input");
    }
  });

  it("doesn't ask when the server lists one scope", async () => {
    const single = await startFakeMcpServer({
      oauth: { scopes: ["notes:read"] },
    });
    try {
      const id = await addOAuthSource(db, ownerId, personaId, single.url);
      const r = await start(id);
      expect(r.ok && r.data.kind).toBe("redirect");
      if (!r.ok || r.data.kind !== "redirect") return;
      expect(scopeOf(r.data.url)).toBe("notes:read");
    } finally {
      await single.close();
    }
  });

  it("keeps the chosen scopes through an owner-entered client", async () => {
    const manual = await startFakeMcpServer({
      oauth: { scopes: SCOPES, registration: false },
    });
    manual.oauth.clients.set("manual-client", {
      secret: "manual-secret-0123456789",
      redirectUris: [redirectUri()],
    });
    try {
      const id = await addOAuthSource(db, ownerId, personaId, manual.url);
      const asked = await start(id);
      expect(asked.ok && asked.data.kind).toBe("choose_scopes");
      const needs = await start(id, ["files.readonly"]);
      expect(needs.ok && needs.data.kind).toBe("needs_client");
      const r = await saveOAuthClient(db, ownerId, "session-1", {
        toolSourceId: id,
        clientId: "manual-client",
        clientSecret: "manual-secret-0123456789",
        scopes: ["files.readonly"],
      });
      expect(r.ok && r.data.kind).toBe("redirect");
      if (!r.ok || r.data.kind !== "redirect") return;
      expect(scopeOf(r.data.url)).toBe("files.readonly");
    } finally {
      await manual.close();
    }
  });
});
