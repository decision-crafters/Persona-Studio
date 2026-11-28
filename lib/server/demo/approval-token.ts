import { createHash, createHmac, hkdfSync, timingSafeEqual } from "node:crypto";
import { encryptionKey } from "../crypto";

/**
 * The visitor's approval of a lookup, without storing anything (016 research R4, threat
 * row DM4): `base64url(payload).base64url(HMAC-SHA256)`. The payload binds the tool, the
 * query, a hash of the visitor key and an expiry of 10 minutes. The signing key is derived
 * from APP_ENCRYPTION_KEY, so there is no new secret. A replayed token runs the read-only
 * lookup again, but every run is charged to the lookup limits.
 */
type Env = Record<string, string | undefined>;

export const APPROVAL_TTL_MS = 10 * 60_000;
export const MAX_TOKEN_LENGTH = 2000;
export const DEMO_TOOL = "microsoft_docs_search";

type Payload = { t: string; q: string; v: string; e: number };

function signingKey(env: Env): Buffer {
  return Buffer.from(
    hkdfSync(
      "sha256",
      encryptionKey(env),
      Buffer.alloc(0),
      Buffer.from("persona-studio/demo-approval/v1"),
      32,
    ),
  );
}

const visitorTag = (visitor: string) =>
  createHash("sha256").update(visitor).digest("base64url").slice(0, 22);

const mac = (payload: string, env: Env) =>
  createHmac("sha256", signingKey(env)).update(payload).digest();

export function signApproval({
  query,
  visitor,
  now = new Date(),
  env = process.env,
}: {
  query: string;
  visitor: string;
  now?: Date;
  env?: Env;
}): string {
  const payload: Payload = {
    t: DEMO_TOOL,
    q: query,
    v: visitorTag(visitor),
    e: now.getTime() + APPROVAL_TTL_MS,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${mac(body, env).toString("base64url")}`;
}

export function verifyApproval(
  token: string,
  {
    visitor,
    now = new Date(),
    env = process.env,
  }: { visitor: string; now?: Date; env?: Env },
): { ok: true; query: string } | { ok: false } {
  const no = { ok: false } as const;
  if (typeof token !== "string" || token.length > MAX_TOKEN_LENGTH) return no;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return no;
  const [body, sig] = parts;
  const expected = mac(body, env);
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return no;
  let p: Partial<Payload>;
  try {
    p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return no;
  }
  if (
    p.t !== DEMO_TOOL ||
    typeof p.q !== "string" ||
    typeof p.e !== "number" ||
    p.v !== visitorTag(visitor) ||
    now.getTime() > p.e
  )
    return no;
  return { ok: true, query: p.q };
}
