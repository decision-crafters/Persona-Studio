# Data Model: OAuth Sign-in for Tool Sources

One migration, `drizzle/0004_oauth_tool_sources.sql`, generated from `lib/server/db/schema.ts`.
Every new table has `owner_id` and is filtered by it in every query (009 S6). Ciphertext
columns use the 009 envelope v2 (`encryptSecret`) and are never selected into DTOs.

## Changed: `tool_sources`

| Column                | Type                                                          | Notes                                                                   |
| --------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `auth_method`         | enum `tool_auth_method` (`none`, `header`, `oauth`), not null | Backfilled: `header` where `auth_header_ciphertext` is set, else `none` |
| `oauth_connection_id` | text, null, FK → `oauth_connections.id` `on delete set null`  | Set only when `auth_method = 'oauth'`                                   |

Check constraint `tool_sources_one_auth_method` (FR-001a):

```text
(auth_method = 'header' and oauth_connection_id is null)
or (auth_method = 'oauth' and auth_header_ciphertext is null and auth_header_name is null)
or (auth_method = 'none' and auth_header_ciphertext is null and oauth_connection_id is null)
```

An OAuth source whose connection is gone (`oauth_connection_id` null) shows "Not connected".

Enum `tool_source_status` gains `needs_sign_in` (R12).

## New: `oauth_clients`

The client registration, one per (owner, authorization server, redirect URI).

| Column                     | Type                                            | Notes                                                                                                                                                                                               |
| -------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                       | text PK                                         |                                                                                                                                                                                                     |
| `owner_id`                 | text, not null                                  |                                                                                                                                                                                                     |
| `issuer`                   | text, not null                                  | Authorization server issuer URL                                                                                                                                                                     |
| `redirect_uri`             | text, not null                                  | From the app origin, never the Host header (research R7)                                                                                                                                            |
| `client_id`                | text, not null                                  | Not secret; shown to the owner for manual clients                                                                                                                                                   |
| `client_secret_ciphertext` | bytea, null                                     | Encrypted; rotated by `secrets:rotate`                                                                                                                                                              |
| `client_secret_expires_at` | timestamptz, null                               | From dynamic registration, when given                                                                                                                                                               |
| `registration`             | enum `oauth_registration` (`dynamic`, `manual`) |                                                                                                                                                                                                     |
| `server_info`              | jsonb, not null                                 | The authorization server's endpoints (issuer, authorization, token, registration, revocation, auth methods), pinned at registration. No secrets. Added in migration `0005_oauth_server_info` (PR 2) |
| `created_at`, `updated_at` | timestamptz                                     |                                                                                                                                                                                                     |

Unique `(owner_id, issuer, redirect_uri)`.

## New: `oauth_connections`

The shared sign-in, one per (owner, MCP server resource) (FR-018).

| Column                     | Type                                                                   | Notes                                                                                  |
| -------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `id`                       | text PK                                                                |                                                                                        |
| `owner_id`                 | text, not null                                                         |                                                                                        |
| `resource_url`             | text, not null                                                         | Canonical resource (research R8)                                                       |
| `issuer`                   | text, not null                                                         | Must be listed in the resource's metadata (FR-002)                                     |
| `oauth_client_id`          | text, null, FK → `oauth_clients.id` `on delete set null`               |                                                                                        |
| `provider_name`            | text, not null                                                         | Shown as "Sign in with {provider}"; the issuer's host, or the metadata `resource_name` |
| `scopes`                   | text, not null, default `''`                                           | Granted scopes, space-separated, shown to the owner (FR-008)                           |
| `access_token_ciphertext`  | bytea, null                                                            | Encrypted                                                                              |
| `refresh_token_ciphertext` | bytea, null                                                            | Encrypted; optional                                                                    |
| `token_type`               | text, null                                                             | Expected `Bearer`                                                                      |
| `expires_at`               | timestamptz, null                                                      | Access-token expiry                                                                    |
| `status`                   | enum `oauth_status` (`not_connected`, `connected`, `reconnect_needed`) |                                                                                        |
| `version`                  | integer, not null, default 0                                           | Bumped on every token write (research R9)                                              |
| `refresh_lease_until`      | timestamptz, null                                                      | Renewal lease (research R9)                                                            |
| `last_error`               | text, null                                                             | Fixed message only, never provider text                                                |
| `created_at`, `updated_at` | timestamptz                                                            |                                                                                        |

Unique `(owner_id, resource_url)`.

Check `oauth_connections_tokens_when_connected`:
`status <> 'connected' or access_token_ciphertext is not null`.

Check `oauth_connections_no_tokens_when_not_connected`:
`status = 'connected' or (access_token_ciphertext is null and refresh_token_ciphertext is null)`.
Leaving "Connected" deletes the tokens (FR-010, FR-012).

### State transitions

```text
not_connected ──callback success──▶ connected
connected ──renewal ok──▶ connected (version+1)
connected ──invalid_grant / 401 after refresh / invalidateCredentials──▶ reconnect_needed (tokens deleted)
connected | reconnect_needed ──sign out──▶ not_connected (revoke if offered, tokens deleted)
reconnect_needed ──callback success──▶ connected
any ──last referencing source removed──▶ row deleted (revoke first if connected)
```

## New: `oauth_pending_sign_ins`

Short-lived, single-use (FR-004, FR-005).

| Column                     | Type                                                        | Notes                                                           |
| -------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------- |
| `state_hash`               | text PK                                                     | SHA-256 (hex) of the 32-byte random state                       |
| `owner_id`                 | text, not null                                              |                                                                 |
| `session_hash`             | text, not null                                              | SHA-256 of the Better Auth session id                           |
| `resource_url`             | text, not null                                              |                                                                 |
| `tool_source_id`           | text, not null, FK → `tool_sources.id` `on delete cascade`  | The source that started it; the redirect returns to its persona |
| `oauth_client_id`          | text, not null, FK → `oauth_clients.id` `on delete cascade` |                                                                 |
| `code_verifier_ciphertext` | bytea, not null                                             | Encrypted                                                       |
| `issuer`                   | text, not null                                              | Checked against the callback's `iss` when present               |
| `expires_at`               | timestamptz, not null                                       | `created_at + 10 minutes`                                       |
| `used_at`                  | timestamptz, null                                           | Set by the conditional claim                                    |
| `created_at`               | timestamptz                                                 |                                                                 |

Check `oauth_pending_ttl`: `expires_at <= created_at + interval '10 minutes'`.

Starting a new sign-in for the same `resource_url` deletes earlier unused rows for it, so a
second tab's sign-in is stale (spec edge case).

## Changed: `rate_limit_counters`

The check constraint on `action` gains `oauth_sign_in`, limited to 10 per hour per owner.

Naming: `client_id` always means the OAuth client ID string issued by the provider (a column
of `oauth_clients`). A reference to an `oauth_clients` row is always `oauth_client_id`.

## DTO (to the browser)

```ts
type OAuthStatusDTO = {
  connectionId: string;
  provider: string; // provider_name
  status: "not_connected" | "connected" | "reconnect_needed";
  scopes: string[];
  personas: { id: string; name: string }[]; // who shares this sign-in (FR-018)
  hasClientSecret: boolean; // manual clients only, masked in the UI
};
// ToolSourceDTO gains: authMethod: "none" | "header" | "oauth"; oauth: OAuthStatusDTO | null
```

No ciphertext, token, verifier, state or secret appears in any DTO, export or log (FR-014).
