# Implementation Plan: OAuth Sign-in for Tool Sources

**Branch**: `010-oauth-tool-sources` | **Date**: 2026-11-07 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/010-oauth-tool-sources/spec.md`

## Summary

Let the owner connect remote MCP servers that only offer an OAuth sign-in. The flow and its
storage are designed so the 009 controls apply unchanged.

The MCP library already in the repo (`@ai-sdk/mcp` 2.0.82) implements the MCP authorization
flow: discovery, dynamic registration, PKCE, the `resource` parameter, `iss` checks and
refresh. Every request it makes takes a `fetchFn` ([research R1](./research.md)). So the work
is:

- a database-backed `OAuthClientProvider`;
- a session-bound, single-use pending sign-in table and a callback route (R5, R6);
- one shared sign-in per MCP server across personas (R8, clarification 1);
- a renewal lease so concurrent replies never refresh twice (R9);
- RFC 7009 revocation, which the library lacks (R2);
- one auth method per source (clarification 2);
- the owner-entered client form (US4, clarification 3).

Every OAuth request goes through `guardedToolFetch` (R3). Tokens, client secrets and verifiers
use the 009 envelope and key rotation (R10). Eleven new threat-model rows (T1–T11,
[threat-model.md](./threat-model.md)) each get a test and a removal check.

No new dependency.

## Technical Context

**Language/Version**: TypeScript 5.7 (strict), Node.js 24 (CI and Vercel).

**Primary Dependencies**: already in the repo: Next.js 16.4.3, `@ai-sdk/mcp` ^2.0.82 (OAuth:
`auth`, `OAuthClientProvider`, `transport.authProvider`), `better-auth` ^1.7.12 (session id
for binding), `drizzle-orm` ^0.45.4, `undici` 7.30.1 (009 pinned fetch). **No additions.**

**Storage**:

- Neon Postgres or PGlite.
- Migration `0004_oauth_tool_sources`:
  - new tables `oauth_clients`, `oauth_connections` and `oauth_pending_sign_ins`;
  - `tool_sources` gains `auth_method` and `oauth_connection_id`, with a one-method check;
  - the source status gains `needs_sign_in`;
  - the rate-limit action list gains `oauth_sign_in`.

  See [data-model.md](./data-model.md).

**Testing**:

- Vitest unit and integration tests (PGlite, the fake MCP server, injectable resolvers), plus
  Playwright e2e.
- The fake MCP server gains an `oauth` mode: protected-resource metadata, a fake
  authorization server, registration, consent, token, refresh with rotation and reuse
  detection, and revocation, each switchable (R14).

**Target Platform**: Vercel (Fluid compute, Node runtime) and self-hosted Node 24.

**Project Type**: a single Next.js web application.

**Performance Goals**:

- Sign-in round trip (excluding the provider's consent page) ≤ 3 s against the fake server.
- Renewal adds one token request per expiry, never one per concurrent reply.
- Connected sources add no requests to a reply beyond today's.

**Constraints**:

- No state in process memory (constitution VII).
- Callback outcomes are a fixed set; provider text is never shown.
- The redirect URI comes from the configured app origin, never the Host header.
- Pending sign-ins last at most 10 minutes.

**Scale/Scope**: one owner. Expect a few OAuth connections and up to about 20 sources per
persona (the existing limit).

## Constitution Check

_GATE: checked before Phase 0 research, and again after the Phase 1 design._

| Principle                              | Status | Notes                                                                                                                                                                                                                        |
| -------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Independent open source             | Pass   | No private service. Any MCP-compliant provider works, with no presets in code (Q12).                                                                                                                                         |
| II. Solo-user-first, optional add-ons  | Pass   | Optional per source. Header-token sources are unchanged. Deploy to Vercel needs no new secret: the OAuth client is registered at runtime, or entered in the UI, not in env vars.                                             |
| III. Grounded, per-persona scope       | Pass   | Tool results still carry citations. A shared sign-in (clarification 1) shares only the owner's identity at the provider. Tool access, permissions, drift and approvals stay per persona, and new sources start "Off" (T8).   |
| IV. User approves every lasting change | Pass   | Every tool call still needs its card, and write tools stay at needs-approval only (R11 unchanged). Signing in, signing out and switching auth method are explicit owner actions; sign-out names the affected personas first. |
| V. Public engine, private data         | Pass   | Credentials are encrypted at rest and never reach the client, logs or exports (T5). The fixtures are synthetic. No secrets in env-example beyond the existing key.                                                           |
| VI. Provider-agnostic models           | N/A    | This concerns tool sources, not model providers.                                                                                                                                                                             |
| VII. Serverless, durable state         | Pass   | Pending sign-ins, the lease and tokens live in Postgres. The callback is idempotent through the conditional claim. One versioned migration. The callback returns to the editor's existing `?tab=tools` URL.                  |
| VIII. Accessible                       | Pass   | New buttons, dialog and form are labelled and keyboard operable. The outcome is announced in a polite live region. Status is shown in text, not color alone.                                                                 |
| IX. Tested trust boundaries            | Pass   | Each user story has an acceptance test, plus T1–T11 tests with removal checks. The approval and allow-list tests are extended to OAuth sources.                                                                              |

**Workflow gate**: this changes tool behaviour, so the PRs need the owner's recorded GitHub
comment review before merge (Q14), as with 009 and R11.

Post-design re-check: still passing. The design added no new principle conflicts.

## Project Structure

### Documentation (this feature)

```text
specs/010-oauth-tool-sources/
├── spec.md
├── plan.md              # this file
├── research.md          # R1–R14 decisions
├── data-model.md        # tables, constraints, state transitions, DTO
├── threat-model.md      # rows T1–T11, moved into 009's threat model when shipped
├── quickstart.md        # validation scenarios
├── contracts/
│   └── oauth-flow.md    # Server Actions, callback route, outbound requests, UI
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks (not created by this command)
```

### Source Code (repository root)

```text
lib/server/
├── db/schema.ts                    # + oauth_* tables, tool_sources.auth_method / oauth_connection_id
├── mcp/
│   ├── client.ts                   # openMcpClient: authProvider for OAuth sources; OAuth error messages
│   └── oauth/
│       ├── provider.ts             # DB-backed OAuthClientProvider (tokens, lease, invalidate)
│       ├── sign-in.ts              # start, callback completion, attach-to-existing, needs_client
│       ├── revoke.ts               # RFC 7009 revocation through guardedToolFetch
│       ├── resource.ts             # canonical resource URL, issuer allow-check, authorization URL check
│       └── app-origin.ts           # redirect URI from the configured origin (shared with auth.ts)
├── repos/oauth.ts                  # owner-scoped queries, last-reference cleanup, sign-out impact
├── tool-service.ts                 # detection (needs_sign_in), auth-method switch, removal cleanup
├── persona-delete.ts               # last-reference sign-in cleanup
├── secrets-rotate.ts               # + OAuth ciphertext columns
├── rate-limit.ts                   # + oauth_sign_in
├── log.ts                          # + OAuth redaction patterns
└── actions/tools.ts                # startOAuthSignIn, saveOAuthClient, oauthSignOutImpact, signOutOAuth, setToolSourceAuthMethod

app/api/tools/oauth/callback/route.ts
components/tools-panel.tsx           # sign-in, connected/reconnect states, shared-with, sign-out dialog, client form
components/tools-panel.tsx           # also announces the ?oauth= outcome (the editor already opens ?tab=tools)
drizzle/0004_oauth_tool_sources.sql

tests/
├── fake-mcp/server.ts               # + oauth mode (fake authorization server)
├── unit/oauth-resource.test.ts
├── integration/oauth-*.test.ts      # discovery, callback, outbound, secrets, refresh, signout, shared, redirect-uri, rate-limit
├── integration/tool-auth-method.test.ts
├── integration/secrets-rotate.test.ts (extended)
└── e2e/tools-oauth.spec.ts
```

**Structure Decision**: the OAuth code lives under `lib/server/mcp/oauth/` because it serves
only MCP tool sources (model-provider OAuth is out of scope). Data access goes through a new
owner-scoped repo, like the other repos.

## Implementation decisions

- **Order (small PRs, each with CI green and the owner's review):**
  1. Schema, migration, auth-method switch and its constraint (FR-001a, T10). No UI flow yet.
  2. Fake authorization server, discovery, resource and issuer checks, and the outbound guard
     (T3, T4, T9).
  3. Sign-in start, pending table and callback (US1; T1, T2, T11).
  4. Provider tokens, renewal lease and reconnect state (US2; T6), including the chat banner.
  5. Sign-out, revocation and last-reference cleanup (US3; T7), plus the shared sign-in
     (FR-018; T8).
  6. Owner-entered client (US4).
  7. Secrets sweep (T5), key rotation, threat-model merge into 009 and removal checks.
- **The library's `auth()` mutates the provider through callbacks.** The provider buffers
  writes per call and persists them in one place (`sign-in.ts`), so a failed exchange stores
  nothing (spec edge case).
- **Proactive renewal** happens in `tokens()` (expiry within 60 s). The library's 401-triggered
  `auth()` is the fallback, and both go through the same lease.
- **A pending approval card whose sign-in is signed out or needs reconnecting**: when the
  owner approves it, the call fails with the fixed message "{source} needs you to sign in
  again", is recorded as `failed`, and doesn't run (the low-impact item from clarify, settled
  here).
- **Scopes**: request the `scopes_supported` from the protected-resource metadata, when given;
  otherwise request none and let the provider apply its default. Store and show whatever is
  granted.

## Complexity Tracking

No constitution violations to justify.

| Item                                                  | Why needed                                                                | Simpler alternative rejected because                                                    |
| ----------------------------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Renewal lease column and polling                      | Rotating refresh tokens punish double use (FR-011)                        | Compare-and-swap alone still sends the same refresh token twice                         |
| Three new tables instead of columns on `tool_sources` | A shared sign-in (FR-018), and client registrations keyed by redirect URI | Columns on each source would duplicate tokens per persona and break the shared sign-out |
