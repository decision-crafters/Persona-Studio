import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * AES-256-GCM for secrets stored at rest (MCP auth headers; plan.md Complexity Tracking).
 * Layout: version(1) | iv(12) | tag(16) | ciphertext. The key comes only from APP_ENCRYPTION_KEY.
 */
const VERSION = 1;

export function encryptionKey(
  env: Record<string, string | undefined> = process.env,
): Buffer {
  const raw = env.APP_ENCRYPTION_KEY;
  if (!raw) throw new Error("APP_ENCRYPTION_KEY is not set");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32)
    throw new Error("APP_ENCRYPTION_KEY must be 32 bytes, base64-encoded");
  return key;
}

export function encryptSecret(
  plaintext: string,
  key: Buffer = encryptionKey(),
): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), body]);
}

export function decryptSecret(
  payload: Buffer,
  key: Buffer = encryptionKey(),
): string {
  if (payload.length < 29 || payload[0] !== VERSION)
    throw new Error("Unsupported secret payload");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    payload.subarray(1, 13),
  );
  decipher.setAuthTag(payload.subarray(13, 29));
  return Buffer.concat([
    decipher.update(payload.subarray(29)),
    decipher.final(),
  ]).toString("utf8");
}

/** For display only: never show a secret back in full (FR-025). */
export function maskSecret(value: string): string {
  return value.length <= 4 ? "••••" : `••••${value.slice(-4)}`;
}
