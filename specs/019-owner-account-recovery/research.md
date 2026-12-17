# Research: Owner account recovery

Code facts were read from this repo and its installed packages on 2026-11-29. Resend facts come from its documentation the same day and have not been tried live.

## R1 Better Auth's built-in reset

**Decision**: don't use it. Write a small service, and disable the built-in password endpoints.

**Rationale**, from `better-auth` 1.7.12 `api/routes/password.mjs`, `update-user.mjs`, `utils/password.mjs` and the Drizzle adapter:

- Each request creates another token and leaves earlier ones valid (FR-004 wants only the newest). Changing the password doesn't revoke them.
- The token is part of `verification.identifier`, plain unless `storeIdentifier` is set (FR-007).
- Reset calls `runWithTransaction`, but the adapter's `transaction` option defaults to false and this repo doesn't set it, so the steps aren't atomic (FR-008).
- For an unknown address the request does less work, and it awaits sending unless a background handler is set (FR-003).
- The link carries the token in a URL path, so it reaches server logs (FR-007).
- `/change-password` lets the caller omit `revokeOtherSessions`, and with it replaces the current session too (US3 keeps it).
- `disabledPaths` compares exact normalized paths and answers 404. `GET /reset-password/:token` can't be listed that way; it is harmless because no built-in token is ever issued.

**Alternatives considered**: configuring `storeIdentifier`, `transaction`, `revokeSessionsOnPasswordReset` and a background handler fixes some points, but not single-link, revoke-on-change or the URL token. Turning on adapter transactions would also change every other auth operation.

## R2 Where the token travels

**Decision**: URL fragment, then POST body.

**Rationale**: fragments aren't sent in requests or `Referer`. Opening the link changes nothing, so scanners and previews can't use it up. The page replaces the history entry at once.

**Found while building (PR3)**: the root layout loads Vercel Analytics on every production page, and it reports page addresses. `SiteAnalytics` doesn't load it on the reset page, drops events from it, and removes fragments from every other event. Whether the hosted script includes fragments wasn't tested; it isn't relied on.

**Alternatives considered**: query or path (reaches logs); a typed code (short enough to guess, needs lockout).

## R3 Single link and revocation

**Decision**: one row, upserted. Store SHA-256 of a 32-byte random token and SHA-256 of the current password hash. Consumption re-checks both in the transaction that changes the password.

**Rationale**: a single row makes "only the newest" structural. The fingerprint covers every way the password can change, including SQL. A fast hash is right for a 256-bit random token. The fingerprint reveals nothing to someone who can already read the password hash.

## R4 Uniform response

**Decision**: validate, apply the per-client limit, return 202, continue in `after()` (already used by `lib/server/queue.ts`).

**Rationale**: no work before the response depends on the address. If the instance dies first, no message is sent and the owner can ask again. A queue would be more durable but needs setup a self-hoster may not have.

## R5 Limits

**Decision**: a ledger with rolling counts, taken under a transaction-scoped advisory lock per kind. Rows over 24 hours old are pruned on write. Refused events aren't recorded.

**Rationale**: `consumeRateLimit` uses fixed windows, so 3 an hour allows 6 in a few minutes; its keys also require an owner and an allowed action, and its limits can be raised by environment variables. FR-009's limits are constants.

| Kind             | Limit                                                                    |
| ---------------- | ------------------------------------------------------------------------ |
| `reset_request`  | 5 per hour per client; 200 per hour in total                             |
| `reset_failure`  | 20 per hour per client; 1000 per hour in total (failed submissions only) |
| `reset_email`    | 3 per hour and 10 per day                                                |
| `test_email`     | 3 per hour                                                               |
| `change_attempt` | 5 per 15 minutes                                                         |

A valid token is never refused by the failure limit, so nobody can block the owner's own link. Over the total request limit, the response is still 202 and nothing happens.

The client address follows `lib/server/demo/visitor.ts`: trusted on Vercel, or elsewhere only with `ACCOUNT_TRUST_FORWARDED_FOR=1`; otherwise all clients share one bucket. It is stored as an HMAC. Sign-in limits are separate and unchanged.

## R6 Sending through the guard

**Decision**: `guardedFetch` with a new `maxRedirects: 0`, a 10-second timeout and a bounded response. No retries.

**Rationale**: `guardedFetch` (`lib/server/ssrf.ts`) re-checks each hop for private addresses but passes the same `init`, including `Authorization`, to the next host. That is fine for knowledge URLs, which carry no credentials, and unsafe for a key.

## R7 Resend

**Decision**: `POST https://api.resend.com/emails` with a bearer key and JSON `from`, `to`, `subject`, `text`. Plain text only. An `Idempotency-Key` per message. Any 2xx counts as accepted.

**Rationale and sources**:

- [Send email](https://resend.com/docs/api-reference/emails/send-email): fields and `{ "id" }` response. The success status isn't stated, hence any 2xx. No User-Agent requirement is stated; we send `persona-studio`.
- [Errors](https://resend.com/docs/api-reference/errors): 401/403 key or sender problem, 429 rate or quota, 5xx. They map to four fixed messages; raw text is dropped.
- [Shared sender](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain): delivers only to the account's own address, for testing.
- [Tracking](https://resend.com/docs/dashboard/domains/tracking): off by default, set per domain.
- [Vercel integration](https://vercel.com/marketplace/resend): adds `RESEND_API_KEY`. Seen at install, 2026-12-17: it requires a domain you own, so it doesn't fit the shared sender; for that, make a key at resend.com.
- [Pricing](https://resend.com/pricing): free plan 3,000 a month and 100 a day.

**To confirm live (V8)**: the exact shared sender address (`onboarding@resend.dev` is assumed; the pages read don't show it), the success status, and delivery. How long Resend keeps message content wasn't found.

**Alternatives considered**: the Resend SDK (a new dependency for one request); HTML mail (no need, more to review).

## R8 When email counts as set up

**Decision**: all of: `RESEND_API_KEY` set; `authBaseUrl()` set and https, with no exception for localhost (owner, 2026-11-29); on Vercel, `VERCEL_ENV` is `production`; and the review gate is on. The gate covers all three messages. Reset also needs an owner. `ACCOUNT_EMAIL_FROM` optionally sets the sender.

**Rationale**: `appOrigin()` falls back to per-deployment and localhost addresses, so it isn't used. The checks run in the sender too, so a missed route check can't send.

## R9 The command

**Decision**: `pnpm owner:reset-password`, run with `tsx --conditions=react-server` like `secrets:rotate`, using the same password service. It needs a terminal, always prompts for the connection string (hidden), shows host and database, and asks for the owner's address before the new password.

**Rationale**: always prompting avoids acting on whichever database a local `.env` points to. A prototype of these prompts was tested on 2026-11-29 against PGlite; its Neon connection wasn't. The prototype doesn't end sessions; the command must.

## R10 Who writes the password

**Decision**: `password.ts` updates the owner's credential row by id and deletes sessions in one `db.transaction`, locking the row and re-checking the hash it was verified against. Hashing happens before the transaction, after the token or current password has been checked.

**Rationale**: the Neon driver in use supports transactions (`lib/server/db/client.ts`). Checking first means a bad token can't make the server do password hashing. Re-checking under the lock makes concurrent changes resolve to one winner.
