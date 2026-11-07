import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

/**
 * AES-256-GCM for secrets stored at rest (MCP auth headers; plan.md Complexity Tracking).
 *
 * Envelope (009 FR-015, threat-model K3; specs/009-security-hardening/data-model.md):
 * - version 2 (written): 0x02 | keyId(4) | iv(12) | tag(16) | ciphertext, where keyId is
 *   the first 4 bytes of SHA-256(key), so the right key is picked without guessing;
 * - version 1 (read only): 0x01 | iv(12) | tag(16) | ciphertext.
 *
 * Keys come only from APP_ENCRYPTION_KEY (current) and, during a rotation,
 * APP_ENCRYPTION_KEY_PREVIOUS. `pnpm secrets:rotate` moves stored secrets to the current
 * key (contracts/key-rotation.md). Decryption fails closed; there is no plaintext fallback.
 */
const V1 = 1;
const V2 = 2;

export type Keyring = { current: Buffer; previous?: Buffer };
type Env = Record<string, string | undefined>;

function parseKey(raw: string | undefined, name: string): Buffer {
  if (!raw) throw new Error(`${name} is not set`);
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32)
    throw new Error(`${name} must be 32 bytes, base64-encoded`);
  return key;
}

export function encryptionKey(env: Env = process.env): Buffer {
  return parseKey(env.APP_ENCRYPTION_KEY, "APP_ENCRYPTION_KEY");
}

/** The current key, plus the previous one while a rotation is in progress. */
export function keyring(env: Env = process.env): Keyring {
  const current = encryptionKey(env);
  const raw = env.APP_ENCRYPTION_KEY_PREVIOUS;
  return raw
    ? { current, previous: parseKey(raw, "APP_ENCRYPTION_KEY_PREVIOUS") }
    : { current };
}

export function keyIdOf(key: Buffer): Buffer {
  return createHash("sha256").update(key).digest().subarray(0, 4);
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
  return Buffer.concat([
    Buffer.from([V2]),
    keyIdOf(key),
    iv,
    cipher.getAuthTag(),
    body,
  ]);
}

function open(key: Buffer, iv: Buffer, tag: Buffer, body: Buffer): string {
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString(
    "utf8",
  );
}

/** "v1" for a legacy payload, otherwise the hex key id it was written with. */
export function secretKeyId(payload: Buffer | Uint8Array): string {
  const p = Buffer.from(payload);
  if (p[0] === V1) return "v1";
  if (p[0] === V2 && p.length >= 33) return p.subarray(1, 5).toString("hex");
  throw new Error("Unsupported secret payload");
}

export function decryptSecret(
  payload: Buffer | Uint8Array,
  keys: Buffer | Keyring = keyring(),
): string {
  const p = Buffer.from(payload);
  const ring: Keyring = Buffer.isBuffer(keys) ? { current: keys } : keys;
  const candidates = [ring.current, ring.previous].filter(
    (k): k is Buffer => !!k,
  );
  if (p[0] === V2 && p.length >= 33) {
    const id = p.subarray(1, 5);
    const key = candidates.find((k) => keyIdOf(k).equals(id));
    if (!key)
      throw new Error(
        "This secret was encrypted with a key that is no longer configured",
      );
    return open(key, p.subarray(5, 17), p.subarray(17, 33), p.subarray(33));
  }
  if (p[0] === V1 && p.length >= 29) {
    let last: unknown;
    for (const key of candidates) {
      try {
        return open(key, p.subarray(1, 13), p.subarray(13, 29), p.subarray(29));
      } catch (e) {
        last = e;
      }
    }
    throw last ?? new Error("Unsupported secret payload");
  }
  throw new Error("Unsupported secret payload");
}

/** For display only: never show a secret back in full (FR-025). */
export function maskSecret(value: string): string {
  return value.length <= 4 ? "••••" : `••••${value.slice(-4)}`;
}
