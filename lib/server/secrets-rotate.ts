import { and, eq, isNotNull } from "drizzle-orm";
import {
  decryptSecret,
  encryptSecret,
  keyIdOf,
  keyring,
  secretKeyId,
  type Keyring,
} from "./crypto";
import type { Db } from "./db/client";
import { toolSources } from "./db/schema";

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

  const rows = await db
    .select({
      id: toolSources.id,
      ciphertext: toolSources.authHeaderCiphertext,
    })
    .from(toolSources)
    .where(isNotNull(toolSources.authHeaderCiphertext));

  const result: RotateResult = {
    checked: rows.length,
    rotated: 0,
    wouldRotate: 0,
    skipped: 0,
    failed: 0,
    failedIds: [],
    remainingOnPrevious: 0,
  };
  for (const row of rows) {
    const payload = Buffer.from(row.ciphertext!);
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
    await db
      .update(toolSources)
      .set({ authHeaderCiphertext: encryptSecret(plaintext, ring.current) })
      .where(
        and(
          eq(toolSources.id, row.id),
          eq(toolSources.authHeaderCiphertext, payload),
        ),
      );
    result.rotated++;
  }

  // Final check: nothing readable only with the previous key may remain.
  if (!opts.dryRun) {
    const after = await db
      .select({ ciphertext: toolSources.authHeaderCiphertext })
      .from(toolSources)
      .where(isNotNull(toolSources.authHeaderCiphertext));
    for (const r of after) {
      try {
        if (secretKeyId(r.ciphertext!) !== currentId)
          result.remainingOnPrevious++;
      } catch {
        result.remainingOnPrevious++;
      }
    }
    result.remainingOnPrevious -= result.failed;
  }
  return result;
}
