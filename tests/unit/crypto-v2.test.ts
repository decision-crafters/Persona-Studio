import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  keyring,
  secretKeyId,
} from "@/lib/server/crypto";

/** 009 T053 / threat-model K3 (FR-015): envelope v2 with a key id, and a previous key. */
const oldKey = randomBytes(32);
const newKey = randomBytes(32);
const idOf = (k: Buffer) =>
  createHash("sha256").update(k).digest().subarray(0, 4);

/** A version 1 payload, as written before this change. */
function v1(plaintext: string, key: Buffer) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(plaintext, "utf8"), c.final()]);
  return Buffer.concat([Buffer.from([1]), iv, c.getAuthTag(), body]);
}

describe("encrypted secret envelope v2 (K3)", () => {
  it("writes 0x02 · keyId(4) · iv(12) · tag(16) · ciphertext", () => {
    const p = encryptSecret("Bearer abc", newKey);
    expect(p[0]).toBe(2);
    expect(p.subarray(1, 5).equals(idOf(newKey))).toBe(true);
    expect(p.length).toBe(1 + 4 + 12 + 16 + "Bearer abc".length);
    expect(secretKeyId(p)).toBe(idOf(newKey).toString("hex"));
  });

  it("reads v2 with the current or the previous key, picked by key id", () => {
    const ring = { current: newKey, previous: oldKey };
    expect(decryptSecret(encryptSecret("a", newKey), ring)).toBe("a");
    expect(decryptSecret(encryptSecret("b", oldKey), ring)).toBe("b");
  });

  it("reads v1 payloads with the current or previous key", () => {
    expect(secretKeyId(v1("x", oldKey))).toBe("v1");
    expect(
      decryptSecret(v1("legacy", oldKey), {
        current: newKey,
        previous: oldKey,
      }),
    ).toBe("legacy");
    expect(decryptSecret(v1("legacy", newKey), { current: newKey })).toBe(
      "legacy",
    );
  });

  it("fails closed with a plain error for a key that is no longer configured", () => {
    const p = encryptSecret("gone", oldKey);
    expect(() => decryptSecret(p, { current: newKey })).toThrow(
      /key that is no longer configured/,
    );
    expect(() =>
      decryptSecret(v1("gone", oldKey), { current: newKey }),
    ).toThrow();
  });

  it("reads keys from APP_ENCRYPTION_KEY and APP_ENCRYPTION_KEY_PREVIOUS", () => {
    const ring = keyring({
      APP_ENCRYPTION_KEY: newKey.toString("base64"),
      APP_ENCRYPTION_KEY_PREVIOUS: oldKey.toString("base64"),
    });
    expect(ring.current.equals(newKey)).toBe(true);
    expect(ring.previous?.equals(oldKey)).toBe(true);
    expect(
      keyring({ APP_ENCRYPTION_KEY: newKey.toString("base64") }).previous,
    ).toBeUndefined();
    expect(() =>
      keyring({
        APP_ENCRYPTION_KEY: newKey.toString("base64"),
        APP_ENCRYPTION_KEY_PREVIOUS: "short",
      }),
    ).toThrow(/APP_ENCRYPTION_KEY_PREVIOUS must be 32 bytes/);
  });
});
