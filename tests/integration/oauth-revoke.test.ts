import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { oauthConnections } from "@/lib/server/db/schema";
import { createPersona } from "@/lib/server/repos/personas";
import { deletePersona } from "@/lib/server/persona-delete";
import {
  removeToolSource,
  setToolSourceAuthMethod,
  testToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer, type FakeOAuthOptions } from "../fake-mcp/server";
import { seedUser } from "./helpers";
import { addOAuthSource, connectedSource } from "./oauth-helpers";

/**
 * 010 FR-012, SC-006; threat-model T7 (part shipped with US1, T035–T037): when the last
 * source using a sign-in is removed or switched away, the provider is asked to revoke
 * the tokens (refresh first), and the tokens are deleted whatever it answers.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.RATE_LIMIT_OAUTH_SIGN_IN_PER_HOUR = "100";

describe("revocation when a sign-in is released (T7)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let wren: string;
  let arlo: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>> | undefined;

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

  async function setup(oauth: FakeOAuthOptions = {}) {
    fake = await startFakeMcpServer({ oauth });
    return fake;
  }
  const connections = () =>
    db
      .select()
      .from(oauthConnections)
      .where(eq(oauthConnections.ownerId, ownerId));

  it("removing the last source revokes the refresh token, then the access token, and deletes them", async () => {
    const f = await setup();
    const id = await connectedSource(db, ownerId, wren, f.url);
    const r = await removeToolSource(db, ownerId, { id });
    expect(r.ok && r.data.revoked).toBe("yes");
    expect(f.oauth.revoked).toHaveLength(2);
    expect(f.oauth.revoked[0]).toMatch(/^rt-/);
    expect(f.oauth.revoked[1]).toMatch(/^at-/);
    expect(await connections()).toEqual([]);
  });

  it("removing one of two sources keeps the sign-in, and revokes nothing", async () => {
    const f = await setup();
    const a = await connectedSource(db, ownerId, wren, f.url);
    // The second persona attaches to the same sign-in when tested (FR-018).
    const b = await addOAuthSource(db, ownerId, arlo, f.url);
    const tested = await testToolSource(db, ownerId, { id: b });
    expect(tested.ok && tested.data.status).toBe("connected");
    const r = await removeToolSource(db, ownerId, { id: a });
    expect(r.ok && r.data.revoked).toBeUndefined();
    expect(f.oauth.revoked).toEqual([]);
    expect(await connections()).toHaveLength(1);
  });

  it("switching the last source to a header token revokes and deletes the sign-in", async () => {
    const f = await setup();
    const id = await connectedSource(db, ownerId, wren, f.url);
    await setToolSourceAuthMethod(db, ownerId, {
      toolSourceId: id,
      method: "header",
      header: { name: "Authorization", value: "Bearer something-else" },
    });
    expect(f.oauth.revoked).toHaveLength(2);
    expect(await connections()).toEqual([]);
  });

  it("no revocation offered: tokens are still deleted (not_offered)", async () => {
    const f = await setup({ revocation: false });
    const id = await connectedSource(db, ownerId, wren, f.url);
    const r = await removeToolSource(db, ownerId, { id });
    expect(r.ok && r.data.revoked).toBe("not_offered");
    expect(await connections()).toEqual([]);
  });

  it("revocation fails: tokens are still deleted (failed)", async () => {
    const f = await setup({ revokeStatus: 500 });
    const id = await connectedSource(db, ownerId, wren, f.url);
    const r = await removeToolSource(db, ownerId, { id });
    expect(r.ok && r.data.revoked).toBe("failed");
    expect(await connections()).toEqual([]);
  });

  it("a redirect on the revocation endpoint is never followed (T4)", async () => {
    const f = await setup({ redirectOn: ["revoke"] });
    const id = await connectedSource(db, ownerId, wren, f.url);
    const r = await removeToolSource(db, ownerId, { id });
    expect(r.ok && r.data.revoked).toBe("failed");
    expect(await connections()).toEqual([]);
  });

  it("deleting a persona whose source was the last user revokes and deletes the sign-in", async () => {
    const f = await setup();
    const doomed = (await createPersona(db, ownerId, { name: "Doomed" })).id;
    await connectedSource(db, ownerId, doomed, f.url);
    expect(await deletePersona(db, ownerId, doomed)).toBe(true);
    expect(f.oauth.revoked).toHaveLength(2);
    expect(await connections()).toEqual([]);
  });
});
