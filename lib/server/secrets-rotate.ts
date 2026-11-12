import { and, eq, isNotNull } from "drizzle-orm";
import {
  decryptSecret,
  encryptSecret,
  keyIdOf,
  keyring,
  secretKeyId,
  type Keyring,
} from "./crypto";
import type { AnyPgColumn, AnyPgTable } from "drizzle-orm/pg-core";
import type { Db } from "./db/client";
import {
  oauthClients,
  oauthConnections,
  oauthPendingSignIns,
  toolSources,
  personaSchedules,
} from "./db/schema";

/**
 * Moves every stored secret to the current encryption key (009 FR-015, threat-model K3,
 * contracts/key-rotation.md).
 *
 * Each row is re-encrypted on its own with a compare-and-set update, so stopping at any
 * point leaves every row readable with one of the two keys, and a rerun finishes the job
 * (rows already on the current key are skipped). Values are never logged or returned.
 */
export type RotateResult = {
  checked: number;
  rotated: number;
  wouldRotate: number;
  skipped: number;
  failed: number;
  failedIds: string[];
  remainingOnPrevious: number;
};

/** Both keys set, valid and different; throws a plain message otherwise. */
export function checkRotationKeys(
  env: Record<string, string | undefined> = process.env,
): Required<Keyring> {
  const ring = keyring(env);
  if (!ring.previous)
    throw new Error(
      "Set APP_ENCRYPTION_KEY_PREVIOUS to the old key and APP_ENCRYPTION_KEY to the new key",
    );
  if (ring.previous.equals(ring.current))
    throw new Error(
      "APP_ENCRYPTION_KEY and APP_ENCRYPTION_KEY_PREVIOUS must be different keys",
    );
  return { current: ring.current, previous: ring.previous };
}

type SecretColumn = {
  label: string;
  /** The column's property name in the Drizzle table (for `.set()`). */
  key: string;
  table: AnyPgTable;
  id: AnyPgColumn;
  column: AnyPgColumn;
};

/**
 * Every encrypted column (009 K1–K3, 010 FR-013). A new secret column must be added
 * here; `secrets-rotate.test.ts` checks each one.
 */
export const SECRET_COLUMNS: SecretColumn[] = [
  {
    label: "tool_sources.auth_header_ciphertext",
    key: "authHeaderCiphertext",
    table: toolSources,
    id: toolSources.id,
    column: toolSources.authHeaderCiphertext,
  },
  {
    label: "oauth_connections.access_token_ciphertext",
    key: "accessTokenCiphertext",
    table: oauthConnections,
    id: oauthConnections.id,
    column: oauthConnections.accessTokenCiphertext,
  },
  {
    label: "oauth_connections.refresh_token_ciphertext",
    key: "refreshTokenCiphertext",
    table: oauthConnections,
    id: oauthConnections.id,
    column: oauthConnections.refreshTokenCiphertext,
  },
  {
    label: "oauth_clients.client_secret_ciphertext",
    key: "clientSecretCiphertext",
    table: oauthClients,
    id: oauthClients.id,
    column: oauthClients.clientSecretCiphertext,
  },
  // 012 FR-033: a schedule's webhook address and signing secret.
  {
    label: "persona_schedules.delivery_url_ciphertext",
    key: "deliveryUrlCiphertext",
    table: personaSchedules,
    id: personaSchedules.id,
    column: personaSchedules.deliveryUrlCiphertext,
  },
  {
    label: "persona_schedules.delivery_secret_ciphertext",
    key: "deliverySecretCiphertext",
    table: personaSchedules,
    id: personaSchedules.id,
    column: personaSchedules.deliverySecretCiphertext,
  },
];

async function readColumn(db: Db, c: SecretColumn) {
  return (await db
    .select({ id: c.id, ciphertext: c.column })
    .from(c.table)
    .where(isNotNull(c.column))) as { id: string; ciphertext: Buffer }[];
}

export async function rotateSecrets(
  db: Db,
  opts: {
    env?: Record<string, string | undefined>;
    dryRun?: boolean;
    /** Stop after this many rotations (tests simulate an interrupted run). */
    limit?: number;
  } = {},
): Promise<RotateResult> {
  const ring = checkRotationKeys(opts.env ?? process.env);
  const currentId = keyIdOf(ring.current).toString("hex");
  const result: RotateResult = {
    checked: 0,
    rotated: 0,
    wouldRotate: 0,
    skipped: 0,
    failed: 0,
    failedIds: [],
    remainingOnPrevious: 0,
  };

  for (const c of SECRET_COLUMNS) {
    const rows = await readColumn(db, c);
    result.checked += rows.length;
    for (const row of rows) {
      const payload = Buffer.from(row.ciphertext);
      let id: string;
      try {
        id = secretKeyId(payload);
      } catch {
        result.failed++;
        result.failedIds.push(row.id);
        continue;
      }
      if (id === currentId) {
        result.skipped++;
        continue;
      }
      let plaintext: string;
      try {
        plaintext = decryptSecret(payload, ring);
      } catch {
        result.failed++;
        result.failedIds.push(row.id);
        continue;
      }
      if (opts.dryRun) {
        result.wouldRotate++;
        continue;
      }
      if (opts.limit !== undefined && result.rotated >= opts.limit) continue;
      // Compare-and-set: only if the row still holds the value we read.
      await db
        .update(c.table)
        .set({ [c.key]: encryptSecret(plaintext, ring.current) } as never)
        .where(and(eq(c.id, row.id), eq(c.column, payload)));
      result.rotated++;
    }
  }

  if (!opts.dryRun) {
    // 010: sign-ins in progress last 10 minutes at most; they are deleted, not rotated,
    // and an in-flight sign-in simply starts again.
    await db.delete(oauthPendingSignIns);
    // Final check: nothing readable only with the previous key may remain.
    for (const c of SECRET_COLUMNS)
      for (const r of await readColumn(db, c)) {
        try {
          if (secretKeyId(r.ciphertext) !== currentId)
            result.remainingOnPrevious++;
        } catch {
          result.remainingOnPrevious++;
        }
      }
    result.remainingOnPrevious -= result.failed;
  }
  return result;
}
