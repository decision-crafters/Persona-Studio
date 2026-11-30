import { createHmac, hkdfSync } from "node:crypto";
import { clientAddress } from "../client-address";
import { encryptionKey } from "../crypto";

/**
 * Who is making an account recovery request, without storing their address (019 research
 * R5). Unlike the demo's daily-salted key (016), the salt doesn't rotate: limits roll over
 * 24 hours, and a rotation at midnight would hand every client a fresh allowance. Rows are
 * deleted after 24 hours. Clients that can't be told apart share one key.
 */
type Env = Record<string, string | undefined>;

export const UNTRUSTED_CLIENT = "untrusted";

export function accountClientKey(
  headers: Headers,
  env: Env = process.env,
): string {
  const address = clientAddress(headers, env, "ACCOUNT_TRUST_FORWARDED_FOR");
  if (!address) return UNTRUSTED_CLIENT;
  const salt = Buffer.from(
    hkdfSync(
      "sha256",
      encryptionKey(env),
      Buffer.alloc(0),
      Buffer.from("persona-studio/account-client/v1"),
      32,
    ),
  );
  return createHmac("sha256", salt).update(address).digest("hex");
}
