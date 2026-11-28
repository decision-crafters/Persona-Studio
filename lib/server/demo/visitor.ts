import { createHmac, hkdfSync } from "node:crypto";
import { encryptionKey } from "../crypto";

/**
 * Recognising a demo visitor without knowing who they are (016 research R6, threat row
 * DM5): `hex(HMAC-SHA256(daySalt, ip))`, where the salt is derived from APP_ENCRYPTION_KEY
 * and the UTC date. The raw IP is never stored or logged, keys from different days can't
 * be linked, and no cookie is set.
 *
 * The address comes from the first X-Forwarded-For entry on Vercel, where the platform
 * sets it. Elsewhere it's trusted only with DEMO_TRUST_FORWARDED_FOR=1; otherwise every
 * visitor shares the key "untrusted", so the per-visitor limit acts as a second total.
 */
type Env = Record<string, string | undefined>;

export const UNTRUSTED = "untrusted";

function clientIp(headers: Headers, env: Env): string | null {
  const trusted = env.VERCEL === "1" || env.DEMO_TRUST_FORWARDED_FOR === "1";
  if (!trusted) return null;
  const first = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first ? first : null;
}

function daySalt(env: Env, now: Date): Buffer {
  const date = now.toISOString().slice(0, 10);
  return Buffer.from(
    hkdfSync(
      "sha256",
      encryptionKey(env),
      Buffer.from(date),
      Buffer.from("persona-studio/demo-visitor/v1"),
      32,
    ),
  );
}

export function visitorKey(
  headers: Headers,
  { env = process.env, now = new Date() }: { env?: Env; now?: Date } = {},
): string {
  const ip = clientIp(headers, env);
  if (!ip) return UNTRUSTED;
  return createHmac("sha256", daySalt(env, now)).update(ip).digest("hex");
}
