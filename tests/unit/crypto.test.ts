import { randomBytes } from "node:crypto";
import { expect, test } from "vitest";
import {
  decryptSecret,
  encryptionKey,
  encryptSecret,
  maskSecret,
} from "@/lib/server/crypto";

const key = randomBytes(32);

test("round-trips a secret and uses a fresh IV each time (T014)", () => {
  const a = encryptSecret("Bearer token-123", key);
  const b = encryptSecret("Bearer token-123", key);
  expect(a.equals(b)).toBe(false);
  expect(a.includes(Buffer.from("token-123"))).toBe(false);
  expect(decryptSecret(a, key)).toBe("Bearer token-123");
});

test("detects tampering and a wrong key", () => {
  const payload = encryptSecret("secret", key);
  const tampered = Buffer.from(payload);
  tampered[tampered.length - 1] ^= 1;
  expect(() => decryptSecret(tampered, key)).toThrow();
  expect(() => decryptSecret(payload, randomBytes(32))).toThrow();
});

test("validates APP_ENCRYPTION_KEY and masks secrets for display", () => {
  expect(() => encryptionKey({})).toThrow(/not set/);
  expect(() =>
    encryptionKey({ APP_ENCRYPTION_KEY: Buffer.alloc(16).toString("base64") }),
  ).toThrow(/32 bytes/);
  expect(
    encryptionKey({ APP_ENCRYPTION_KEY: key.toString("base64") }).equals(key),
  ).toBe(true);
  expect(maskSecret("abcdef1234")).toBe("••••1234");
});
