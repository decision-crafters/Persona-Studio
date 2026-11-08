---
description: "Tasks for 010 OAuth sign-in for tool sources"
---

# Tasks: OAuth Sign-in for Tool Sources

**Input**: Design documents from `specs/010-oauth-tool-sources/`: spec.md, plan.md, research.md, data-model.md, threat-model.md, contracts/oauth-flow.md, quickstart.md

**Prerequisites**: the owner has reviewed the spec and plan (docs-only PR). No implementation before that review.

**Tests**: required. Constitution IX covers tool allow-lists and approval gating, and 010 FR-017 requires a test plus a removal check for every row. Every test task is written and seen failing before the task that makes it pass. A row T1–T11 in [threat-model.md](./threat-model.md) closes only after its removal check is logged in `specs/009-security-hardening/reviews/removal-checks.md`.

**Organization**: by user story from spec.md. Each task names the requirement or threat-model row it serves, for example (FR-005, T1).

**Review gate**: every PR changes tool behaviour, so each one needs the owner's recorded GitHub comment review before merge (Q14). I never merge.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: US1–US4 from spec.md
- **Removal check**: disable the control locally (never committed), run the named test, confirm it fails, restore the file byte for byte (checksum-verified), and append an entry to `specs/009-security-hardening/reviews/removal-checks.md`.

## Path conventions

Single Next.js app: `app/`, `lib/server/`, `components/`, `drizzle/`, `tests/{unit,integration,e2e,fake-mcp}` at the repo root. Use pnpm 12.3.4 (`npx -y pnpm@12.3.4 …`). No new dependencies (plan, Technical Context).

---

## Phase 1: Setup

**Purpose**: the test double every later phase uses.

- [x] T001 Add an `oauth` option to `tests/fake-mcp/server.ts` (research R14). When set, the MCP endpoint requires `Authorization: Bearer <issued token>` and answers 401 with `WWW-Authenticate: Bearer resource_metadata="<url>"`. It serves:
  - `/.well-known/oauth-protected-resource`, with `resource`, `authorization_servers` (overridable list) and `scopes_supported`;
  - a fake authorization server on the same host under `/as`: `/.well-known/oauth-authorization-server` (issuer, endpoints; `registration_endpoint`, `revocation_endpoint` and `authorization_response_iss_parameter_supported` each switchable), `/register`, `/authorize` (auto-approve or `error=access_denied` per a test switch; redirects to `redirect_uri` with `code`, `state` and optional `iss`), `/token` (`authorization_code` with PKCE S256 check; `refresh_token` with rotation and reuse detection that revokes the family; configurable `expires_in`), and `/revoke`.

  Every request goes into the existing `requests` log, and a `tokens` view shows the issued, revoked and refreshed counts. All values are synthetic.

- [x] T002 [P] Add `tests/integration/helpers.ts` helpers `startOAuthFake(opts)` and `completeConsent(redirectUrl)`. `completeConsent` follows the fake `/authorize` the way a browser would, and returns the callback query (`code`, `state`, `iss`).

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: schema, the one-auth-method rule, and the outbound and resource checks every story uses.

### Tests first

- [x] T003 [P] Write `tests/integration/tool-auth-method.test.ts` (FR-001a, T10):
  - the database refuses a source with both a header ciphertext and `auth_method = 'oauth'`;
  - switching header → oauth deletes `auth_header_name` and `auth_header_ciphertext`;
  - switching oauth → header detaches `oauth_connection_id`;
  - the fake server's request log shows exactly one credential type per request.
- [x] T004 [P] Write `tests/unit/oauth-resource.test.ts` (FR-002, FR-006, T3, T9):
  - the canonical resource URL drops the query and trailing slash and keeps the path;
  - an issuer not in `authorization_servers` is refused;
  - the authorization-URL check refuses a non-https URL (except loopback where 009 allows it), another host, a missing `code_challenge_method=S256`, a missing `state` or `resource`, or a different `redirect_uri`;
  - `redirectUri()` ignores a spoofed `Host` header and uses the configured origin.
- [x] T005 [P] Write `tests/integration/oauth-outbound.test.ts` (FR-015, T4, SC-005). With injectable resolvers and the fake server, each of these is refused before any request is sent, and the request log shows no follow-up:
  - resource metadata naming an authorization server on 10.0.0.1, 169.254.169.254 or [::1] (in production mode);
  - a DNS-rebinding issuer;
  - a 302 on metadata, `/register`, `/token` or `/revoke`;
  - _(moved: the FR-006 case needs the provider wired into the transport, so it lands with T024 in the US1 PR; the `/revoke` redirect case lands with T036)_ (FR-006) an SSE endpoint announced on another origin gets no `Authorization` header, and across a full sign-in, tool call, refresh and revocation the request log shows the access token only on MCP server requests and the refresh token only on the listed authorization server's `/token` and `/revoke`.

### Implementation

- [x] T006 Extend `lib/server/db/schema.ts` per data-model.md:
  - enum `tool_auth_method` (`none`, `header`, `oauth`); enum `oauth_registration` (`dynamic`, `manual`); enum `oauth_status` (`not_connected`, `connected`, `reconnect_needed`);
  - `tool_source_status` gains `needs_sign_in`;
  - tables `oauth_clients` (unique `(owner_id, issuer, redirect_uri)`), `oauth_connections` (unique `(owner_id, resource_url)`; checks `status <> 'connected' or access_token_ciphertext is not null` and `status = 'connected' or (access_token_ciphertext is null and refresh_token_ciphertext is null)`) and `oauth_pending_sign_ins` (PK `state_hash`; check `expires_at <= created_at + interval '10 minutes'`);
  - `tool_sources.auth_method` (not null) and `tool_sources.oauth_connection_id` (FK `on delete set null`), with check `tool_sources_one_auth_method`;
  - the `rate_limit_counters` action check gains `oauth_sign_in`.
- [x] T007 Generate `drizzle/0004_oauth_tool_sources.sql` with the repo's drizzle-kit script. Hand-add the backfill `auth_method = case when auth_header_ciphertext is not null then 'header' else 'none' end` before the check constraint, and confirm the migration applies to a copy of the PGlite test database.
- [x] T008 [P] Create `lib/server/mcp/oauth/app-origin.ts` by moving the origin resolution out of `lib/server/auth.ts` (`BETTER_AUTH_URL`, then the Vercel production URL, then the deployment URL) and export `redirectUri()` = `${origin}/api/tools/oauth/callback`. `auth.ts` imports it, with no change in behaviour (research R7, T9).
- [x] T009 [P] Create `lib/server/mcp/oauth/resource.ts`: `canonicalResource(url, metadata?)`, `assertIssuerListed(issuer, metadata)`, `checkAuthorizationUrl(url, { issuerMetadata, redirectUri })`. Make T004 pass (research R4).
- [x] T010 Create `lib/server/repos/oauth.ts`, with owner-scoped queries for clients, connections and pending rows. It includes `sourcesUsingConnection(ownerId, connectionId)` (with persona names) and `deleteConnectionIfUnreferenced(ownerId, connectionId)` (research R8; 009 S6).
- [x] T011 Add `setToolSourceAuthMethod` to `lib/server/tool-service.ts` and `lib/server/actions/tools.ts`. Switching deletes the old credential in the same statement, and switching away from OAuth calls the last-reference cleanup (it deletes locally; revocation is added by T036–T037, which ship in the same PR as US1, so `main` never has sign-ins without revocation). Extend `ToolSourceDTO` with `authMethod` and `oauth: OAuthStatusDTO | null`, per data-model.md. Make T003 pass.
- [x] T012 Pass `fetchFn: guardedToolFetch()` and a `validateAuthorizationServerURL` hook that runs `checkToolSourceUrl` into a shared `oauthFetchOptions()` in `lib/server/mcp/oauth/resource.ts`, used by every later OAuth call. Make T005 pass (research R3).
- [x] T013 Removal checks for T9 (hard-code the Host header in `redirectUri`), T10 (drop the check constraint in a scratch migration) and T3 (skip `assertIssuerListed`). Log them in `specs/009-security-hardening/reviews/removal-checks.md`.

**Checkpoint**: header-token sources behave exactly as before (the existing `tests/integration/tool-*.test.ts` and `chat-tools.test.ts` stay green); the schema is ready.

---

## Phase 3: User Story 1 — Connect an OAuth-only MCP server (Priority: P1) 🎯 MVP

**Goal**: add a source by URL, sign in at the provider, and come back connected with every tool "Off". A second persona adding the same server reuses the sign-in.

**Independent Test**: quickstart scenarios 1 and 2 against the fake server, end to end, with the approval card running a read tool once.

### Tests first

- [x] T014 [P] [US1] _(Written as cases in `oauth-callback.test.ts` and `oauth-outbound.test.ts`.)_ Write `tests/integration/oauth-discovery.test.ts` (FR-001, FR-002, R12):
  - adding the fake OAuth server sets the status to `needs_sign_in`, with `provider` set to the issuer host;
  - an `iss` mismatch on the callback is refused (T3).
- [x] T015 [P] [US1] Write `tests/integration/oauth-callback.test.ts` (FR-004, FR-005, SC-004, T1, T2). Each of these stores no connection tokens and redirects with the fixed outcome:
  - unknown state, expired state (move the clock past 10 minutes), reused state (second callback with the same query), and the other session's state (a second Better Auth session) all get `stale`;
  - `error=access_denied` gets `denied`, and the provider's `error_description` doesn't appear in the response;
  - a replayed code gets `stale`;
  - (spec edge case) a valid, claimed state whose code exchange fails (fake `/token` answering 500, then `invalid_grant`) gets `failed`, stores no tokens or client changes from that call, leaves the source "Not connected", and leaves the pending row used, so it can't be retried;
  - the response carries `Cache-Control: no-store` and `Referrer-Policy: no-referrer`.

  The happy path stores encrypted tokens, sets `connected`, lists the tools with `permission = 'off'`, and redirects to `/personas/{id}/edit?tab=tools&oauth=connected&source={id}`.

- [x] T016 [P] [US1] Write `tests/integration/oauth-shared.test.ts` (FR-018, US1 scenario 5, T8):
  - persona B adding the same server attaches to the existing connection, with no pending row and no `/authorize` in the log;
  - B's tools start off, and A's permissions are unchanged;
  - `oauthStatus.personas` lists both.
- [x] T017 [P] [US1] Write `tests/integration/oauth-rate-limit.test.ts` (T11): the 11th `startOAuthSignIn` in an hour gets `rate_limited`, and starting again for the same resource deletes the earlier unused pending row.
- [x] T018 [P] [US1] Write `tests/integration/oauth-approval.test.ts` (US1 scenario 3; constitution IX): a connected OAuth source's read tool at "Needs approval" produces a `tool-approval-request`, runs 0 times before approval and exactly once after, and the fake server sees the bearer token only on that call. This reuses the pattern in `tests/integration/write-tools.test.ts`.

### Implementation

- [x] T019 [US1] In `lib/server/tool-service.ts` (`addToolSource`, `testToolSource`), detect a sign-in requirement: a 401 with `resource_metadata`, or metadata found at the well-known path. Set `needs_sign_in`, and attach to an existing connected sign-in for the same canonical resource when there is one (FR-018). Add the fixed messages to `describeSourceError` in `lib/server/mcp/client.ts`. Make T014's first case and T016 pass.
- [x] T020 [US1] Create `lib/server/mcp/oauth/provider.ts`, a database-backed `OAuthClientProvider`. It buffers `saveTokens`, `saveCodeVerifier`, `saveClientInformation` and `saveState` per call. `redirectToAuthorization` captures the URL, and `clientMetadata` uses the name "Persona Studio", our `redirectUri()` and the `authorization_code` and `refresh_token` grants. Tokens are only persisted by `sign-in.ts` after a successful exchange (plan, Implementation decisions).
- [x] T021 [US1] Create `lib/server/mcp/oauth/sign-in.ts`:
  - `startSignIn(db, owner, sessionId, toolSourceId)`: rate limit `oauth_sign_in` (10 per hour; research R5, T11). Delete expired rows and earlier unused rows for the resource. Run `auth()` with `oauthFetchOptions()`, then write `oauth_pending_sign_ins` with the SHA-256 `state_hash`, the `session_hash`, the encrypted verifier and `expires_at = now() + 10 minutes`. Check the URL with `checkAuthorizationUrl`, and return `redirect`, `connected` or `needs_client`.
  - `completeSignIn(db, owner, sessionId, query)`: claim with the conditional update from research R5, check `iss`, exchange through `auth()`, store the encrypted tokens, `version + 1`, `status = 'connected'`, attach the source, and refresh its tool list.
- [x] T022 [US1] Add `startOAuthSignIn` to `lib/server/actions/tools.ts` (`withOwner`, getting the session id from Better Auth), per contracts/oauth-flow.md.
- [x] T023 [US1] Create `app/api/tools/oauth/callback/route.ts`, following the processing order in contracts/oauth-flow.md. With no session, redirect to `/sign-in`. Respond `303` with only the fixed outcomes `connected`, `denied`, `stale`, `refused` and `failed`, plus the `no-store` and `no-referrer` headers. Make T014's `iss` case and T015 pass.
- [x] T024 [US1] Pass `transport.authProvider` in `openMcpClient` (`lib/server/mcp/client.ts`) for sources with `auth_method = 'oauth'`, and never set `headers` from a header credential for them. Make T018 pass.
- [x] T025 [P] [US1] Update `components/tools-panel.tsx`:
  - a "Sign in with {provider}" button for `needs_sign_in` and for `not_connected` OAuth sources, which calls `startOAuthSignIn` and does `window.location.assign(url)`;
  - a "Connected" badge with the provider, granted scopes and "Shared with: {names}";
  - an auth-method selector (header token or OAuth);
  - status shown as text, not color alone (constitution VIII).
- [x] T026 [P] [US1] _(Corrected during implementation: the editable Tools panel is in the persona editor, which already opens its Tools tab from `/personas/{id}/edit?tab=tools`, so no context-panel change is needed.)_ In `components/tools-panel.tsx`, announce the `oauth` outcome in the existing polite live region with fixed text per outcome, then remove `oauth` and `source` from the URL with `router.replace`.
- [x] T027 [US1] Write `tests/e2e/tools-oauth.spec.ts`, covering quickstart scenarios 1 and 2 against the fake server (loopback opt-in already used by e2e), with an axe check on the Tools tab in its connected state.
- [x] T028 [US1] Removal checks for T1 (drop `session_hash` from the claim), T2 (drop `used_at IS NULL`), T8 (copy permissions when attaching) and T11 (skip the rate limit). Log them.

**Checkpoint**: an OAuth-only server connects and works with approval cards; MVP complete.

---

## Phase 4: User Story 2 — Stay connected, and reconnect when needed (Priority: P1)

**Goal**: background renewal with exactly one refresh at a time, and a clear "Reconnect needed" state with a chat banner.

**Independent Test**: quickstart scenarios 3 and 4.

### Tests first

- [x] T029 [P] [US2] Write `tests/integration/oauth-refresh.test.ts` (FR-009, FR-011, SC-002, T6):
  - after expiry (fake `expires_in: 1`), the next call succeeds with one refresh;
  - five concurrent `tokens()` calls produce exactly 1 `/token refresh_token` request, and all five get the new token;
  - the fake server's reuse detection never fires;
  - a lease that expires without a write leaves the waiting caller with no token, and the reply reports the source;
  - (spec edge case) an approval card shown before expiry and approved after it: exactly one refresh happens at execution time, then the call runs once.
- [x] T030 [P] [US2] Write `tests/integration/oauth-reconnect.test.ts` (FR-010, US2 scenarios 2–3):
  - revoking the refresh token on the fake server sets `reconnect_needed` and deletes the tokens;
  - a chat reply continues and emits `data-tool-source-error` with "{source} needs you to sign in again";
  - both personas' sources show `reconnect_needed`;
  - signing in again from persona B reconnects both, with permissions unchanged;
  - approving a card that was pending when the sign-in lapsed records the call as `failed` with the fixed message, and the fake server sees no call.

### Implementation

- [x] T031 [US2] Implement `tokens()` and `invalidateCredentials()` in `lib/server/mcp/oauth/provider.ts` with the renewal lease from research R9:
  - renew when `expires_at` is within 60 s;
  - take the lease with a conditional `UPDATE … refresh_lease_until = now() + interval '30 seconds'`;
  - the winner refreshes through `auth()` with `oauthFetchOptions()`, writes `version + 1` and clears the lease;
  - losers poll every 250 ms for up to 5 s;
  - `invalid_grant`, or a 401 after a refresh, moves the connection to `reconnect_needed` and nulls the tokens.

  Make T029 pass.

- [x] T032 [US2] In `lib/server/chat/tools.ts`, report `reconnect_needed` and renewal failures as a `SourceError` with the reconnect message. In the approval execute path (`lib/server/chat/handle-chat.ts` / `lib/server/repos/tool-calls.ts`), fail a call whose sign-in isn't connected, with the fixed message and no outbound request. Make T030 pass.
- [x] T033 [P] [US2] _(The Tools tab state and button shipped in PR 2; PR 3 adds the sign-in banner variant in `components/chat/message-item.tsx`.)_ Show "Reconnect needed" with a "Sign in again" button in `components/tools-panel.tsx`, and use the chat banner text from the `data-tool-source-error` part in `components/chat/` (existing banner component).
- [x] T034 [US2] Removal check for T6 (remove the lease condition). Log it.

**Checkpoint**: US1 and US2 together are a usable release candidate for servers with automatic registration.

---

## Phase 5: User Story 3 — Sign out and remove (Priority: P2)

**Goal**: clean sign-out with revocation when it's offered. Local deletion always happens, and the last-reference rules apply to source removal, persona delete and switching away.

**Independent Test**: quickstart scenario 5.

### Tests first

- [x] T035 [P] [US3] _(Partly done in PR 2: removal-last, switch-away, not offered, failed and redirect cases are in `oauth-revoke.test.ts`; the persona-delete case too; the sign-out cases remain.)_ Write `tests/integration/oauth-signout.test.ts` (FR-012, SC-006, T7):
  - `oauthSignOutImpact` lists both personas;
  - `signOutOAuth` revokes the refresh token, then the access token, at the fake `/revoke`, returns `revoked: "yes"`, and leaves zero ciphertext in `oauth_connections`;
  - with revocation off it returns `not_offered`, and with `/revoke` answering 500 it returns `failed`, and in both cases the tokens are deleted;
  - removing one of two sources keeps the connection;
  - removing the last source revokes and deletes the row;
  - deleting a persona whose source was the last user revokes and deletes it;
  - switching the last source to header token does the same.

### Implementation

- [x] T036 [P] [US3] Create `lib/server/mcp/oauth/revoke.ts` (research R2): RFC 7009 revocation, refresh token first. Client authentication follows the metadata `revocation_endpoint_auth_methods_supported` (`client_secret_basic`, `client_secret_post`, or `client_id` only). It uses `guardedToolFetch`, has a 10 s limit, and returns `yes`, `not_offered` or `failed`. It never logs the response body.
- [x] T037 [US3] _(Partly done in PR 2: `releaseConnection` with revocation is called from `removeToolSource`, `setToolSourceAuthMethod` and `updateToolSource`; persona delete also releases its sign-ins (with a test and removal check); sign-out and the impact query remain.)_ Add `signOutConnection` and `releaseConnection` (last-reference) to `lib/server/mcp/oauth/sign-in.ts`, and call them from `removeToolSource` and `setToolSourceAuthMethod` in `lib/server/tool-service.ts`, from `deletePersona` in `lib/server/persona-delete.ts` (before the cascade, using the sources being deleted), and from the new actions `oauthSignOutImpact` and `signOutOAuth` in `lib/server/actions/tools.ts`. Make T035 pass.
- [x] T038 [P] [US3] Add a Sign out button and a confirm dialog in `components/tools-panel.tsx`. The dialog lists the persona names from `oauthSignOutImpact`, and after sign-out a message reflects `revoked` ("Revoked at {provider}", or "Tokens deleted here; revoke access at {provider} if you want it removed there too"). It uses the existing `components/ui` AlertDialog, so it is keyboard operable.
- [x] T039 [US3] Removal check for T7 (skip the token deletion when revocation fails). Log it.

---

## Phase 6: User Story 4 — Servers that need a registered app (Priority: P2)

**Goal**: an owner-entered client ID and secret when automatic registration isn't available.

**Independent Test**: quickstart scenario 6.

### Tests first

- [x] T040 [P] [US4] Write `tests/integration/oauth-manual-client.test.ts` (FR-003, US4):
  - with registration off on the fake server, `startOAuthSignIn` returns `needs_client` with the exact `redirectUri()`;
  - `saveOAuthClient` stores `registration = 'manual'` and an encrypted secret, then returns a redirect, and the sign-in completes using `client_secret_basic`;
  - the source DTO shows `hasClientSecret: true` and never the secret;
  - a different redirect URI (another origin) doesn't reuse that client.

### Implementation

- [x] T041 [US4] Return `needs_client` from `startSignIn` in `lib/server/mcp/oauth/sign-in.ts` when the metadata has no `registration_endpoint` or registration fails. Add `saveOAuthClient` to `lib/server/actions/tools.ts`, validating that `clientId` is 1–255 characters and `clientSecret` is optional and at most 1024 characters. Make T040 pass.
- [x] T042 [P] [US4] _(Also covered by a browser test: a third fake server with registration off, in `tests/e2e/tools-oauth.spec.ts`.)_ Add the client form to `components/tools-panel.tsx`: a labelled client ID field, a password-type secret field, and the redirect URI as read-only text with a Copy button. Add a note that preview deployments change this address, so a registered app works reliably only on a stable URL (spec Assumptions).

---

## Phase 7: Polish & Cross-Cutting Concerns

- [x] T043 _(No persona export exists yet; R5 builds it and must leave out every `*_ciphertext` column. The redaction itself is unit-tested in `tests/unit/log.test.ts`, because `@ai-sdk/mcp` 2.0.82 doesn't surface provider error bodies.)_ [P] Write `tests/integration/oauth-secrets.test.ts` (FR-014, SC-003, T5). With canary values for the access token, refresh token, client secret, verifier, code and state, check that none appears in:
  - any Server Action result or DTO;
  - captured `logError` and `logWarn` output during a failing exchange, refresh and revocation (the fake server echoes them in error bodies);
  - error responses;
  - the persona export;
  - the model prompts recorded by `createObedientMockModel`.
- [x] T044 _(Patterns added early, in PR 2, because tokens first exist there; the T043 sweep and its removal check remain.)_ Add redaction patterns to `lib/server/log.ts` for `code=`, `state=`, `code_verifier`, `access_token`, `refresh_token`, `client_secret` and `id_token`, in query strings, form bodies and JSON. Map the provider's errors to fixed messages in `sign-in.ts` and `revoke.ts`. Make T043 pass, then do the T5 removal check (remove the new patterns) and log it.
- [x] T045 Extend `lib/server/secrets-rotate.ts` to re-encrypt `oauth_connections.access_token_ciphertext` and `refresh_token_ciphertext` and `oauth_clients.client_secret_ciphertext`, and to delete `oauth_pending_sign_ins`. Extend `tests/integration/secrets-rotate.test.ts` with key-id checks before and after, and a connect after rotation (FR-013; 009 K1, K3).
- [x] T046 _(The owner-only sweep discovers actions and routes from the file system, so it already covers every new OAuth action and the callback route; I3 is covered by the prompt check in `oauth-secrets.test.ts`.)_ [P] Extend the owner-only sweep in `tests/integration/auth-owner.test.ts` with the new actions and the callback route, and the planted-text extraction test in `tests/integration/injection.test.ts` with an OAuth source (009 S1, I3).
- [x] T047 Move rows T1–T11 into `specs/009-security-hardening/threat-model.md` as area T, with their tests and status. Run `npx -y pnpm@12.3.4 threat-model:status` and confirm that none are open.
- [x] T048 [P] Add an "OAuth sign-in" section to `docs/connecting-mcp-servers.md` (create it if R12 hasn't yet) for the R12 "Connecting MCP servers" guide: how to sign in, shared sign-ins, the stable URL needed for registered apps, and signing out. Use no real account names or screenshots showing tokens.
- [x] T049 Run the full quickstart (`specs/010-oauth-tool-sources/quickstart.md`): typecheck, lint, unit, integration and e2e. Record the results in the handoff log (`specs/001-grounded-persona-chat/handoff.md`).
- [x] T050 Amend `ROADMAP.md` with `/speckit-roadmap-write`: 010 status, its spec dir, its place in the stage order, and the debrief after the last PR.

---

## Dependencies & Execution Order

- **Setup (T001–T002)** → **Foundational (T003–T013)** → user stories.
- **US1 (T014–T028)** is the MVP. **US2** depends on US1, since it needs a connection to renew. **US3** depends on US1 (it needs a sign-in to remove). It can run in parallel with US2 after T024. **US4** depends on T021 (`startSignIn`) only.
- **Polish**: T043–T046 can start once US1–US3 are in; T047 needs every removal check logged; T050 comes last.
- Within each phase, tests before implementation; a removal check comes after its control passes.

### PR grouping (plan, Implementation decisions)

1. T001–T013 · 2. T014–T028 plus T036 (revocation), the switch-away part of T037, and their test cases from T035 (written first), so row T7 is never open on `main` · 3. T029–T034 · 4. T035–T039 · 5. T040–T042 · 6. T043–T050. Each PR has CI green and the owner's comment review before merge.

## Parallel Examples

- **Foundational tests**: T003, T004 and T005 together; then T008 and T009 together.
- **US1 tests**: T014, T015, T016, T017 and T018 together. UI tasks T025 and T026 together after T022.
- **US2**: T029 and T030 together; T033 alongside T032.
- **US3**: T035 and T036 together; T038 after T037.
- **Polish**: T043, T046 and T048 together.

## Implementation Strategy

1. **MVP = Setup + Foundational + US1.** An OAuth-only server with automatic registration connects and works under approval cards. Stop for the owner's review.
2. Add **US2** (renewal and reconnect). This is the first version safe for daily use, since tokens expire within hours.
3. Add **US3** (clean sign-out), then **US4** (registered apps, for the providers R12's guide covers).
4. **Polish**: the secrets sweep, rotation, the threat-model merge and the docs. 010 is "implemented" only when every T row is closed and the owner has reviewed each PR.
