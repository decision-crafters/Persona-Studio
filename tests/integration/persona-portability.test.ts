import { randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { encryptSecret } from "@/lib/server/crypto";
import {
  memoryItems,
  oauthClients,
  oauthConnections,
  personaVersions,
  toolSources,
} from "@/lib/server/db/schema";
import {
  deletePersonaConfirmed,
  exportPersona,
  importPersona,
  listPersonaVersions,
  previewImport,
} from "@/lib/server/persona-service";
import {
  createPersona,
  getPersona,
  updatePersona,
} from "@/lib/server/repos/personas";
import { seedUser } from "./helpers";

/**
 * 001 US5 (R5): export (FR-006, FR-025; 010 debrief F6), import (owner decisions
 * 2026-11-08: memories and tool sources never imported), confirmed hard delete (FR-002,
 * T118) and the versions list (FR-005, T121).
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

const HEADER_SECRET = "Bearer header-secret-0123456789";
const ACCESS_TOKEN = "at-oauth-access-0123456789";
const REFRESH_TOKEN = "rt-oauth-refresh-0123456789";
const CLIENT_SECRET = "client-secret-0123456789";

describe("persona portability (R5)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let wren: string;

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    wren = (
      await createPersona(db, ownerId, {
        name: "Wren",
        identity: "Harbor archivist",
        values: ["Accuracy"],
      })
    ).id;
    // Credentials of every kind the persona can hold (FR-025, 010 FR-014).
    const clientId = randomUUID();
    await db.insert(oauthClients).values({
      id: clientId,
      ownerId,
      issuer: "https://auth.example.test",
      redirectUri: "http://localhost:3000/api/tools/oauth/callback",
      clientId: "client-1",
      clientSecretCiphertext: encryptSecret(CLIENT_SECRET),
      registration: "manual",
      serverInfo: {
        issuer: "https://auth.example.test",
        authorizationServerUrl: "https://auth.example.test/",
        tokenEndpoint: "https://auth.example.test/token",
        authorizationEndpoint: "https://auth.example.test/authorize",
      },
    });
    const connId = randomUUID();
    await db.insert(oauthConnections).values({
      id: connId,
      ownerId,
      resourceUrl: "https://mcp.example.test/mcp",
      issuer: "https://auth.example.test",
      oauthClientId: clientId,
      providerName: "auth.example.test",
      accessTokenCiphertext: encryptSecret(ACCESS_TOKEN),
      refreshTokenCiphertext: encryptSecret(REFRESH_TOKEN),
      status: "connected",
    });
    await db.insert(toolSources).values([
      {
        id: randomUUID(),
        ownerId,
        personaId: wren,
        name: "Header notes",
        url: "https://notes.example.test/mcp",
        authHeaderName: "Authorization",
        authHeaderCiphertext: encryptSecret(HEADER_SECRET),
        authMethod: "header",
      },
      {
        id: randomUUID(),
        ownerId,
        personaId: wren,
        name: "OAuth notes",
        url: "https://mcp.example.test/mcp",
        authMethod: "oauth",
        oauthConnectionId: connId,
      },
    ]);
    const memory = (
      status: "proposed" | "accepted" | "rejected" | "deleted",
      text: string,
    ) => ({
      id: randomUUID(),
      ownerId,
      personaId: wren,
      proposedText: text,
      text: status === "proposed" ? null : text,
      status,
      decidedAt: status === "proposed" ? null : new Date(),
    });
    await db
      .insert(memoryItems)
      .values([
        memory("accepted", "Prefers tide tables to prose."),
        memory("proposed", "PROPOSED-should-not-export"),
        memory("rejected", "REJECTED-should-not-export"),
        memory("deleted", "DELETED-should-not-export"),
      ]);
  });

  const exported = async (includeMemory: boolean) => {
    const r = await exportPersona(db, ownerId, { id: wren, includeMemory });
    if (!r.ok) throw new Error(r.error.message);
    return r.data;
  };

  it("exports identity only by default, with a safe file name", async () => {
    const { filename, json } = await exported(false);
    expect(filename).toBe("wren.persona.json");
    const file = JSON.parse(json);
    expect(file.persona).toMatchObject({
      name: "Wren",
      identity: "Harbor archivist",
      values: ["Accuracy"],
    });
    expect(file).not.toHaveProperty("memories");
  });

  it("never exports a credential, a tool source or any ciphertext (FR-025, 010 F6)", async () => {
    for (const includeMemory of [false, true]) {
      const { json } = await exported(includeMemory);
      for (const secret of [
        HEADER_SECRET,
        ACCESS_TOKEN,
        REFRESH_TOKEN,
        CLIENT_SECRET,
        "notes.example.test",
        "mcp.example.test",
      ])
        expect(json).not.toContain(secret);
      expect(json).not.toMatch(/ciphertext|token|secret|toolSources|oauth/i);
    }
  });

  it("with memory opted in, includes accepted memories only (C-12)", async () => {
    const file = JSON.parse((await exported(true)).json);
    expect(file.memories).toEqual(["Prefers tide tables to prose."]);
  });

  it("previews an import without storing anything", async () => {
    const before = (await db.select().from(personaVersions)).length;
    const r = previewImport({ text: (await exported(true)).json });
    expect(r.ok && r.data.ok).toBe(true);
    if (r.ok && r.data.ok)
      expect(r.data.unsupported.map((u) => u.field)).toEqual(["memories"]);
    expect((await db.select().from(personaVersions)).length).toBe(before);
  });

  it("imports as a new persona: version 1 from a file, no memories, no tools", async () => {
    const text = (await exported(true)).json.replace('"Wren"', '"Wren copy"');
    const r = await importPersona(db, ownerId, { text });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const persona = await getPersona(db, ownerId, r.data.id);
    expect(persona).toMatchObject({
      name: "Wren copy",
      identity: "Harbor archivist",
    });
    const [v1] = await db
      .select()
      .from(personaVersions)
      .where(eq(personaVersions.personaId, r.data.id));
    expect(v1.origin).toBe("import");
    expect(
      await db
        .select()
        .from(memoryItems)
        .where(eq(memoryItems.personaId, r.data.id)),
    ).toEqual([]);
    expect(
      await db
        .select()
        .from(toolSources)
        .where(eq(toolSources.personaId, r.data.id)),
    ).toEqual([]);
  });

  it("refuses an import that isn't a persona file", async () => {
    const r = await importPersona(db, ownerId, { text: '{"hello":1}' });
    expect(r.ok).toBe(false);
  });

  it("lists versions newest first with what changed (FR-005)", async () => {
    await updatePersona(db, ownerId, wren, { values: ["Accuracy", "Care"] });
    await updatePersona(db, ownerId, wren, { name: "Wren", warmth: 90 });
    const r = await listPersonaVersions(db, ownerId, { personaId: wren });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.map((v) => [v.version, v.changes])).toEqual([
      [3, ["Warmth"]],
      [2, ["Values"]],
      [1, ["Created"]],
    ]);
  });

  it("delete refuses a name that doesn't match exactly (T118)", async () => {
    for (const confirmName of ["wren", "Wre", "", "Ash"]) {
      const r = await deletePersonaConfirmed(db, ownerId, {
        id: wren,
        confirmName,
      });
      expect(r.ok).toBe(false);
    }
    expect(await getPersona(db, ownerId, wren)).not.toBeNull();
  });

  it("another owner can't export, list or delete the persona", async () => {
    const stranger = await seedUser("Stranger");
    expect((await exportPersona(db, stranger, { id: wren })).ok).toBe(false);
    expect(
      (await listPersonaVersions(db, stranger, { personaId: wren })).ok,
    ).toBe(false);
    expect(
      (
        await deletePersonaConfirmed(db, stranger, {
          id: wren,
          confirmName: "Wren",
        })
      ).ok,
    ).toBe(false);
  });

  it("delete with the exact name removes the persona and leaves the others (T118)", async () => {
    const ash = (await createPersona(db, ownerId, { name: "Ash" })).id;
    const r = await deletePersonaConfirmed(db, ownerId, {
      id: wren,
      confirmName: " Wren ",
    });
    expect(r.ok).toBe(true);
    expect(await getPersona(db, ownerId, wren)).toBeNull();
    for (const table of [memoryItems, toolSources, personaVersions])
      expect(
        await db.select().from(table).where(eq(table.personaId, wren)),
      ).toEqual([]);
    expect(await getPersona(db, ownerId, ash)).not.toBeNull();
    // The sign-in only Wren used is released (010).
    expect(
      await db
        .select()
        .from(oauthConnections)
        .where(eq(oauthConnections.ownerId, ownerId)),
    ).toEqual([]);
  });
});
