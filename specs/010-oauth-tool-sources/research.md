# Research: OAuth Sign-in for Tool Sources

Code reviewed on `main` at `c4a428b`, plus `@ai-sdk/mcp` 2.0.82 as installed. Each decision
uses the format: decision, rationale, alternatives considered.

## R1. Use the MCP library's OAuth support, behind our own provider

**Decision**: implement `OAuthClientProvider` (from `@ai-sdk/mcp`) in
`lib/server/mcp/oauth/provider.ts`, backed by the database. Use the library's `auth()` for
discovery, registration, the authorization URL, code exchange and refresh. Pass the provider
to `createMCPClient` as `transport.authProvider` for OAuth sources.

**Rationale**:

- `@ai-sdk/mcp` 2.0.82 already implements the MCP authorization flow:
  - protected-resource metadata discovery (`discoverOAuthProtectedResourceMetadata`) and
    authorization-server metadata discovery (with fallbacks);
  - dynamic client registration (`registerClient`);
  - PKCE;
  - the `resource` parameter on the authorize, token and refresh requests;
  - `iss` checking on the callback (`callbackIssuer`);
  - refresh that keeps the old refresh token when none is returned (`refreshAuthorization`).
- Every request it makes takes a `fetchFn`, so all of them can go through `guardedToolFetch`
  (009 O1–O7).
- The HTTP and SSE transports call `auth()` on a 401 when an `authProvider` is set. That
  covers renewal when a token is rejected before its stated expiry.
- No new dependency, so the handoff STOP rule on installs doesn't apply.

**Alternatives considered**:

- Writing the flow ourselves: more code at a trust boundary and duplicate logic. Rejected.
- `openid-client` or `oauth4webapi`: a new dependency, with no MCP resource-metadata support.
  Rejected.

## R2. Revocation is ours

**Decision**: implement RFC 7009 token revocation in `lib/server/mcp/oauth/revoke.ts`, used
only when the authorization server's metadata lists a `revocation_endpoint`.

- It revokes the refresh token first, then the access token.
- It authenticates with the stored client (`client_secret_basic` or `_post` per metadata, or
  `client_id` only for public clients).
- It goes through `guardedToolFetch`, with a 10-second limit.

**Rationale**: the library has no revocation support (it has no `revocation` code path).
FR-012 needs revocation when it's offered, and local deletion in every case.

**Alternatives considered**: deleting locally only. That fails FR-012 and SC-006. Rejected.

## R3. Every OAuth request goes through the guarded outbound path

**Decision**: pass `fetchFn: guardedToolFetch()` to every `auth()` call and to revocation.
The provider's `validateAuthorizationServerURL` hook runs `checkToolSourceUrl` on the
authorization server URL before any request is made to it. The authorization URL we hand to
the browser must be https (or loopback http where 009 allows it) and must be on the issuer's
host or on the `authorization_endpoint` host from that issuer's metadata.

**Rationale**:

- `guardedToolFetch` already re-checks every URL with a fresh DNS lookup, pins the
  connection to the addresses that passed, and forces `redirect: "error"`.
- The library's discovery uses `redirect: "manual"`. Our wrapper overrides that with
  `"error"`, so no OAuth request follows a redirect (FR-015, SC-005).
- Only the owner's browser follows the redirect to the consent page. That is a top-level
  navigation, outside the server's network.

**Alternatives considered**: a separate OAuth fetch. That would duplicate the 009 control.
Rejected.

## R4. Which authorization server is allowed

**Decision**: accept an authorization server only if it's listed in the `authorization_servers`
of the MCP server's own protected-resource metadata, which is fetched from the MCP server's
origin. The library already enforces the metadata origin (`trustedOrigin`). The
`validateResourceURL` hook also checks that the `resource` in the metadata matches the tool
source URL (same origin, and the source path starts with the resource path). Tokens are
requested with that `resource` (RFC 8707), so they're scoped to this MCP server.

**Rationale**: this is the "authorization-server confusion" defence in the spec's last edge
case and FR-002 and FR-006. An attacker's MCP server can name a real provider, but the token
it gets would be audience-bound to the attacker's resource URL. The provider shows that URL
on the consent page, and a well-behaved provider won't mint a token for a resource it doesn't
serve.

**Alternatives considered**: trusting any `WWW-Authenticate` hint. Rejected; that is the
confusion attack itself.

## R5. Sign-in state lives in the database, bound to the session

**Decision**: create a table `oauth_pending_sign_ins` with these fields:

- `state_hash`, the SHA-256 of a 32-byte random state (the plain state is never stored);
- `session_hash`, the SHA-256 of the Better Auth session id;
- the encrypted PKCE verifier;
- the client registration;
- the MCP server URL and the tool source that started it;
- `expires_at`, 10 minutes after creation;
- `used_at`.

The callback claims the row with
`UPDATE … SET used_at = now() WHERE state_hash = $1 AND used_at IS NULL AND expires_at > now() AND session_hash = $2 RETURNING …`.
Exactly one request can win (FR-004, FR-005, SC-004). Expired rows are deleted on the next
sign-in start.

**Rationale**:

- Serverless functions keep no state between requests (constitution VII), so state can't
  live in process memory.
- The conditional update is the same at-most-once pattern 009 P2 uses for approvals.
- Hashing the state means a database read alone can't complete a callback.

**Alternatives considered**:

- A signed cookie holding the state and verifier: the verifier would be stored in the
  browser. Rejected.
- Better Auth's `verification` table: it belongs to Better Auth's own flows, and its schema
  could change on upgrade. Rejected.

## R6. Cross-site protection on the callback

**Decision**: the callback is a `GET` route, `app/api/tools/oauth/callback/route.ts`. It
can't use `crossSiteRefusal`, because the provider sends the browser there with a cross-site
top-level navigation. The cross-site control is the session-bound, single-use state (R5),
which is the OAuth-standard defence against login CSRF. The session cookie is
`SameSite=Lax` (009 S7), so it's sent on that top-level GET. The callback:

- needs the owner's session, and redirects to sign-in if it's missing (no tokens are stored);
- answers only with a redirect to the Tools tab, carrying a fixed outcome code, never
  provider text;
- sets `Referrer-Policy: no-referrer` and `Cache-Control: no-store`, so the code in the query
  string doesn't leak to the next page or a cache.

Starting a sign-in, signing out and switching the sign-in method are Server Actions, which
already get Next.js's Origin check and `withOwner`.

**Alternatives considered**: a POST callback (`response_mode=form_post`). Not supported by
all providers, and not part of the MCP flow. Rejected.

## R7. Callback address

**Decision**: the redirect URI is `${appOrigin}/api/tools/oauth/callback`. `appOrigin` comes
from the same resolution `lib/server/auth.ts` uses (`BETTER_AUTH_URL`, otherwise the Vercel
production URL, otherwise the Vercel deployment URL), never from the request's `Host` header.
A client registration is keyed by (owner, issuer, redirect URI), so a preview deployment with
a different origin registers its own client and never reuses one tied to another address.

**Rationale**: a `Host` header can be spoofed, which would let someone redirect a code to
their own host. Keying registrations by redirect URI avoids "redirect_uri mismatch" errors
when the origin changes.

**Alternatives considered**: `request.nextUrl.origin`. It follows the Host header. Rejected.

## R8. One sign-in per MCP server, shared across personas (clarification 1)

**Decision**: create a table `oauth_connections` keyed by (owner, `resource_url`).
`resource_url` is the canonical resource from the protected-resource metadata (R4), with a
fallback to the source URL's origin plus path, with no query and no trailing slash. A new
column `tool_sources.oauth_connection_id` references it.

- Adding a source whose canonical resource already has a connected sign-in attaches to it,
  with no consent screen (US1 scenario 5).
- Permissions stay on `tools` rows, which belong to a source and a persona (FR-018).
- A sign-out impact query lists the personas whose sources reference the connection.
- Removing a source deletes the connection only when no other source references it.
  Persona delete and conversation delete use the same "last reference" helper.

**Rationale**:

- The answer to clarification 1.
- Constitution III scopes tool access per persona. The shared sign-in carries only the
  owner's identity at the provider. Which tools a persona may call stays per persona, and the
  owner adds the server to each persona explicitly.

**Alternatives considered**: keying by provider (issuer). One provider can serve several MCP
servers with different resources, and tokens are audience-bound per resource (R4). Rejected.

## R9. Renewal without races

**Decision**: the provider's `tokens()` decrypts the stored tokens. When `expires_at` is
within 60 seconds, it renews first, under a lease:

1. Take the lease:
   `UPDATE oauth_connections SET refresh_lease_until = now() + interval '30 seconds' WHERE id = $1 AND (refresh_lease_until IS NULL OR refresh_lease_until < now()) RETURNING version`.
2. The winner calls `auth()`, which refreshes. It stores the new pair with
   `version = version + 1`, clears the lease, and sets status `connected`.
3. A loser polls the row every 250 ms for up to 5 seconds until `version` changes, then uses
   the new tokens. If the lease expires without a change, the loser returns no tokens and the
   source is reported for this reply only.
4. On `invalid_grant`, or a 401 after a refresh, the connection moves to `reconnect_needed`
   and its tokens are deleted.

The library's `invalidateCredentials("tokens" | "all")` maps to the same transition.

**Rationale**:

- FR-011. Providers that rotate refresh tokens (OAuth 2.1) can revoke the whole token family
  if one refresh token is used twice, so only one renewal may run at a time.
- A lease works on serverless and with the Neon HTTP fetch path. A `SELECT … FOR UPDATE`
  lock would need an interactive transaction held across a network call to the provider.

**Alternatives considered**:

- Optimistic compare-and-swap only: two refreshes could still both send the same rotating
  refresh token. Rejected.
- Refreshing in a background job: more moving parts, and renewal on use is enough for
  FR-009. Rejected.

## R10. Encrypted storage and key rotation

**Decision**: store the access token, refresh token, client secret and PKCE verifier with
`encryptSecret` (envelope v2, key id). Extend `rotateSecrets` in `lib/server/secrets-rotate.ts`
to re-encrypt:

- `oauth_connections.access_token_ciphertext` and `refresh_token_ciphertext`;
- `oauth_clients.client_secret_ciphertext`.

Pending sign-ins are deleted instead of rotated: they last 10 minutes at most, and an
in-flight sign-in just starts again. Test it with the same before/after key-id checks as
`tests/integration/secrets-rotate.test.ts`.

**Rationale**: FR-013 and the spec edge case. One key and one rotation command for every
credential (009 K1–K3).

## R11. Nothing secret leaves the server

**Decision**:

- DTOs expose only `{ provider, status, scopes, personas, hasClientSecret }`.
- `logError` redaction gains patterns for `code=`, `state=`, `code_verifier`, `access_token`,
  `refresh_token`, `client_secret` and `id_token` in query strings, form bodies and JSON.
- `describeSourceError` gains fixed OAuth messages ("Sign-in needed", "The provider refused
  the sign-in", "Sign in again").
- The callback never echoes `error_description` from the provider. Only the `error` value is
  mapped to a fixed message.
- The persona export already leaves out tool-source credentials. A test adds the OAuth
  columns to that check.
- The model never sees tokens: they're attached only by the transport (I3).

**Rationale**: FR-014, SC-003, and 009 K2, K4, K5, K7 and I3.

## R12. Detecting that a server needs a sign-in

**Decision**: `testToolSource` and `addToolSource` look at the error when connecting without
a header token. If the server answers 401 with
`WWW-Authenticate: Bearer resource_metadata=…`, or the protected-resource metadata is found at
the well-known path, they set the new source status `needs_sign_in` and record the provider
name (the issuer's host) for "Sign in with {provider}".

**Rationale**: FR-001. A discovery error isn't a server failure, so it shouldn't show as
"error".

## R13. Owner-entered clients (US4)

**Decision**: when the issuer's metadata has no `registration_endpoint`, or registration
fails, the sign-in start returns `needs_client`. The Tools tab then shows a form with the
client ID and an optional secret, plus the exact redirect URI from R7 with a copy button. It
saves an `oauth_clients` row with `registration = 'manual'`. The secret is encrypted and shown
afterwards only as `hasClientSecret` (masked).

**Rationale**: FR-003 and clarification 3.

## R14. Test doubles

**Decision**: add an `oauth` option to `tests/fake-mcp/server.ts` that turns the fake MCP
server into an OAuth-protected resource and also serves a fake authorization server on the
same loopback host or a second port. The fake serves:

- the protected-resource metadata, with an `authorization_servers` list that tests can
  override, for example to name a private address or a server not listed;
- authorization-server metadata, with registration, revocation and `iss` support each
  switchable;
- `/register`, `/authorize` (auto-consent or deny, through a query switch the test sets),
  `/token` (code and refresh, a configurable expiry, refresh-token rotation, reuse detection
  that revokes the family) and `/revoke`;
- a request log, to show that no redirect was followed and which hosts were contacted.

No new dependency. It's the same hand-written node `http` server.

**Rationale**: constitution IX (deterministic tests at trust boundaries). The 009 pattern of
injectable resolvers and the fake server's request log carries over.
