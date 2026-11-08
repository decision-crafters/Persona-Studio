import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { getDb } from "@/lib/server/db/client";
import {
  oauthClients,
  oauthConnections,
  oauthPendingSignIns,
} from "@/lib/server/db/schema";
import { keyIdOf, secretKeyId } from "@/lib/server/crypto";
import { createPersona } from "@/lib/server/repos/personas";
import { rotateSecrets, SECRET_COLUMNS } from "@/lib/server/secrets-rotate";
import { testToolSource } from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";
import { addOAuthSource, connectedSource, startSignIn } from "./oauth-helpers";

/**
 * 010 FR-013 (009 K1, K3): OAuth access and refresh tokens and client secrets move to
 * the new key with `pnpm secrets:rotate`, sign-ins in progress are deleted, and the
 * source still connects afterwards with only the new key.
 */
const oldKey = randomBytes(32);
const newKey = randomBytes(32);

describe("key rotation covers OAuth secrets (FR-013)", () => {
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  beforeAll(async () => {
    fake = await startFakeMcpServer({ oauth: {} });
  });
  afterAll(() => fake.close());
  afterEach(() => vi.unstubAllEnvs());

  it("every encrypted column in the schema is rotated (or is a short-lived pending value)", () => {
    const schema = readFileSync("lib/server/db/schema.ts", "utf8");
    const columns = [...schema.matchAll(/bytea\("(\w+_ciphertext)"\)/g)].map(
      (m) => m[1],
    );
    const rotated = SECRET_COLUMNS.map((c) => c.label.split(".")[1]);
    for (const c of columns)
      if (c !== "code_verifier_ciphertext") expect(rotated).toContain(c);
  });

  it("re-encrypts tokens and the client secret, deletes pending sign-ins, and still connects", async () => {
    vi.stubEnv("APP_ENCRYPTION_KEY", oldKey.toString("base64"));
    vi.stubEnv("RATE_LIMIT_OAUTH_SIGN_IN_PER_HOUR", "100");
    const db = await getDb();
    const ownerId = await seedUser();
    const personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
    const sourceId = await connectedSource(db, ownerId, personaId, fake.url);
    // A second source with a sign-in still in progress.
    const other = await addOAuthSource(
      db,
      ownerId,
      personaId,
      `${fake.origin}/other`,
    );
    await startSignIn(db, ownerId, other);

    const result = await rotateSecrets(db, {
      env: {
        APP_ENCRYPTION_KEY: newKey.toString("base64"),
        APP_ENCRYPTION_KEY_PREVIOUS: oldKey.toString("base64"),
      },
    });
    expect(result).toMatchObject({ failed: 0, remainingOnPrevious: 0 });
    expect(result.rotated).toBeGreaterThanOrEqual(3);

    const newId = keyIdOf(newKey).toString("hex");
    const [conn] = await db
      .select()
      .from(oauthConnections)
      .where(eq(oauthConnections.ownerId, ownerId));
    expect(secretKeyId(conn.accessTokenCiphertext!)).toBe(newId);
    expect(secretKeyId(conn.refreshTokenCiphertext!)).toBe(newId);
    const [client] = await db
      .select()
      .from(oauthClients)
      .where(eq(oauthClients.ownerId, ownerId));
    expect(secretKeyId(client.clientSecretCiphertext!)).toBe(newId);
    expect(
      await db
        .select()
        .from(oauthPendingSignIns)
        .where(eq(oauthPendingSignIns.ownerId, ownerId)),
    ).toEqual([]);

    // Only the new key now: the sign-in still works.
    vi.stubEnv("APP_ENCRYPTION_KEY", newKey.toString("base64"));
    const r = await testToolSource(db, ownerId, { id: sourceId });
    expect(r.ok && r.data.status).toBe("connected");
  });
});
