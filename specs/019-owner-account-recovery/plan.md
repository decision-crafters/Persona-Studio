# Implementation Plan: Owner account recovery

**Branch**: `docs/019-owner-account-recovery` | **Date**: 2026-11-29 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/019-owner-account-recovery/spec.md`

## Summary

A locked-out owner gets a single-use link by email (Resend) and sets a new password. Email is optional. The owner can also change the password in Settings, and a deployer without email can run `pnpm owner:reset-password`.

The password, token and session work is the project's own small service, not Better Auth's built-in reset. In the installed 1.7.12 and this repo's configuration, the built-in flow does not meet FR-004, FR-007 or FR-008 ([research.md](./research.md) R1). Better Auth still hashes and verifies passwords and owns sign-in and sessions.

## Technical Context

**Language/Version**: TypeScript, Node.js 24 (Next.js 16 App Router).

**Primary Dependencies**: none new. Better Auth 1.7.12 (hash, verify, sessions), Drizzle, the 009 outbound guard, Resend's HTTP API.

**Storage**: Postgres. Two small tables in migration `0024` ([data-model.md](./data-model.md)).

**Testing**: Vitest unit and integration (PGlite, fake sender), Playwright with axe. CI sends no real email. PGlite has one connection, so real races are also run by hand on a Neon branch (quickstart V5).

**Target Platform**: Vercel production, or any Node host. Off on Vercel previews.

**Project Type**: single Next.js application.

**Performance Goals**: the reset request answers without waiting for lookups or sending (SC-003).

**Constraints**: no new required variable; no secret in logs, arguments or URLs sent to a server; links only from the configured site address.

**Scale/Scope**: one owner; at most 10 reset messages a day.

## Constitution Check

_GATE: passed before research and re-checked after design._

| Principle            | How the plan meets it                                                                                         | Result |
| -------------------- | ------------------------------------------------------------------------------------------------------------- | ------ |
| I Open governance    | Public spec; works with no contributor's account or service                                                   | Pass   |
| II Solo-first        | Optional, off without a key. The deploy button and its required values don't change                           | Pass   |
| III Grounded         | Not touched                                                                                                   | Pass   |
| IV User approves     | No model, tool or run can send. An import-boundary test enforces it (FR-012)                                  | Pass   |
| V Privacy            | Key only from the environment; token and client address stored only as hashes; synthetic test data            | Pass   |
| VI Provider-agnostic | Concerns models; not touched                                                                                  | Pass   |
| VII Serverless       | All state and limits in Postgres; versioned migration; `after()` loss is safe because the owner can ask again | Pass   |
| VIII Accessible      | Forms follow the sign-in form; axe, keyboard and 360 px checks                                                | Pass   |
| IX Tested boundaries | Tests first; threat rows AC1–AC10 with removal checks; gated until the owner's review                         | Pass   |

## Design decisions

- **D1 Own reset service (R1).** `disabledPaths` turns off `/change-password`, `/request-password-reset`, `/reset-password`, `/set-password` and `/verify-password`, so there is one path to each change.
- **D2 Token in the fragment (R2).** The link is `/sign-in/reset#token=…`. Browsers don't send fragments to servers or in `Referer`, and opening the page does nothing. The page reads it, removes it from the address bar and sends it in the POST body.
- **D3 One usable link (R3).** A single-row table holds the token's hash, its expiry and a fingerprint of the password at issue. Any later password change, by any route, invalidates the link.
- **D4 Uniform response (R4).** The route checks origin, shape and the per-client limit, answers 202, and does everything that depends on the address in `after()`.
- **D5 Rolling limits (R5).** One ledger, counted over the last hour or day under a lock. Fixed windows would allow 6 messages around an hour boundary and break SC-004.
- **D6 Refuse redirects when sending (R6).** `guardedFetch` follows redirects and resends the same headers, which could carry the Resend key to another host. It gains `maxRedirects` (default 5, so existing callers don't change), and the sender passes 0.
- **D7 Review gate.** `ACCOUNT_RECOVERY_REVIEWED = false` keeps every message and the reset routes off until the owner's review is recorded, following `ARTIFACT_PROPOSALS_REVIEWED`.

## Project Structure

### Documentation (this feature)

```text
specs/019-owner-account-recovery/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/recovery.md
├── checklists/requirements.md
└── tasks.md              # /speckit-tasks, not created here
```

### Source Code (repository root)

```text
lib/
├── password-rules.ts                  # 10–128, shared by forms and server
└── server/
    ├── account/
    │   ├── config.ts                  # is email set up, sender, site address, review gate
    │   ├── password.ts                # the only writer of the owner's password
    │   ├── reset.ts                   # issue and consume links
    │   ├── limits.ts                  # rolling limits
    │   ├── email.ts                   # Resend sender, three fixed messages
    │   └── client-key.ts              # hashed client address (016's rule)
    ├── actions/account.ts             # change password, test message (withOwner)
    ├── auth.ts                        # disabledPaths
    ├── ssrf.ts                        # maxRedirects
    └── db/schema.ts
app/
├── (auth)/sign-in/forgot/page.tsx
├── (auth)/sign-in/reset/page.tsx      # no-store, Referrer-Policy: no-referrer
└── api/account/{reset-request,reset}/route.ts
components/auth/                       # forgot, reset and change-password forms
components/settings/account-email.tsx
scripts/owner-reset-password.ts
drizzle/0024_owner_account_recovery.sql
docs/account-recovery.md
tests/{unit,integration,e2e}/
```

**Structure Decision**: one folder, `lib/server/account/`. `email.ts` and `reset.ts` may be imported only from that folder, the two routes and `actions/account.ts`; a test checks the import graph.

## Delivery

| PR  | Content                                                                            | Story      |
| --- | ---------------------------------------------------------------------------------- | ---------- |
| 1   | Tables, password service, limits, disabled paths, password rules                   | Foundation |
| 2   | `maxRedirects`, sender, Settings status and test message, setup guide              | US2 (P1)   |
| 3   | Forgot and reset pages and routes, sign-in text, password-changed notice; gate off | US1 (P1)   |
| 4   | Change password in Settings                                                        | US3 (P2)   |
| 5   | `pnpm owner:reset-password` and its guide section                                  | US4 (P3)   |
| 6   | Removal checks and threat rows; owner's review; gate on; live check (SC-001)       | Release    |

PRs 4 and 5 depend only on PR 1, except that PR 4's notice needs PR 2. Either can be dropped without affecting email reset. PR 5 could move ahead of 2–4 if a supported way back in is wanted sooner. Until PR 3, the sign-in text gains only the guide link once the guide has a working method.

## Threat rows

Added to 009's threat model in PR 6; tests come with each PR.

| ID   | Risk                                                          | Control                                                             |
| ---- | ------------------------------------------------------------- | ------------------------------------------------------------------- |
| AC1  | Reset form reveals the owner's address                        | D4                                                                  |
| AC2  | Token guessed, or taken from the database                     | 256-bit random, SHA-256 at rest, 30 minutes                         |
| AC3  | Link reused, raced, superseded, or alive after a change       | D3; conditional delete in the password transaction                  |
| AC4  | Token leaks in logs, referrers, history or scanners           | D2; nothing logs bodies; page headers; analytics is off on the page |
| AC5  | Forged host puts the link on another site                     | Configured address only                                             |
| AC6  | Inbox flooded, or limits overshot                             | D5                                                                  |
| AC7  | Model or tool causes a message or chooses its text            | Import boundary; fixed messages; recipient read from the database   |
| AC8  | Provider key exposed                                          | Environment only; D6; raw provider errors dropped                   |
| AC9  | Old sessions survive, or a built-in path bypasses these rules | Sessions deleted in the same transaction; `disabledPaths`           |
| AC10 | Preview or unreviewed deployment sends                        | `config.ts` checks in the sender as well as the routes              |

**Residual risks for the owner's review:**

1. Whoever controls the inbox can take the studio.
2. Someone who knows the owner's address can replace an outstanding link, or use up the day's 10 messages. The command remains as a way in.
3. A sign-in with the old password that passed its check just before the reset committed could create a session just after it. The window is milliseconds (about 80 ms, the sign-in's scrypt check, per the T054 review) and can't be closed without changing Better Auth's sign-in. The owner can end it by changing the password again.
4. Resend processes the message and link. Click tracking would rewrite the link through a tracking host. It is off by default and controlled per domain; the guide says to leave it off.

## Complexity Tracking

| Addition                        | Why needed                              | Simpler alternative rejected because                                                     |
| ------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------- |
| Own reset service               | FR-004, FR-007, FR-008                  | Built-in: several live links, plain tokens by default, no transaction as configured (R1) |
| Two tables                      | One usable link; rolling limits         | `verification` allows many links; `rate_limit_counters` has fixed windows (R5)           |
| `maxRedirects` on the 009 guard | Keeps the key from following a redirect | A separate fetch would bypass the guard (FR-013)                                         |
