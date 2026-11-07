# Contract: OAuth Sign-in Flow

The interfaces this feature exposes to the browser and to authorization servers. Server
Actions run through `withOwner` and Next.js's Origin check, and return the existing
`Result<T>` shape (`lib/server/actions/result.ts`).

## Server Actions (`lib/server/actions/tools.ts`)

| Action                                  | Input                                                                               | Output (`ok: true`)                                                                                                                              | Refusals (`ok: false`, `error.code`)                                                                        |
| --------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `startOAuthSignIn`                      | `{ toolSourceId }`                                                                  | `{ kind: "redirect", url }`, or `{ kind: "connected" }` if a shared sign-in already exists, or `{ kind: "needs_client", redirectUri, provider }` | `unauthorized`, `not_found`, `rate_limited`, `refused_url` (private or unlisted server), `discovery_failed` |
| `saveOAuthClient`                       | `{ toolSourceId, clientId, clientSecret? }`                                         | `{ kind: "redirect", url }`                                                                                                                      | `unauthorized`, `not_found`, `invalid`                                                                      |
| `oauthSignOutImpact`                    | `{ connectionId }`                                                                  | `{ personas: { id, name }[] }`                                                                                                                   | `unauthorized`, `not_found`                                                                                 |
| `signOutOAuth`                          | `{ connectionId }`                                                                  | `{ revoked: "yes" \| "not_offered" \| "failed" }` (tokens deleted in all three cases)                                                            | `unauthorized`, `not_found`                                                                                 |
| `setToolSourceAuthMethod`               | `{ toolSourceId, method: "header" \| "oauth" \| "none", header?: { name, value } }` | `{ source: ToolSourceDTO }` (old credential deleted, FR-001a)                                                                                    | `unauthorized`, `not_found`, `invalid`                                                                      |
| `removeToolSource` (existing, extended) | `{ id }`                                                                            | `{ revoked?: "yes" \| "not_offered" \| "failed" }`, present when this was the last source using a sign-in                                        | unchanged                                                                                                   |

`url` in a redirect result is checked before it's returned. It must be https (or loopback
http where 009 allows it), on the issuer's host or the metadata's `authorization_endpoint`
host, and carry `response_type=code`, `code_challenge_method=S256`, `state`, `resource` and
our `redirect_uri`. The browser navigates to it at the top level.

Error codes as built (PR 2) use the shared `ActionResult` codes: a refused server or
address is `invalid_input`, and a server with no usable sign-in metadata is
`tool_source_unreachable`, each with a fixed message.

## Callback route: `GET /api/tools/oauth/callback`

Query: `code`, `state`, optional `iss`, or `error`.

Processing order:

1. **No owner session**: redirect to `/sign-in`. Nothing is read or stored.
2. **Claim the pending row** with the conditional update (research R5): the state hash, the
   session hash, unused, unexpired. **No row**: redirect with `oauth=stale`, store nothing.
3. **`iss` given and not equal to the pending issuer**: `oauth=refused`, store nothing.
4. **`error` given**: map `access_denied` to `oauth=denied`, anything else to
   `oauth=failed`. Store nothing. The provider's `error_description` is never shown.
5. **Exchange the code** through `auth()` with `fetchFn = guardedToolFetch()`. On failure,
   `oauth=failed`, store nothing. On success, store the encrypted tokens, set status
   `connected` and `version + 1`, attach the starting source, and refresh its tool list
   (tools start "Off").
6. **Respond** with `303` to `/personas/{personaId}/edit?tab=tools&oauth=<outcome>&source=<toolSourceId>`. The persona editor already opens its Tools tab from `tab=tools` (a stable URL, constitution VII); the Tools panel announces the outcome.

Response headers: `Cache-Control: no-store`, `Referrer-Policy: no-referrer`. The body is
empty. Outcome values are a fixed set: `connected`, `denied`, `stale`, `refused`, `failed`.

## Outbound requests (server to the MCP and authorization servers)

All go through `guardedToolFetch()` (public address, pinned connection, `redirect: "error"`,
time limits):

| Request                                                                             | When                                          | Notes                                                                                      |
| ----------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `GET {resource}/.well-known/oauth-protected-resource` (and the library's fallbacks) | Sign-in start, detection                      | Origin must equal the MCP server's (library `trustedOrigin`)                               |
| `GET {issuer}/.well-known/oauth-authorization-server` or `openid-configuration`     | Sign-in start                                 | Issuer must be listed in the resource metadata                                             |
| `POST registration_endpoint`                                                        | No usable client for (issuer, redirect URI)   | Metadata: name "Persona Studio", our redirect URI, `token_endpoint_auth_method` per server |
| `POST token_endpoint` (`authorization_code`)                                        | Callback                                      | Includes `code_verifier`, `redirect_uri`, `resource`                                       |
| `POST token_endpoint` (`refresh_token`)                                             | Renewal under the lease                       | Includes `resource`                                                                        |
| `POST revocation_endpoint`                                                          | Sign-out or last-source removal, when offered | Refresh token first, then access token; 10 s limit                                         |

## Tools tab (UI contract)

- A source with `status: needs_sign_in` or an OAuth source that is `not_connected` shows the
  button **"Sign in with {provider}"**.
- A connected OAuth source shows **"Connected"** with the provider, the granted scopes and
  "Shared with: {persona names}" when more than one persona uses it, plus a **Sign out**
  button. Sign out opens a confirm dialog listing the personas that will be disconnected.
- `reconnect_needed` shows **"Reconnect needed"** with a **Sign in again** button.
- `needs_client` shows the client form: client ID, optional secret (a password field), and the
  redirect URI as read-only text with a Copy button.
- The `oauth` query outcome is announced in a polite live region and then removed from the URL.
- All controls are keyboard operable with visible labels (constitution VIII).

## Chat

A source whose sign-in is `reconnect_needed`, or whose renewal fails during a reply, is
reported through the existing `data-tool-source-error` part. The banner text is
"{source} needs you to sign in again" (FR-010).
