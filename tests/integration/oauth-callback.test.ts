import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/server/db/client";
import {
  oauthConnections,
  oauthPendingSignIns,
  toolSources,
} from "@/lib/server/db/schema";
import { createPersona } from "@/lib/server/repos/personas";
import {
  completeOAuthSignIn,
  listToolSourcesWithTools,
  testToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { completeConsent, seedUser } from "./helpers";
import { addOAuthSource, signIn, startSignIn } from "./oauth-helpers";

/**
 * 010 US1, FR-001, FR-004, FR-005, FR-007, SC-004; threat-model T1 (forged callback),
 * T2 (code replay), T3 (`iss` mismatch). Every refused callback stores no tokens.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
// Many sign-ins from one owner in this file; the limit itself is tested in oauth-rate-limit.
process.env.RATE_LIMIT_OAUTH_SIGN_IN_PER_HOUR = "100";

describe("OAuth sign-in and callback (US1)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
    fake = await startFakeMcpServer({ oauth: {} });
  });
  afterAll(() => fake.close());

  const tokensStored = async () =>
    (
      await db
        .select()
        .from(oauthConnections)
        .where(eq(oauthConnections.ownerId, ownerId))
    ).filter((c) => c.accessTokenCiphertext);

  async function freshStart(sessionId = "session-1") {
    // Each case uses its own resource path, so sign-ins don't share a connection.
    const url = `${fake.url}`;
    await db
      .delete(oauthConnections)
      .where(eq(oauthConnections.ownerId, ownerId));
    const id = await addOAuthSource(db, ownerId, personaId, url);
    const start = await startSignIn(db, ownerId, id, sessionId);
    if (start.kind !== "redirect") throw new Error("expected a redirect");
    return { id, start, back: await completeConsent(start.url) };
  }

  it("detects that a server needs a sign-in (FR-001, R12)", async () => {
    const id = await addOAuthSource(db, ownerId, personaId, fake.url);
    const r = await testToolSource(db, ownerId, { id });
    expect(r.ok && r.data.status).toBe("needs_sign_in");
    const [row] = await db
      .select()
      .from(toolSources)
      .where(eq(toolSources.id, id));
    expect(row.authMethod).toBe("oauth");
  });

  it("happy path: encrypted tokens, connected, tools listed and all Off", async () => {
    await db
      .delete(oauthConnections)
      .where(eq(oauthConnections.ownerId, ownerId));
    const id = await addOAuthSource(db, ownerId, personaId, fake.url);
    const { result, start } = await signIn(db, ownerId, id);
    expect(result).toMatchObject({
      outcome: "connected",
      personaId,
      sourceId: id,
    });
    const url = new URL(start.kind === "redirect" ? start.url : "");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("resource")).toBe(fake.url);

    const [conn] = await tokensStored();
    expect(conn.status).toBe("connected");
    expect(conn.scopes).toBe("notes:read");
    // Ciphertext, never the token itself.
    expect(Buffer.from(conn.accessTokenCiphertext!).toString()).not.toMatch(
      /^at-/,
    );
    const [source] = (
      await listToolSourcesWithTools(db, ownerId, personaId)
    ).filter((s) => s.id === id);
    expect(source.status).toBe("connected");
    expect(source.oauth).toMatchObject({
      status: "connected",
      scopes: ["notes:read"],
    });
    expect(source.tools.map((t) => t.permission)).toEqual(["off", "off"]);
    // Tokens were requested for this MCP server (resource indicator, FR-006).
    expect(fake.oauth.tokenResources.at(-1)).toBe(fake.url);
  });

  it("refuses an unknown state (T1)", async () => {
    await freshStart();
    const r = await completeOAuthSignIn(db, ownerId, "session-1", {
      code: "code-x",
      state: "not-a-real-state",
    });
    expect(r.outcome).toBe("stale");
    expect(await tokensStored()).toEqual([]);
  });

  it("refuses an expired state (T1)", async () => {
    const { back } = await freshStart();
    await db
      .update(oauthPendingSignIns)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(oauthPendingSignIns.ownerId, ownerId));
    const r = await completeOAuthSignIn(db, ownerId, "session-1", back);
    expect(r.outcome).toBe("stale");
    expect(await tokensStored()).toEqual([]);
  });

  it("refuses another session's state, then the right session can still finish (T1)", async () => {
    const { back } = await freshStart("session-1");
    const wrong = await completeOAuthSignIn(db, ownerId, "session-2", back);
    expect(wrong.outcome).toBe("stale");
    expect(await tokensStored()).toEqual([]);
    const right = await completeOAuthSignIn(db, ownerId, "session-1", back);
    expect(right.outcome).toBe("connected");
  });

  it("another owner can't use the state either (T1)", async () => {
    const { back } = await freshStart();
    const stranger = await seedUser("Stranger");
    const r = await completeOAuthSignIn(db, stranger, "session-1", back);
    expect(r.outcome).toBe("stale");
    expect(await tokensStored()).toEqual([]);
  });

  it("a reused state or replayed code is stale (T2)", async () => {
    const { back } = await freshStart();
    expect(
      (await completeOAuthSignIn(db, ownerId, "session-1", back)).outcome,
    ).toBe("connected");
    const before = fake.oauth.issued;
    expect(
      (await completeOAuthSignIn(db, ownerId, "session-1", back)).outcome,
    ).toBe("stale");
    expect(fake.oauth.issued).toBe(before);
  });

  it("an `iss` that isn't the pending issuer is refused (T3)", async () => {
    const { back } = await freshStart();
    const r = await completeOAuthSignIn(db, ownerId, "session-1", {
      ...back,
      iss: "https://accounts.big-provider.example",
    });
    expect(r.outcome).toBe("refused");
    expect(await tokensStored()).toEqual([]);
  });

  it("a denied consent stores nothing (US1 scenario 4)", async () => {
    fake.options.oauth!.consent = "deny";
    try {
      const { back } = await freshStart();
      expect(back.error).toBe("access_denied");
      const r = await completeOAuthSignIn(db, ownerId, "session-1", back);
      expect(r.outcome).toBe("denied");
      expect(await tokensStored()).toEqual([]);
    } finally {
      fake.options.oauth!.consent = "approve";
    }
  });

  it("a failed code exchange stores nothing, and the state can't be retried (spec edge case)", async () => {
    const { back } = await freshStart();
    fake.options.oauth!.tokenStatus = 500;
    try {
      const r = await completeOAuthSignIn(db, ownerId, "session-1", back);
      expect(r.outcome).toBe("failed");
      expect(await tokensStored()).toEqual([]);
    } finally {
      fake.options.oauth!.tokenStatus = undefined;
    }
    const retry = await completeOAuthSignIn(db, ownerId, "session-1", back);
    expect(retry.outcome).toBe("stale");
    const [pending] = await db
      .select()
      .from(oauthPendingSignIns)
      .where(
        and(
          eq(oauthPendingSignIns.ownerId, ownerId),
          eq(oauthPendingSignIns.issuer, `${fake.origin}/as`),
        ),
      );
    expect(pending?.usedAt).toBeTruthy();
  });

  it("starting again deletes the earlier unused sign-in (second tab is stale)", async () => {
    const id = await addOAuthSource(db, ownerId, personaId, fake.url);
    await db
      .delete(oauthConnections)
      .where(eq(oauthConnections.ownerId, ownerId));
    const first = await startSignIn(db, ownerId, id);
    const second = await startSignIn(db, ownerId, id);
    if (first.kind !== "redirect" || second.kind !== "redirect")
      throw new Error("expected redirects");
    const firstBack = await completeConsent(first.url);
    expect(
      (await completeOAuthSignIn(db, ownerId, "session-1", firstBack)).outcome,
    ).toBe("stale");
    const secondBack = await completeConsent(second.url);
    expect(
      (await completeOAuthSignIn(db, ownerId, "session-1", secondBack)).outcome,
    ).toBe("connected");
  });
});

describe("callback route (contracts/oauth-flow.md)", () => {
  it("redirects with fixed outcomes and no-store, no-referrer headers", async () => {
    vi.resetModules();
    vi.doMock("@/lib/server/require-owner", () => ({
      getOwnerSession: async () => ({
        owner: { ownerId: "owner-x", name: "O", email: "o@example.test" },
        sessionId: "s",
      }),
    }));
    vi.doMock("@/lib/server/tool-service", () => ({
      completeOAuthSignIn: async () => ({
        outcome: "denied",
        personaId: "p1",
        sourceId: "s1",
      }),
    }));
    const { GET } = await import("@/app/api/tools/oauth/callback/route");
    const res = await GET(
      new Request(
        "http://localhost:3000/api/tools/oauth/callback?error=access_denied&error_description=%3Cscript%3Ebad&state=x",
      ),
    );
    expect(res.status).toBe(303);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    const location = res.headers.get("location")!;
    expect(location).toBe(
      "http://localhost:3000/personas/p1/edit?tab=tools&oauth=denied&source=s1",
    );
    expect(location).not.toMatch(/script|bad/);
    expect(await res.text()).toBe("");
    vi.doUnmock("@/lib/server/require-owner");
    vi.doUnmock("@/lib/server/tool-service");
  });

  it("without the owner's session, goes to sign-in and stores nothing", async () => {
    vi.resetModules();
    const completed = vi.fn();
    vi.doMock("@/lib/server/require-owner", () => ({
      getOwnerSession: async () => null,
    }));
    vi.doMock("@/lib/server/tool-service", () => ({
      completeOAuthSignIn: completed,
    }));
    const { GET } = await import("@/app/api/tools/oauth/callback/route");
    const res = await GET(
      new Request(
        "http://localhost:3000/api/tools/oauth/callback?code=c&state=s",
      ),
    );
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("http://localhost:3000/sign-in");
    expect(completed).not.toHaveBeenCalled();
    vi.doUnmock("@/lib/server/require-owner");
    vi.doUnmock("@/lib/server/tool-service");
  });
});
