# Feature Specification: OAuth Sign-in for Tool Sources

**Feature Branch**: `010-oauth-tool-sources`

**Created**: 2026-11-07

**Status**: Draft

**Input**: User description: "OAuth sign-in for tool sources (ROADMAP.md 1.7.0 entry 010). Let the owner connect remote MCP servers that only offer an OAuth sign-in instead of a fixed header token, following the MCP authorization flow: discovery, dynamic client registration when supported (otherwise owner-entered client id/secret), authorization code with PKCE and state, a callback, token exchange, automatic refresh, and sign-out/revocation. Tools and permissions work exactly as today. Security per the 009 threat model: tokens and client secrets encrypted at rest with key rotation; never sent to the browser, logs, exports or the model; every OAuth network request goes through the guarded outbound path; state and PKCE bound to the owner session and short-lived; replayed or unknown callbacks refused; the authorization server validated against the MCP server's metadata; removing a source revokes and deletes its tokens; an expired or revoked sign-in shows a reconnect state. Out of scope: OAuth for model providers, multi-user accounts, service presets in code, stdio servers. Spec only until the owner reviews it."

## Context

Persona Studio connects to remote MCP tool sources over HTTP or SSE using a fixed auth header
the owner pastes in (001 US3). Many official MCP servers don't offer a pasteable token; they
only offer a sign-in through OAuth, following the MCP authorization specification. Today those
servers can't be used, and R12's public "Connecting MCP servers" guide has to say so.

This feature adds an OAuth sign-in as a second way to authenticate a tool source. Everything
after sign-in stays as it is: the tools are listed and classified, every call needs the
owner's approval card, write and unknown tools can only be enabled at "needs approval", and
the 009 controls apply (encrypted credentials, the guarded outbound path, no secrets in logs or
the browser).

Actors:

- **Owner**: the single signed-in owner of the deployment (C-03). Connects tool sources and
  approves every call.
- **MCP server**: a remote tool source that requires an OAuth sign-in.
- **Authorization server**: the service that runs the sign-in and issues tokens for the MCP
  server. It may be the same host as the MCP server or a different one.
- **Attacker**: anyone without the owner's session, a malicious or compromised MCP server, or
  a malicious authorization server named in an MCP server's metadata (009 threat model A1,
  A2, A3, A6).

## Clarifications

### Session 2026-11-07

- Q: When two personas use the same OAuth provider, should each persona's tool source have its
  own sign-in, or should one sign-in be shared? → A: One shared sign-in (option B). A sign-in
  belongs to the MCP server it was issued for, and every persona's tool source pointing at that
  server uses it. Signing out disconnects all of them. Tool permissions stay per persona.
- Q: When a server supports both a pasted header token and an OAuth sign-in, can one tool
  source use both at once, or does it use exactly one? → A: Exactly one per source (option A).
  The owner picks one; switching deletes the old credential.
- Q: Should entering your own client ID and secret (US4) ship in the first release of this
  feature, or come later? → A: In this feature, built after US1–US3, P2 as written (option A).

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Connect an OAuth-only MCP server (Priority: P1)

The owner adds a tool source by URL. The app sees that the server requires an OAuth sign-in
and offers "Sign in". The owner goes to the provider's consent screen, approves, and comes
back to the Tools tab, where the source shows as connected and its tools are listed with the
usual permission controls.

**Why this priority**: without this, OAuth-only servers can't be used at all. It's the core of
the feature.

**Independent Test**: against a test MCP server that requires OAuth (with a test authorization
server), the owner adds the source, completes the sign-in, and sees its tools listed. A tool
call then shows an approval card and runs once after approval.

**Acceptance Scenarios**:

1. **Given** a tool source URL whose server requires an OAuth sign-in, **When** the owner adds
   it, **Then** the Tools tab suggests "Sign in with {provider}", with the header token still
   available as the other method (FR-001, FR-001a).
2. **Given** the owner completes the provider's consent, **When** they return to the app,
   **Then** the source shows "Connected", its tools are listed and classified as usual, and
   all tools start "Off".
3. **Given** a connected OAuth source with a read tool set to "Needs approval", **When** the
   persona calls that tool, **Then** an approval card appears and the call runs once only
   after the owner approves, the same as for header-token sources.
4. **Given** the owner cancels or denies consent at the provider, **When** they return,
   **Then** the source shows "Not connected" with a plain reason and a "Try again" action,
   and no token is stored.
5. **Given** the owner is already signed in to an MCP server for one persona, **When** they add
   the same server as a tool source for another persona, **Then** it connects with the existing
   sign-in, without a second consent screen, and its tools start "Off" for that persona.

---

### User Story 2 - Stay connected, and reconnect when needed (Priority: P1)

A connected source keeps working without the owner signing in again while the provider allows
it: the app renews access in the background. If the provider revokes access, or renewal fails,
the source shows "Reconnect needed" in the Tools tab, and the chat shows a plain message
instead of a silent failure.

**Why this priority**: tokens expire often (sometimes within an hour). Without renewal and a
clear reconnect state, the feature would fail in normal use.

**Independent Test**: with a test authorization server issuing short-lived access tokens, a
call after expiry still works (access renewed). After the refresh token is revoked, the source
shows "Reconnect needed" and the chat reply names the source.

**Acceptance Scenarios**:

1. **Given** an access token that has expired and a valid refresh token, **When** the persona
   uses the source, **Then** access is renewed without asking the owner, and the call
   proceeds through its approval card as usual.
2. **Given** the provider has revoked access, or renewal fails, **When** the persona tries to
   use the source, **Then** the reply continues without that source, a banner says
   "{source} needs you to sign in again", and the Tools tab shows "Reconnect needed".
3. **Given** a source in "Reconnect needed", **When** the owner signs in again, **Then** it
   returns to "Connected", with the same tools and permissions as before.

---

### User Story 3 - Sign out and remove (Priority: P2)

The owner can sign out of an OAuth sign-in, or remove a tool source that uses it. Signing out
revokes access at the provider when the provider supports it, and deletes the stored tokens
either way; every persona's source using that sign-in becomes "Not connected". Removing a
source that other personas still use leaves the sign-in in place; removing the last one signs
out as well.

**Why this priority**: the owner must be able to cut access cleanly, for example after a
suspected leak.

**Independent Test**: after sign-out, the test authorization server reports the token revoked,
no token remains stored, and the source shows "Not connected".

**Acceptance Scenarios**:

1. **Given** a connected OAuth source, **When** the owner chooses sign out, **Then** the app
   first names every persona that uses this sign-in, and after the owner confirms it asks the
   provider to revoke the token (when the provider offers revocation), deletes the stored
   tokens, and shows "Not connected" on each of those personas' sources.
2. **Given** revocation at the provider fails or isn't offered, **When** the owner signs out,
   **Then** the tokens are still deleted locally, and the owner is told to revoke access at
   the provider if they want it gone there too.
3. **Given** the only tool source using a sign-in, **When** the owner removes it, **Then** the
   same revocation and deletion happen before the source is gone.
4. **Given** a sign-in used by two personas' sources, **When** the owner removes one of them,
   **Then** the sign-in and the other persona's source stay connected.

---

### User Story 4 - Servers that need a registered app (Priority: P2)

Some authorization servers don't allow an app to register itself automatically. For those,
the owner registers Persona Studio with the provider themselves, then enters the client ID
(and secret, if the provider gives one) in the Tools tab, along with the callback address the
app shows them.

**Why this priority**: it widens the set of servers that work, including some the R12 guide
covers. It ships in this feature, after US1–US3, since US1 and US2 work without it on servers
that support automatic registration.

**Independent Test**: against a test authorization server with automatic registration turned
off, the app asks for a client ID, shows the callback address to register, and completes the
sign-in with the entered values. The secret never appears again in the interface.

**Acceptance Scenarios**:

1. **Given** an authorization server without automatic registration, **When** the owner starts
   the sign-in, **Then** the Tools tab asks for a client ID (and optional secret) and shows the
   exact callback address to register with the provider.
2. **Given** an entered client secret, **When** the owner views the source later, **Then** the
   secret is shown only as masked, like header tokens today.

---

### Edge Cases

- The MCP server's metadata names an authorization server on a private, loopback or
  metadata address: refused, with nothing sent there (same outbound rules as 009).
- The metadata or the authorization server's endpoints point at another host through a
  redirect: no redirect is followed for any OAuth request the server makes. Only the owner's
  browser follows the redirect to the provider's consent screen.
- A callback arrives with an unknown, expired or already-used state value, or for a different
  owner session: refused, with nothing stored.
- A callback arrives with an authorization code but the token exchange fails: the source stays
  "Not connected" with a plain reason; nothing partial is stored.
- Two sign-ins for the same source are started in two browser tabs: only one can complete; the
  other is refused as stale.
- The provider returns more permission scopes than were requested: the tokens are stored, and
  the granted scopes are shown to the owner on the source.
- The encryption key is rotated (009 `pnpm secrets:rotate`): OAuth tokens and client secrets
  are rotated too, and stay usable.
- The owner switches a header-token source to OAuth, or back: the old credential is deleted
  when the switch is saved, and requests never carry both.
- A shared sign-in needs reconnecting: every persona's source using it shows "Reconnect
  needed", and signing in again from any of them reconnects all.
- The MCP server's tool definitions change after sign-in: drift detection pauses the changed
  tools exactly as for header-token sources.
- A token is close to expiry while an approval card is waiting: renewal happens when the call
  runs, not when the card was shown.
- An attacker-controlled MCP server names a real authorization server it doesn't belong to, to
  obtain the owner's token for that provider: refused, because the authorization server must
  be listed in the MCP server's own protected-resource metadata, and tokens are requested for
  that specific MCP server (resource indicator).

## Requirements _(mandatory)_

### Functional Requirements

**Connecting**

- **FR-001**: When the owner adds a remote tool source that responds that it requires
  authorization, the system MUST offer an OAuth sign-in for it, alongside the header-token
  option.
- **FR-001a**: Each tool source MUST use exactly one way to authenticate: a header token or an
  OAuth sign-in, never both. Switching a source from one to the other MUST delete its old
  credential (switching away from OAuth detaches the source from the sign-in, and the
  FR-012 rule applies if it was the last source using it). Only the chosen credential is ever
  sent to the server.
- **FR-002**: The system MUST discover the MCP server's protected-resource metadata and its
  authorization server's metadata, and MUST accept only an authorization server that the MCP
  server's own metadata lists.
- **FR-003**: The system MUST register itself with the authorization server automatically when
  the server supports it, and otherwise MUST let the owner enter a client ID and optional
  client secret, showing the exact callback address to register.
- **FR-004**: The sign-in MUST use the authorization-code flow with PKCE and a state value.
  State and the PKCE verifier MUST be tied to the owner's session, single-use, and expire
  within 10 minutes.
- **FR-005**: The callback MUST refuse any request whose state is unknown, expired, already
  used, or belongs to another session, and MUST store nothing in that case.
- **FR-006**: Tokens MUST be requested for the specific MCP server (resource indicator), and
  MUST only ever be sent to that MCP server and its listed authorization server.
- **FR-007**: After sign-in, tools MUST be listed, classified, fingerprinted and permissioned
  exactly as for header-token sources (001 US3, R11). All tools start "Off".
- **FR-008**: The interface MUST show the provider's name, the connected status, and the
  granted scopes for each OAuth source. It MUST never show tokens or the client secret in full.

**Staying connected**

- **FR-009**: The system MUST renew an expired access token with the refresh token, when one
  was issued, without asking the owner. Renewal happens on the server, when the source is used.
- **FR-010**: When renewal fails or access is revoked, the source MUST move to "Reconnect
  needed". Replies MUST continue without that source and show a banner naming it, as for an
  unreachable source today.
- **FR-011**: Concurrent uses of the same source MUST NOT renew twice in a way that loses a
  valid token. The newest valid token pair is kept.

**Signing out**

- **FR-012**: Signing out, and removing the last tool source that uses a sign-in, MUST ask the
  provider to revoke the tokens when the provider offers revocation, and MUST delete the stored
  tokens either way, telling the owner if revocation at the provider didn't succeed.
- **FR-018**: One sign-in MUST be shared by every tool source, across personas, that points at
  the same MCP server. Before signing out, the system MUST name the personas that will be
  disconnected. Tool permissions, drift pauses and approvals stay per persona; sharing a
  sign-in never turns a tool on for another persona.

**Security (009 controls apply)**

- **FR-013**: Access tokens, refresh tokens and client secrets MUST be stored encrypted at rest
  with the same encryption and key rotation as other tool-source credentials (009 K1–K3).
- **FR-014**: They MUST never be sent to the browser, written to logs or error messages,
  included in exports, or given to the model (009 K2, K4, K5, K7, I3).
- **FR-015**: Every server-side OAuth request (metadata discovery, registration, token
  exchange, renewal, revocation) MUST use the guarded outbound path: public addresses only,
  connection pinned to the checked address, no redirects followed (009 O1–O7).
- **FR-016**: Only the owner MAY start a sign-in, complete a callback, sign out, or see an
  OAuth source (009 S1). The callback MUST be protected against cross-site use (009 S4).
- **FR-017**: The 009 threat model MUST gain rows for this feature (for example: state and
  PKCE misuse, authorization-server confusion, token leakage, refresh races, revocation), each
  closed by a test that fails with its control removed, or accepted in writing.

### Key Entities

- **OAuth connection**: belongs to the owner and one MCP server, and is shared by every tool
  source (in any persona) that points at that server. Holds the provider and
  authorization-server details, the granted scopes, the encrypted access token, the encrypted
  refresh token (optional), the access token's expiry, and a status: not connected, connected
  or reconnect needed.
- **Client registration**: per authorization server. Holds the client ID and the encrypted
  client secret (optional), and whether it was registered automatically or entered by the owner.
- **Pending sign-in**: short-lived. Holds the state value, the encrypted PKCE verifier, the
  owner's session, the MCP server and the tool source that started it, and the expiry (at most 10 minutes). Single-use.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: The owner can connect an OAuth-only MCP server and see its tools in under 2
  minutes, without leaving the Tools tab except for the provider's consent screen.
- **SC-002**: A connected source keeps working across access-token expiry with no owner action
  in 100% of renewal tests where the provider issued a refresh token.
- **SC-003**: Zero tokens or client secrets appear in browser payloads, logs, error responses,
  exports or model prompts across the test set (009 SC-005 extended).
- **SC-004**: Zero callbacks with an unknown, expired, reused or cross-session state are
  accepted.
- **SC-005**: Zero OAuth requests reach a private, loopback or metadata address, or follow a
  redirect, across the outbound test set (009 SC-003 extended).
- **SC-006**: After sign-out, or removal of the last source using a sign-in, zero tokens for
  that sign-in remain stored, and the test provider reports the token revoked when it supports
  revocation.
- **SC-007**: Every new threat-model row is closed by a test shown to fail with its control
  removed, or accepted by the owner in writing (009 SC-001, SC-002).

## Assumptions

- Only remote MCP servers over HTTP or SSE are in scope. Local (stdio) servers still need an
  HTTP bridge, as R12's guide explains.
- The MCP authorization flow (protected-resource metadata, authorization-server metadata,
  automatic registration where offered, authorization code with PKCE) is what servers follow.
  Servers that use another sign-in scheme aren't supported.
- The callback address is the deployment's own address. On a preview deployment it changes per
  deployment, so pre-registered clients (US4) work reliably only on a stable address.
- The scopes requested are the ones the MCP server's metadata asks for; the owner sees and
  approves them on the provider's consent screen.
- Header-token sources keep working unchanged.
- The owner's recorded GitHub review counts as the non-author review for this feature's
  security-relevant changes (Q14).

## Dependencies

- 001 US3 (tool sources, approval cards, drift detection) and R11 (write tools).
- 009 controls: encryption and key rotation, the guarded outbound path, owner-only access,
  cross-site checks, redacting logs, removal checks.
- The R12 "Connecting MCP servers" guide will document OAuth sources once this ships.

## Out of Scope

- OAuth for model providers.
- Multi-user accounts and per-user tokens (005).
- Service presets in code for particular providers (Q12): any server that follows the MCP
  authorization flow works the same way.
- Local (stdio) MCP servers.
- Separate sign-ins to the same MCP server for different personas (for example, two accounts
  at one provider). One sign-in per MCP server, per the 2026-11-07 clarification.
