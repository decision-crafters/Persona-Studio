import "server-only";
import { decryptSecret } from "../../crypto";
import type { OAuthClientRow, OAuthConnectionRow } from "../../repos/oauth";
import { oauthFetch, type OAuthOutboundOptions } from "./outbound";

/**
 * Token revocation, RFC 7009 (010 FR-012, research R2, threat-model T7).
 *
 * Only when the authorization server lists a `revocation_endpoint`. The refresh token
 * goes first (revoking it usually ends the whole grant), then the access token. Every
 * request uses the guarded outbound fetch and a 10 s limit. Response bodies are never
 * read or logged; the caller deletes the stored tokens whatever the outcome.
 */
export type RevokeOutcome = "yes" | "not_offered" | "failed";

const TIMEOUT_MS = 10_000;

function authFor(client: OAuthClientRow, secret: string | undefined) {
  const methods = client.serverInfo.revocationAuthMethods ??
    client.serverInfo.tokenAuthMethods ?? ["client_secret_basic"];
  const headers: Record<string, string> = {
    "content-type": "application/x-www-form-urlencoded",
  };
  const params = new URLSearchParams();
  if (secret && methods.includes("client_secret_basic")) {
    const id = encodeURIComponent(client.clientId);
    const pw = encodeURIComponent(secret);
    headers.authorization = `Basic ${Buffer.from(`${id}:${pw}`).toString("base64")}`;
  } else {
    params.set("client_id", client.clientId);
    if (secret) params.set("client_secret", secret);
  }
  return { headers, params };
}

export async function revokeTokens(
  connection: Pick<
    OAuthConnectionRow,
    "accessTokenCiphertext" | "refreshTokenCiphertext"
  >,
  client: OAuthClientRow | null,
  opts: OAuthOutboundOptions = {},
): Promise<RevokeOutcome> {
  const endpoint = client?.serverInfo.revocationEndpoint;
  if (!client || !endpoint) return "not_offered";
  const tokens: [string, "refresh_token" | "access_token"][] = [];
  if (connection.refreshTokenCiphertext)
    tokens.push([
      decryptSecret(Buffer.from(connection.refreshTokenCiphertext)),
      "refresh_token",
    ]);
  if (connection.accessTokenCiphertext)
    tokens.push([
      decryptSecret(Buffer.from(connection.accessTokenCiphertext)),
      "access_token",
    ]);
  if (!tokens.length) return "yes";
  const secret = client.clientSecretCiphertext
    ? decryptSecret(Buffer.from(client.clientSecretCiphertext))
    : undefined;
  const fetchFn = oauthFetch(opts);
  let ok = true;
  for (const [token, hint] of tokens) {
    const { headers, params } = authFor(client, secret);
    params.set("token", token);
    params.set("token_type_hint", hint);
    try {
      const res = await fetchFn(endpoint, {
        method: "POST",
        headers,
        body: params.toString(),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      await res.body?.cancel().catch(() => {});
      if (!res.ok) ok = false;
    } catch {
      ok = false;
    }
  }
  return ok ? "yes" : "failed";
}
