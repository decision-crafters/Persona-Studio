import { randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { oauthConnections, toolSources } from "@/lib/server/db/schema";
import { createPersona } from "@/lib/server/repos/personas";
import {
  addToolSource,
  listToolSourcesWithTools,
  removeToolSource,
  setToolSourceAuthMethod,
  testToolSource,
  updateToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";

/**
 * 010 FR-001a / threat-model T10: each tool source uses exactly one way to
 * authenticate. The database refuses both; switching deletes the old credential;
 * switching away from a shared sign-in releases it only when no other source uses it.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

describe("one auth method per tool source (FR-001a, T10)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaA: string;
  let personaB: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaA = (await createPersona(db, ownerId, { name: "Wren" })).id;
    personaB = (await createPersona(db, ownerId, { name: "Arlo" })).id;
    fake = await startFakeMcpServer({ requireAuth: "Bearer header-secret" });
  });
  afterAll(() => fake.close());

  const source = async (id: string) =>
    (await db.select().from(toolSources).where(eq(toolSources.id, id)))[0];

  async function addHeaderSource(personaId = personaA) {
    const r = await addToolSource(db, ownerId, {
      personaId,
      name: "Fake notes",
      url: fake.url,
      transport: "http",
      authHeaderName: "Authorization",
      authHeaderValue: "Bearer header-secret",
    });
    if (!r.ok) throw new Error(r.error.message);
    return r.data.id;
  }

  async function connection() {
    const id = randomUUID();
    await db.insert(oauthConnections).values({
      id,
      ownerId,
      resourceUrl: `${fake.origin}/mcp-${id}`,
      issuer: `${fake.origin}/as`,
      providerName: "Fake Auth",
    });
    return id;
  }

  async function attach(sourceId: string, connectionId: string) {
    const r = await setToolSourceAuthMethod(db, ownerId, {
      toolSourceId: sourceId,
      method: "oauth",
    });
    expect(r.ok).toBe(true);
    await db
      .update(toolSources)
      .set({ oauthConnectionId: connectionId })
      .where(eq(toolSources.id, sourceId));
  }

  const connectionExists = async (id: string) =>
    (
      await db
        .select({ id: oauthConnections.id })
        .from(oauthConnections)
        .where(eq(oauthConnections.id, id))
    ).length === 1;

  it("a new source with a header token is 'header'; without one it is 'none'", async () => {
    const withHeader = await addHeaderSource();
    expect((await source(withHeader)).authMethod).toBe("header");
    const r = await addToolSource(db, ownerId, {
      personaId: personaA,
      name: "Plain",
      url: fake.url,
      transport: "http",
    });
    if (!r.ok) throw new Error(r.error.message);
    expect((await source(r.data.id)).authMethod).toBe("none");
  });

  it("the database refuses a source with both a header token and OAuth", async () => {
    const id = await addHeaderSource();
    await expect(
      db
        .update(toolSources)
        .set({ authMethod: "oauth" })
        .where(eq(toolSources.id, id)),
    ).rejects.toThrow();
    const conn = await connection();
    await expect(
      db
        .update(toolSources)
        .set({ oauthConnectionId: conn })
        .where(eq(toolSources.id, id)),
    ).rejects.toThrow();
  });

  it("switching header → OAuth deletes the header token", async () => {
    const id = await addHeaderSource();
    const r = await setToolSourceAuthMethod(db, ownerId, {
      toolSourceId: id,
      method: "oauth",
    });
    expect(r.ok && r.data.source).toMatchObject({
      authMethod: "oauth",
      hasAuthHeader: false,
      status: "untested",
    });
    const row = await source(id);
    expect(row.authHeaderName).toBeNull();
    expect(row.authHeaderCiphertext).toBeNull();
  });

  it("switching OAuth → header detaches the sign-in, and only the last user releases it", async () => {
    const conn = await connection();
    const a = await addHeaderSource(personaA);
    const b = await addHeaderSource(personaB);
    await attach(a, conn);
    await attach(b, conn);

    const listed = await listToolSourcesWithTools(db, ownerId, personaA);
    const dto = listed.find((s) => s.id === a)!;
    expect(dto.oauth?.personas.map((p) => p.name).sort()).toEqual([
      "Arlo",
      "Wren",
    ]);

    const r = await setToolSourceAuthMethod(db, ownerId, {
      toolSourceId: a,
      method: "header",
      header: { name: "Authorization", value: "Bearer header-secret" },
    });
    expect(r.ok).toBe(true);
    expect((await source(a)).oauthConnectionId).toBeNull();
    expect(await connectionExists(conn)).toBe(true); // B still uses it

    await setToolSourceAuthMethod(db, ownerId, {
      toolSourceId: b,
      method: "none",
    });
    expect(await connectionExists(conn)).toBe(false);
  });

  it("setting a header token on an OAuth source switches it to header (updateToolSource)", async () => {
    const conn = await connection();
    const id = await addHeaderSource();
    await attach(id, conn);
    const r = await updateToolSource(db, ownerId, {
      id,
      patch: { authHeaderName: "Authorization", authHeaderValue: "Bearer x" },
    });
    expect(r.ok).toBe(true);
    const row = await source(id);
    expect(row.authMethod).toBe("header");
    expect(row.oauthConnectionId).toBeNull();
    expect(await connectionExists(conn)).toBe(false);
  });

  it("clearing the header token leaves the source with no auth", async () => {
    const id = await addHeaderSource();
    await updateToolSource(db, ownerId, {
      id,
      patch: { authHeaderValue: null },
    });
    expect((await source(id)).authMethod).toBe("none");
  });

  it("removing the last source using a sign-in releases it", async () => {
    const conn = await connection();
    const id = await addHeaderSource();
    await attach(id, conn);
    expect((await removeToolSource(db, ownerId, { id })).ok).toBe(true);
    expect(await connectionExists(conn)).toBe(false);
  });

  it("requests carry exactly the chosen credential, never both", async () => {
    const headerId = await addHeaderSource();
    fake.authorizations.length = 0;
    await testToolSource(db, ownerId, { id: headerId });
    expect(fake.authorizations.length).toBeGreaterThan(0);
    expect(new Set(fake.authorizations)).toEqual(
      new Set(["Bearer header-secret"]),
    );

    const oauthId = await addHeaderSource();
    await setToolSourceAuthMethod(db, ownerId, {
      toolSourceId: oauthId,
      method: "oauth",
    });
    fake.authorizations.length = 0;
    await testToolSource(db, ownerId, { id: oauthId });
    // No sign-in yet (US1): the old header token is never sent.
    expect(fake.authorizations).not.toContain("Bearer header-secret");
  });

  it("refuses an unknown method or a header without a value", async () => {
    const id = await addHeaderSource();
    const bad = await setToolSourceAuthMethod(db, ownerId, {
      toolSourceId: id,
      method: "header",
    });
    expect(bad.ok).toBe(false);
    const other = await setToolSourceAuthMethod(db, ownerId, {
      toolSourceId: id,
      method: "magic",
    });
    expect(other.ok).toBe(false);
  });

  it("another owner can't switch or see the source", async () => {
    const id = await addHeaderSource();
    const stranger = await seedUser("Stranger");
    const r = await setToolSourceAuthMethod(db, stranger, {
      toolSourceId: id,
      method: "none",
    });
    expect(r.ok).toBe(false);
    expect((await source(id)).authMethod).toBe("header");
  });
});
