# Quickstart: Validating OAuth Sign-in for Tool Sources

How to show that 010 works, end to end. Details are in [contracts/oauth-flow.md](./contracts/oauth-flow.md)
and [data-model.md](./data-model.md).

## Prerequisites

- `pnpm` 12.3.4 (`npx -y pnpm@12.3.4 …`), and `APP_ENCRYPTION_KEY` set (tests generate one).
- No real provider account is needed. Everything runs against the fake MCP and authorization
  server (`tests/fake-mcp/server.ts` with the `oauth` option).

## Automated checks

```bash
npx -y pnpm@12.3.4 typecheck
npx -y pnpm@12.3.4 lint
npx -y pnpm@12.3.4 test:unit
npx -y pnpm@12.3.4 test:integration   # oauth-*.test.ts, tool-auth-method, secrets-rotate
npx -y pnpm@12.3.4 test:e2e -- tools-oauth
npx -y pnpm@12.3.4 threat-model:status
```

Expected: everything is green, and the threat-model status lists rows T1–T11 as closed (or
accepted) once they move into the 009 file.

## Scenarios

1. **Connect (US1).** Start the fake server with OAuth and automatic registration, then add
   its URL as a tool source. The Tools tab shows "Sign in with Fake Auth". Click it, and the
   fake consent auto-approves. You're back on the Tools tab with "Connected", the granted
   scopes, and every tool "Off". Set the read tool to "Needs approval" and ask the persona to
   use it: an approval card appears, and the call runs once after you approve.
2. **Shared sign-in (US1 scenario 5, FR-018).** Add the same URL to a second persona. It
   connects without a consent screen, its tools are "Off", and the first persona's
   permissions are unchanged. The source shows "Shared with" both personas.
3. **Renewal (US2).** Set the fake access-token expiry to 2 seconds and wait. The next call
   still works, and the fake server's log shows exactly one refresh, even with five calls at
   once.
4. **Reconnect (US2).** Revoke the refresh token on the fake server. The next reply carries
   the banner "Fake notes needs you to sign in again", and the Tools tab shows "Reconnect
   needed" on both personas' sources. Sign in again from either one, and both reconnect.
5. **Sign out (US3).** Click Sign out. The dialog names both personas. Confirm, and the fake
   server's log shows a revocation, no OAuth ciphertext remains in the database, and both
   sources show "Not connected". Repeat with revocation switched off: the tokens are still
   deleted, and the message tells you to revoke at the provider.
6. **Owner-entered client (US4).** Switch off registration on the fake server. Starting a
   sign-in shows the client form with the exact callback address. Enter the fake client ID
   and secret, and the sign-in completes. The secret shows only as masked afterwards.
7. **Refusals.** Each of these stores nothing:
   - a callback with a reused, expired or other-session state;
   - an `iss` mismatch;
   - resource metadata naming a private-address or unlisted authorization server;
   - a redirect on any OAuth endpoint.
8. **Key rotation.** Run `pnpm secrets:rotate` with a new key and the old one as previous.
   The OAuth tokens and client secret get the new key id, and the source still connects.

## Manual check on a real provider (optional, before R12's guide)

On a stable deployment URL, connect one public OAuth-only MCP server that supports dynamic
registration. Then sign out, and confirm at the provider that access was removed. Don't take
screenshots while tokens or secrets are displayed anywhere (they never should be).
