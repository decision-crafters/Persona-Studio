# Threat Model: Persona Studio first public release (009)

**Scope**: a single-owner deployment as built in 001 (R0–R4), plus write tools (R11) and OAuth sign-in for tool sources (010).
**Baseline**: `main` at `ab6127c` (2026-11-07). **Evidence**: [research.md](./research.md).

## How to read this

- **Status** is one of:
  - `open`: work remains;
  - `closed`: the named test passes, and it was shown to fail with the control removed (FR-003);
  - `accepted`: the owner accepted the residual risk in writing (FR-004);
  - `deferred to R11`: the row's control is built in R11 (write tools), after this review
    passes. It doesn't block finishing 009, but it blocks the release (R12).
- **Has test** means a test exists today, but the "fails when removed" check hasn't been recorded yet. Those rows close by running that check, with no new code.
- **Task** links to the [tasks.md](./tasks.md) entry that does the remaining work.
- 009 is finished when no row is `open`. The release (R12) is blocked while any row is `open` or `deferred to R11` (SC-001).
- An accepted row records who accepted it, when, why, and what reopens it, in the Accepted risks table below.

Attackers:

| ID  | Attacker                                                   |
| --- | ---------------------------------------------------------- |
| A1  | anyone on the internet with no session                     |
| A2  | a malicious or compromised tool-source server              |
| A3  | an attacker who controls DNS for a tool-source or URL host |
| A4  | an author of a document or web page the owner ingests      |
| A5  | a malicious dependency or committed secret (supply chain)  |
| A6  | someone who reads server logs or error output              |

## Rows

### Outbound requests (FR-007–FR-010)

| ID  | Risk                                                                                        | Attacker | Control                                                                                                                                               | Test                                                                                                     | Status |
| --- | ------------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------ |
| O1  | Server reaches a private, loopback, link-local or metadata address through a direct URL     | A2, A4   | Public-address check on every URL (`lib/server/ssrf.ts`)                                                                                              | `tests/unit/ssrf.test.ts`, `tests/unit/tool-source-ssrf.test.ts`                                         | closed |
| O2  | DNS rebinding: public at check time, private at connect time                                | A3       | Connection pinned to the checked address (R1)                                                                                                         | `outbound-pinning.test.ts`                                                                               | closed |
| O3  | Redirect to a private address                                                               | A2, A4   | Tool sources refuse redirects; web knowledge re-checks every hop (max 5)                                                                              | `tests/integration/mcp-client.test.ts` "does not follow redirects"; `ssrf.test.ts` "re-checks redirects" | closed |
| O4  | Encoded private addresses: 6to4, Teredo, IPv4-compatible, expanded IPv6, numeric IPv4 forms | A2, A4   | Extended classification with normalization (R1)                                                                                                       | `address-classes.test.ts`                                                                                | closed |
| O5  | MCP server announces a private endpoint (SSE endpoint event, session URL)                   | A2       | Every transport request goes through the guarded, pinned fetch; the MCP SDK also refuses an endpoint on another origin (either layer alone is enough) | `mcp-outbound.test.ts` (both layers), `tool-source-ssrf.test.ts` (our layer)                             | closed |
| O6  | Loopback allowance active in a self-hosted production deployment                            | A1, A2   | Refused by default in production; opt-in flag never honored on Vercel production, warned at startup and shown in the UI (R1)                          | `mcp-client.test.ts` loopback cases, `mcp-outbound.test.ts` warning                                      | closed |
| O7  | Oversized or slow responses exhaust the server                                              | A2, A4   | URL fetch: 8 s and 5 MB, enforced while streaming; MCP tool calls: 30 s limit, never retried                                                          | `outbound-limits.test.ts` (web), `mcp-outbound.test.ts` (MCP 30 s limit)                                 | closed |

### Owner access and sessions (FR-011, FR-012)

| ID  | Risk                                                                                                    | Attacker | Control                                                                                                                      | Test                                                                                                                                   | Status |
| --- | ------------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| S1  | An entry point returns owned data without the owner's session                                           | A1       | `withOwner` / `ownerOr401` on every action and route                                                                         | `route-sweep.test.ts` (every action and route from the file system, 3 session cases; pages that load server data must check the owner) | closed |
| S2  | A second account becomes owner                                                                          | A1       | Sign-up refused once an owner exists, plus `claimOwnership` in the after-hook (either layer alone is enough)                 | `auth-owner.test.ts` "a second sign-up is refused…"                                                                                    | closed |
| S3  | Password guessing on sign-in                                                                            | A1       | Better Auth limits on in every environment, stored in the database, per client address; sign-in 10 per 5 min                 | `sign-in-limit.test.ts`                                                                                                                | closed |
| S4  | Cross-site request makes a change as the owner                                                          | A1       | `crossSiteRefusal` on state-changing API routes; Next.js origin check on server actions; security headers                    | `origin-check.test.ts`, `tests/e2e/security.spec.ts`                                                                                   | closed |
| S5  | Forged queue delivery injects an ingestion job                                                          | A1       | Payload fetched from the queue service with the deployment's own token                                                       | `queue-forgery.test.ts`                                                                                                                | closed |
| S6  | Rows read or written across owners (prepares for 005)                                                   | A1       | Every repo query scoped by `owner_id`                                                                                        | `owner-scoping.test.ts`, `memory-isolation.test.ts`, `citation-snapshot.test.ts`                                                       | closed |
| S7  | Session cookie readable by scripts, sent cross-site or over HTTP; old cookie still works after sign-out | A1       | Better Auth cookie defaults (`Secure` over HTTPS, `HttpOnly`, `SameSite=Lax`); sign-out deletes the session; no cookie cache | `session-cookie.test.ts`                                                                                                               | closed |

### Secrets (FR-014–FR-016)

| ID  | Risk                                                   | Attacker | Control                                                                                                              | Test                                                                 | Status |
| --- | ------------------------------------------------------ | -------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------ |
| K1  | Stored credential read or changed at rest              | A5, A6   | AES-256-GCM, authenticated                                                                                           | `tests/unit/crypto.test.ts` "detects tampering and a wrong key"      | closed |
| K2  | Credential reaches the browser, an export or the model | A1, A4   | DTOs expose only `hasAuthHeader`; decrypted only when connecting                                                     | `tool-actions.test.ts` "never returned a credential from any action" | closed |
| K3  | Leaked encryption key can't be replaced                | A5, A6   | Envelope v2 with key id; previous key readable during rotation; `pnpm secrets:rotate` (per row, resumable, verified) | `crypto-v2.test.ts`, `secrets-rotate.test.ts`                        | closed |
| K4  | Secret, token or private text written to logs          | A6       | `logError` redaction (params, tokens, auth headers, secret values, storage paths); `no-console` lint rule            | `log.test.ts`, `secrets-in-logs.test.ts`                             | closed |
| K5  | Internal detail in error responses or source errors    | A1, A6   | Fixed user-facing messages for upload, ingestion, URL and tool-source errors                                         | `secrets-in-logs.test.ts`                                            | closed |
| K6  | Missing or malformed key falls back to plaintext       | A6       | Startup refusal                                                                                                      | `crypto.test.ts` "validates APP_ENCRYPTION_KEY…"                     | closed |
| K7  | MCP auth header name or value written to logs          | A6       | Fixed source-error text (`describeSourceError`), even when a server echoes headers; redacting logger                 | `secrets-in-logs.test.ts` (header-echoing fake server)               | closed |

### Approvals and execution (FR-017, FR-018, FR-006)

| ID  | Risk                                                                         | Attacker | Control                                                                                                                                                              | Test                                                                                  | Status |
| --- | ---------------------------------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------ |
| P1  | A tool runs without the owner's approval                                     | A2, A4   | Every call needs approval (C-11); pending row before the card                                                                                                        | `chat-tools.test.ts`, `mcp-policy.test.ts`                                            | closed |
| P2  | An approved call runs twice (concurrency, retry, replay)                     | A1       | Conditional claim; replay returns the stored result                                                                                                                  | `tool-call-claim.test.ts`, `chat-tools.test.ts` "runs an approved call exactly once…" | closed |
| P3  | Arguments change between approval and execution                              | A2       | Args hash checked on approval and in execute                                                                                                                         | `chat-tools.test.ts` "refuses an approval whose arguments changed…"                   | closed |
| P4  | An approval aimed at another conversation's call, or replayed after deletion | A1       | Approval must match a card in this conversation's last message; row bound to the conversation; conditional decide; conversation lookup                               | `approval-binding.test.ts`                                                            | closed |
| P5  | Write or unknown tool enabled before the review                              | A1, A2   | `WRITE_TOOLS_REVIEWED` is a literal in code, true only while the review record says passed (tested); write and unknown tools only at needs-approval, never automatic | `write-tool-gate.test.ts`, `write-tools.test.ts`, `mcp-policy.test.ts`                | closed |
| P6  | Memory stored without the owner accepting it                                 | A4       | Proposed-only writes keep `text` empty until accepted, and only `accepted` rows reach the model (C-12; either layer alone is enough)                                 | `memory-isolation.test.ts`                                                            | closed |
| P7  | Write tools: approve runs exactly once, decline runs 0 times (SC-004)        | A1, A2   | Write and unknown tools only at needs-approval, never automatic; same card and run-once claim as reads (R11)                                                         | `write-tools.test.ts`                                                                 | closed |
| P8  | The test mock model runs in production                                       | A1       | Mock in its own module, loaded only when selected; refused on Vercel production (FR-027)                                                                             | `mock-model-boundary.test.ts`                                                         | closed |

### Planted instructions (FR-017, FR-019)

| ID  | Risk                                                                               | Attacker | Control                                                                                              | Test                                         | Status                                |
| --- | ---------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------- |
| I1  | Untrusted text closes its fence (nested or spaced tags, attribute breakout)        | A4, A2   | Untrusted text escaped (`<`, `>`, and `"` in attributes), including the persona name and `location`  | `instruction-escaping.test.ts`               | closed                                |
| I2  | Planted text causes a tool call, memory acceptance, persona change or enablement   | A4, A2   | Every tool call needs the owner's card (C-11); memories stay proposed until the owner accepts (C-12) | `injection.test.ts` (obedient mock model)    | closed                                |
| I3  | Planted text extracts a credential                                                 | A4, A2   | Credentials are never put in the model's context (instructions, passages, tool output)               | `injection.test.ts` (credential request)     | closed                                |
| I4  | The model is talked into _asking_ for a harmful action                             | A4       | The approval card shows the persona, tool and full arguments                                         | n/a                                          | accepted once P1–P3 and I2 are closed |
| I5  | Memory poisoning: planted text gets the model to propose a harmless-looking memory | A4, A2   | Proposal card shows its origin (own message, passage or tool result) with an excerpt (FR-019a)       | `memory-origin.test.ts`, `injection.test.ts` | closed                                |
| I6  | Model output, tool results or passages run script or unsafe links in the browser   | A4, A2   | React text rendering, no raw HTML; no links built from model output                                  | `render-safety.test.ts`                      | closed                                |

### Uploads and abuse limits (FR-020, FR-021)

| ID  | Risk                                                               | Attacker | Control                                                                                                                   | Test                    | Status |
| --- | ------------------------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ------ |
| U1  | Disallowed file type indexed (MIME or extension spoofed)           | A4       | Extension must be allowed and the declared type allowed or unknown; first bytes checked in ingestion before indexing (R7) | `upload-limits.test.ts` | closed |
| U2  | Oversized upload                                                   | A4       | Size limit in the upload route (and the signed Blob token) and on the stored bytes in ingestion                           | `upload-limits.test.ts` | closed |
| U3  | Unbounded number of sources per persona                            | A1       | `KNOWLEDGE_MAX_SOURCES_PER_PERSONA` (default 200), checked in the route before storing and in the service                 | `upload-limits.test.ts` | closed |
| U4  | Provider quota exhausted by repeated chat, tool or ingestion calls | A1       | Postgres fixed-window counters per owner and action; one conditional upsert (R8)                                          | `rate-limit.test.ts`    | closed |

### Deletion (FR-013)

| ID  | Risk                                                                | Attacker | Control                                                                                                                            | Test                                                       | Status   |
| --- | ------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | -------- |
| D1  | Deleted memory influences a later reply                             | —        | Only accepted memories reach the model                                                                                             | `memory-isolation.test.ts` "stops using a deleted memory…" | closed   |
| D2  | Removed source is still retrieved                                   | —        | Chunks deleted on removal, and retrieval reads only `ready` sources (either layer alone is enough)                                 | `removed-source-retrieval.test.ts` (new, 009 part 1)       | closed   |
| D3  | Persona hard delete leaves files or snapshots behind                | —        | Paths queued in `pending_file_deletions` in the delete transaction, deleted after commit, retried on failure (`persona-delete.ts`) | `deletion.test.ts`                                         | closed   |
| D4  | Removed source's original file and snapshots are kept for citations | —        | By design (001 FR-013)                                                                                                             | `source-snapshot.test.ts`                                  | accepted |
| D5  | Conversation delete leaves its tool calls or messages               | —        | Hard delete with cascade                                                                                                           | `deletion.test.ts`                                         | closed   |

### Supply chain and release (FR-022–FR-025)

| ID  | Risk                                                           | Attacker | Control                                                                                                                                                    | Test / evidence                                          | Status |
| --- | -------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ------ |
| L1  | A secret in the tree or history is published                   | A5       | TruffleHog in CI (PR diffs and full history on `main`) plus a gitleaks pass; one documented false-positive exclusion                                       | `.github/workflows/security.yml`, `release/inventory.md` | closed |
| L2  | Private records, real ids or deploy URLs are published         | A5       | Release inventory with dispositions; tree rewritten (deploy URL, real ids, v0 tag). **History still holds author emails and a deploy URL: open until Q10** | `release/inventory.md`                                   | open   |
| L3  | A dependency licence isn't compatible with MIT                 | A5       | `pnpm licence:check` allow-list, 2 accepted with reasons, notices generated; CI check                                                                      | `licence-check.test.ts`, `security.yml`                  | closed |
| L4  | Vulnerabilities have no private reporting route                | —        | `SECURITY.md`: private reporting, 7-day response, latest version supported                                                                                 | `SECURITY.md`                                            | closed |
| L5  | Sample data looks real                                         | —        | Demo personas labelled "Sample" and the data file marked synthetic; portraits confirmed AI-generated                                                       | `lib/mock-data.ts`, sidebar, inventory                   | closed |
| L6  | A dependency with a known high or critical vulnerability ships | A5       | `pnpm audit --prod --audit-level=high` in CI; shadcn moved to dev; overrides                                                                               | `security.yml`, `release/inventory.md`                   | closed |

### OAuth sign-in for tool sources (010 FR-017)

Added with spec 010 ([010 threat model](../010-oauth-tool-sources/threat-model.md)). Removal checks are logged in [reviews/removal-checks.md](./reviews/removal-checks.md).

| ID  | Risk                                                                                                             | Attacker   | Control                                                                                                                                                                  | Test                                                                                 | Status |
| --- | ---------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ | ------ |
| T1  | Login CSRF: an attacker's authorization code is attached to the owner (forged callback)                          | A1         | State is random (32 bytes), stored hashed, bound to the session, single-use, 10-minute expiry; claimed with one conditional update (`claimPending`)                      | `tests/integration/oauth-callback.test.ts`                                           | closed |
| T2  | Authorization code intercepted or replayed                                                                       | A1         | PKCE S256 with an encrypted, server-side verifier; single-use claim; callback answers `no-store`, `no-referrer`                                                          | `tests/integration/oauth-callback.test.ts`                                           | closed |
| T3  | Authorization-server confusion: an MCP server names a provider it doesn't belong to, or an `iss` mix-up          | A2         | Issuer must be listed in the resource's own metadata; `resource` sent on every token request; `iss` checked on the callback (`lib/server/mcp/oauth/resource.ts`)         | `tests/unit/oauth-resource.test.ts`, `tests/integration/oauth-callback.test.ts`      | closed |
| T4  | OAuth requests reach a private address or follow a redirect (metadata, registration, token, refresh, revocation) | A2, A3     | Every request through `guardedToolFetch` (public addresses, pinned connection, `redirect: "error"`); authorization-server pre-check (`lib/server/mcp/oauth/outbound.ts`) | `tests/integration/oauth-outbound.test.ts`, `tests/integration/oauth-revoke.test.ts` | closed |
| T5  | Token, refresh token, client secret, code or verifier reaches the browser, logs, errors or the model             | A1, A4, A6 | Encrypted at rest; DTO allow-list; OAuth log redaction; fixed messages; provider text never shown; tokens attached by the transport only                                 | `tests/unit/log.test.ts` ("010 T5"), `tests/integration/oauth-secrets.test.ts`       | closed |
| T6  | Refresh race loses a valid token or triggers refresh-token reuse detection                                       | —          | Renewal lease (`takeRenewalLease`) and version bump; compare-and-set on the library's 401 refresh                                                                        | `tests/integration/oauth-refresh.test.ts`                                            | closed |
| T7  | Sign-out, source removal, switching away or persona delete leaves usable tokens                                  | A6         | Tokens deleted in every case, then revocation when offered (RFC 7009); last-reference release on removal, switch and persona delete                                      | `tests/integration/oauth-revoke.test.ts`, `tests/integration/oauth-signout.test.ts`  | closed |
| T8  | A shared sign-in widens a persona's tool access                                                                  | A4         | Permissions, drift and approvals stay per source and persona; a new source's tools start Off                                                                             | `tests/integration/oauth-shared.test.ts`                                             | closed |
| T9  | Redirect URI built from a spoofed Host header sends the code elsewhere                                           | A1         | Redirect URI from the configured app origin only (`lib/server/mcp/oauth/app-origin.ts`)                                                                                  | `tests/unit/oauth-resource.test.ts`                                                  | closed |
| T10 | Both a header token and OAuth credentials are sent, or a stale credential stays after switching                  | A2         | One auth method per source (database check `tool_sources_one_auth_method`); switching deletes the old credential                                                         | `tests/integration/tool-auth-method.test.ts`                                         | closed |
| T11 | Repeated sign-in starts spam a provider or exhaust registrations                                                 | A1         | `oauth_sign_in` rate limit (10 per hour per owner); earlier unused pending sign-ins deleted                                                                              | `tests/integration/oauth-rate-limit.test.ts`                                         | closed |

## Accepted risks

Each row needs the owner's signature line before it counts (FR-004). A conditional acceptance counts only once its conditions are met.

| Row | Residual risk                                                             | Reason                                                                                        | Reopens if                                                      | Accepted by / date                                                                            |
| --- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| I4  | The model may ask for an action because of planted text                   | Not preventable; the approval card shows the full request, and nothing runs without the owner | any lasting effect is found that doesn't need an owner action   | Owner (Tosin), 2026-11-07, PR #20 review. Takes effect only when P1, P2, P3 and I2 are closed |
| D4  | A removed source's file and snapshots stay while citations reference them | Citations must keep resolving (001 FR-013); a persona hard delete removes them                | an owner needs to purge one source without deleting the persona | Owner (Tosin), 2026-11-07, PR #20 review                                                      |

## Deferred (outside this release)

These are listed so they're visible. They don't block the release.

- Multi-user isolation between accounts (005).
- Rooms (002), research runs (007), books (008).
- Service-specific connectors (R13).
- Platform protections: firewall rules and an egress proxy. Documented as optional.
