import { randomBytes, randomUUID } from "node:crypto";
import { eq, isNotNull } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { toolSources } from "@/lib/server/db/schema";
import { decryptSecret, encryptSecret, secretKeyId } from "@/lib/server/crypto";
import { createPersona } from "@/lib/server/repos/personas";
import { rotateSecrets } from "@/lib/server/secrets-rotate";
import { seedUser } from "./helpers";

/**
 * 009 T054 / threat-model K3 (FR-015, SC-007), per contracts/key-rotation.md: every
 * stored secret moves to the new key, an interrupted run finishes on rerun with nothing
 * lost, a second run changes nothing, and the old key alone reads nothing.
 */
const oldKey = randomBytes(32);
const newKey = randomBytes(32);
const env = {
  APP_ENCRYPTION_KEY: newKey.toString("base64"),
  APP_ENCRYPTION_KEY_PREVIOUS: oldKey.toString("base64"),
};

async function seedSecrets(n: number) {
  const db = await getDb();
  const ownerId = await seedUser();
  const persona = await createPersona(db, ownerId, { name: "Keys" });
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const id = randomUUID();
    ids.push(id);
    await db.insert(toolSources).values({
      id,
      ownerId,
      personaId: persona.id,
      name: `S${i}`,
      url: "https://mcp.example/mcp",
      authHeaderName: "Authorization",
      authHeaderCiphertext: encryptSecret(`Bearer secret-${i}`, oldKey),
      authMethod: "header", // 010 FR-001a: one auth method per source
    });
  }
  return { db, ids };
}

async function stored(db: Awaited<ReturnType<typeof getDb>>, ids: string[]) {
  const rows = await db
    .select()
    .from(toolSources)
    .where(isNotNull(toolSources.authHeaderCiphertext));
  return rows.filter((r) => ids.includes(r.id));
}

describe("pnpm secrets:rotate (K3)", () => {
  it("rotates every secret, resumes after an interruption, and is idempotent", async () => {
    const { db, ids } = await seedSecrets(5);

    const dry = await rotateSecrets(db, { env, dryRun: true });
    expect(dry).toMatchObject({ rotated: 0, wouldRotate: 5, failed: 0 });

    // Interrupted after 2 rows: everything is still readable with one of the two keys.
    const first = await rotateSecrets(db, { env, limit: 2 });
    expect(first.rotated).toBe(2);
    for (const r of await stored(db, ids))
      expect(
        decryptSecret(r.authHeaderCiphertext!, {
          current: newKey,
          previous: oldKey,
        }),
      ).toMatch(/^Bearer secret-\d$/);

    const rest = await rotateSecrets(db, { env });
    expect(rest).toMatchObject({
      rotated: 3,
      failed: 0,
      remainingOnPrevious: 0,
    });
    const again = await rotateSecrets(db, { env });
    expect(again).toMatchObject({
      rotated: 0,
      failed: 0,
      remainingOnPrevious: 0,
    });

    const rows = await stored(db, ids);
    expect(rows).toHaveLength(5);
    for (const r of rows) {
      const p = r.authHeaderCiphertext!;
      expect(secretKeyId(p)).not.toBe("v1");
      expect(decryptSecret(p, { current: newKey })).toMatch(
        /^Bearer secret-\d$/,
      );
      expect(() => decryptSecret(p, { current: oldKey })).toThrow();
    }
  });

  it("reports a row neither key can read, leaves it unchanged, and fails", async () => {
    const { db, ids } = await seedSecrets(1);
    const stray = encryptSecret("Bearer stray", randomBytes(32));
    await db
      .update(toolSources)
      .set({ authHeaderCiphertext: stray })
      .where(eq(toolSources.id, ids[0]));
    const r = await rotateSecrets(db, { env });
    expect(r.failed).toBeGreaterThanOrEqual(1);
    expect(r.failedIds).toContain(ids[0]);
    const [row] = await stored(db, ids);
    expect(Buffer.from(row.authHeaderCiphertext!).equals(stray)).toBe(true);
  });

  it("refuses to start without two valid, different keys", async () => {
    const db = await getDb();
    for (const bad of [
      { APP_ENCRYPTION_KEY: newKey.toString("base64") },
      { ...env, APP_ENCRYPTION_KEY_PREVIOUS: env.APP_ENCRYPTION_KEY },
      { ...env, APP_ENCRYPTION_KEY: "short" },
    ])
      await expect(rotateSecrets(db, { env: bad })).rejects.toThrow(
        /APP_ENCRYPTION_KEY/,
      );
  });
});
