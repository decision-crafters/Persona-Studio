# Contract: Account recovery

## `POST /api/account/reset-request` (public)

Body `{ "email": string }`, JSON, at most 1 KB.

| Case                                        | Response                                      |
| ------------------------------------------- | --------------------------------------------- |
| Cross-site                                  | 403 (existing `crossSiteRefusal`)             |
| Reset not available (FR-001, gate, preview) | 404                                           |
| Not an email address                        | 400 `{ error: { code: "invalid" } }`          |
| Per-client limit                            | 429 `{ error: { code: "rate_limited" }}`      |
| Anything else, matching or not              | 202 `{ ok: true }`, `Cache-Control: no-store` |

None of these depends on whether the address matches. After the response: compare the address (trimmed, case-insensitive) with the stored owner address, take a `reset_email` slot, replace the link, send.

## `POST /api/account/reset` (public)

Body `{ "token": string, "password": string }`, JSON, at most 2 KB.

| Case                                            | Response                                      |
| ----------------------------------------------- | --------------------------------------------- |
| Cross-site / not available                      | 403 / 404                                     |
| Failure limit, token not valid                  | 429                                           |
| Token wrong, expired, used, superseded, revoked | 400 `invalid_link`, the same for every cause  |
| Token valid, password breaks the rules          | 400 `invalid_password`; the link stays usable |
| Success                                         | 200 `{ ok: true }`; no session cookie is set  |

## Server actions (`withOwner`)

- `changePassword({ currentPassword, newPassword })`: ok, or the shared codes `invalid_input` (with `issues.field` `newPassword` or `currentPassword`), `rate_limited`, `conflict`. 5 attempts in 15 minutes; an attempt is spent only when a current password is checked. Ends every session except the caller's.
- `sendTestEmail()`: takes no input. ok, or the shared codes `provider_not_configured` (email isn't available), `rate_limited`, and `provider_unavailable` with a message for each case: the sender was refused, the provider's own limit, or no answer.

`getAccountEmailStatus` (page data): `{ setUp: boolean, sharedSender: boolean }`. Never the key or sender account.

## Messages (plain text, fixed)

The only variables are the link and the site address, both from configuration.

| Message          | Subject                              | Contains                                                            |
| ---------------- | ------------------------------------ | ------------------------------------------------------------------- |
| Reset link       | Reset your Persona Studio password   | the link, 30 minutes, once only, ignore it if you didn't ask        |
| Password changed | Your Persona Studio password changed | when, no link, what to do if it wasn't you (see the recovery guide) |
| Test             | Persona Studio test message          | email is working for this studio                                    |

## Built-in endpoints

`/api/auth/change-password`, `/request-password-reset`, `/reset-password`, `/set-password` and `/verify-password` answer 404.

## Environment (all optional)

| Name                          | Meaning                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------- |
| `RESEND_API_KEY`              | Turns email on. Set by the Resend integration                                   |
| `ACCOUNT_EMAIL_FROM`          | Sender on a verified domain. Default: Resend's shared sender (testing only)     |
| `ACCOUNT_TRUST_FORWARDED_FOR` | `1` trusts `X-Forwarded-For` off Vercel, for a host behind a proxy that sets it |

## `pnpm owner:reset-password`

No arguments. Terminal required. Prompts: connection string (hidden), shows host and database, shows the owner's address, type it to confirm, new password twice (hidden). Exit 0 changed; 1 nothing changed, with the reason, or the change couldn't be confirmed (it says which); 2 no terminal. Never prints secrets or raw database errors.
