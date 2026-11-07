import "server-only";
import { checkToolSourceUrl, guardedToolFetch } from "../client";
import type { Resolver } from "../../ssrf";
import type { PinnedFetch } from "../../net/pinned-fetch";

/**
 * The outbound rules every OAuth request uses (010 FR-015, research R3, threat-model T4).
 *
 * - `fetchFn` is the 009 guarded tool fetch: public addresses only (fresh DNS lookup per
 *   request), the connection pinned to the checked addresses, and `redirect: "error"`,
 *   which also overrides the library's `redirect: "manual"` on discovery requests.
 * - `validateAuthorizationServer` runs the same address check on the authorization
 *   server URL before the library fetches its metadata.
 */
type Env = Record<string, string | undefined>;
export type OAuthOutboundOptions = {
  env?: Env;
  resolve?: Resolver;
  fetchImpl?: typeof fetch;
  pinnedFetchImpl?: PinnedFetch;
};

export function oauthFetch(opts: OAuthOutboundOptions = {}): typeof fetch {
  return guardedToolFetch(opts);
}

export async function validateAuthorizationServer(
  authorizationServerUrl: string | URL,
  opts: OAuthOutboundOptions = {},
): Promise<void> {
  await checkToolSourceUrl(String(authorizationServerUrl), opts);
}

/** `{ fetchFn }` for `auth()` plus the hook for the provider. */
export function oauthFetchOptions(opts: OAuthOutboundOptions = {}) {
  return {
    fetchFn: oauthFetch(opts),
    validateAuthorizationServerURL: (
      _serverUrl: string | URL,
      authorizationServerUrl: string | URL,
    ) => validateAuthorizationServer(authorizationServerUrl, opts),
  };
}
