# Release check: 019 Owner account recovery

**Created**: 2026-11-30 · **Base**: `ab9e7d1`

| Step                                    | State                                                                                                                                                                                          |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T051 threat rows AC1–AC10               | Done                                                                                                                                                                                           |
| T052 removal checks                     | 28 of 28 fail as they should (2026-11-30). AC3 and AC6 closed with T053                                                                                                                        |
| T053 races on a throwaway Neon branch   | **Passed** 2026-12-14 on Neon: every race held, both locks shown to matter. AC3 and AC6 closed                                                                                                 |
| T054 owner's recorded review of PR1–PR5 | **Done** 2026-12-14: [accepted with follow-ups](https://github.com/decision-crafters/Persona-Studio/pull/40#issuecomment-7708320293) (on #40). Email stays off until T055                      |
| T055 flood kept off the lock, gate on   | **Done** in #147: option A, the owner's choice; email reset on (`config.ts`). [Accepted with follow-ups](https://github.com/decision-crafters/Persona-Studio/pull/147#issuecomment-7709909834) |
| T056 browser tests                      | **Done** in this PR: `tests/e2e-recovery/account-recovery.spec.ts` on its own test server (`playwright.recovery.config.ts`), run by `pnpm test:e2e`                                            |
| T057 docs                               | **Done** in this PR: README, SECURITY, CHANGELOG; the sign-in page and `.env.example` no longer say email reset is coming                                                                      |
| T058 full checks                        | **Done** 2026-12-14 on `main` `fedc9ab`: every CI command passed; see "Full checks (T058)"                                                                                                     |
| T059 live check with Resend             | **Deferred** 2026-12-17 until after the release (owner); see "T059 (deferred)"                                                                                                                 |

## Races (T053)

`pnpm account:races` runs seven races over two connection pools, 10 rounds each, then two with a lock removed, which must break. It refuses a database that holds any row.

**Rehearsal, 2026-11-30**, on a temporary local PostgreSQL 14 with node-postgres, synthetic rows only, deleted afterwards (2 of 387 migration statements, for the missing vector extension, were skipped): three runs, every race held. Without the limit's lock all 30 takes succeeded instead of 3; without the password row's lock two to four of four changes were reported as done. Removing each control in the source (the limit's lock, the row lock, the row lock's re-check, the link's deletion with its fingerprint, ending sessions) made a race fail.

~~This shows the locks work on real connections. It is not Neon or its driver, so T053 and rows AC3 and AC6 stay open.~~ Superseded by the Neon run below.

To run it on Neon (the owner):

1. In Neon, create a **schema-only** branch, for example `test/019-races`. If schema-only isn't offered, delete nothing and stop: the script refuses a branch that holds data.
2. In a terminal: `npx -y pnpm@12.3.4 account:races`. Paste that branch's **pooled** connection string, the kind production uses (hidden), then type `throwaway`.
3. Record the result here, with no connection details, and delete the branch.

**Neon run, 2026-12-14** (T053), by the owner, at `main` `e76b2d9`, on a throwaway, schema-only branch of the deployment's Neon project, through its pooled address with production's driver (queries over HTTP, transactions over a WebSocket). Production hadn't run migration 0028 yet, so it was applied to the branch first; nothing was applied to production. The script found the branch empty and the owner typed `throwaway`. Default isolation: read committed.

| Race                                         | Result                                          |
| -------------------------------------------- | ----------------------------------------------- |
| One link, submitted 8 times at once          | held, 10 rounds                                 |
| Four links requested at once                 | held, 10 rounds                                 |
| A link used while a new one is issued        | held, 10 rounds                                 |
| A reset and a password change at once        | held, 10 rounds                                 |
| Four password changes at once                | held, 10 rounds                                 |
| 20 reset requests at once, from 20 clients   | held, 10 rounds                                 |
| 30 takes of one limit at once                | held, 10 rounds                                 |
| The limit's lock removed (must break)        | broke: round 1, 30 takes succeeded instead of 3 |
| The password row's lock removed (must break) | broke: round 1, 2 changes were reported as done |

Exit: "PASSED: every race held, and both locks are shown to matter." The script deleted its test rows. Rows AC3 and AC6 are closed; the removed-lock checks are logged in `specs/009-security-hardening/reviews/removal-checks.md`. The branch deletes itself after a day unless the owner deletes it sooner.

## Flood (T055)

The owner's choice (2026-12-14): **A**, a check before the lock, because it protects every deployment and CI can removal-check it; **B**, an edge rate limit, only as an optional extra in `docs/account-recovery.md`, because it depends on each deployer's dashboard and plan and so can't be the control the gate relies on.

- **Check before the lock** (`lib/server/account/limits.ts`): a plain read, with no transaction and no lock, refuses a request already over a limit. It checks the client's own limit before the studio-wide one. Only a request that could succeed takes the lock, and it checks again under it.
- **Lock timeout**: `set local lock_timeout = '2000ms'` before the lock. A wait past it is refused as the studio-wide limit (fail closed: the reset form gives its usual answer and sends nothing), and the transaction ends, so the connection goes back to the pool.
- **What it doesn't fix**: once the whole studio reaches 200 reset requests in an hour, further requests are answered as usual but send nothing, so a flood from many addresses can hold up the owner's own request for up to an hour. Checking per client first doesn't change that. The recovery command (`pnpm owner:reset-password`) is the fallback, and the guide now says so.
- **Tests** (CI): `integration/account-limits-flood.test.ts`, 7 tests. PGlite has one connection, so no real lock wait can happen in CI.
- **Real Postgres** (`pnpm account:races`): two new checks. While one pool holds the reset-request lock, 12 requests on the other pool (10 connections) must all give up within two timeouts, so each wait ended and gave its connection back; with the timeout removed they must still be waiting. Rehearsed 2026-12-14 on a temporary local PostgreSQL 14 with node-postgres (synthetic rows only, deleted afterwards): every race held, and 12 waits gave up in 4027 ms; without the timeout all 12 were still waiting after 7027 ms; exit 0. It isn't Neon or its driver; a Neon run isn't required for T055, and can be added with the next one.

The owner's [#147 review](https://github.com/decision-crafters/Persona-Studio/pull/147#issuecomment-7709909834) accepted T055 with follow-ups:

1. The lock-wait check on Neon with its driver: at the next race run. Open.
2. T056–T059. T056 (browser tests), T057 (docs) and T058 (full checks) done; T059 deferred until after the release (owner, 2026-12-17).
3. The guide said a visitor past their own 5 requests gets the usual answer; they get 429 "Too many attempts". Fixed (follow-up PR).
4. The race script's lock-wait check: hex client keys that fit `account_events_client_key`, rejection handlers attached as each wait starts, a lock holder that fails can't leave it waiting, the holder always released, and each waiter must have been refused for a pass; an error, including one after the lock is released, is reported by name. CodeRabbit's four comments on #147 asked for the same. Fixed (follow-up PR); rehearsed again on local PostgreSQL 14, 2026-12-14: every race held, 12 waits gave up in 4024 ms, all 12 still waiting after 7026 ms without the timeout, exit 0.
5. The routes test that passed only because tests have no email key: renamed, and the key set empty explicitly. Fixed (follow-up PR).
6. This review linked in the T055 row; the gate test now requires the #40 review comment itself. Done (follow-up PR).

## Full checks (T058)

Run 2026-12-14 on `main` at `fedc9ab` (after #152), locally on macOS with Node 22.13.0 and pnpm 12.3.4. No `RESEND_API_KEY`, `ACCOUNT_EMAIL_FROM` or `BETTER_AUTH_URL` in the environment and no `.env` file, so everything but the recovery suite ran as a deployment with no email set up.

| Command                                | Result                                                                    |
| -------------------------------------- | ------------------------------------------------------------------------- |
| `pnpm format:check`                    | clean                                                                     |
| `pnpm typecheck`                       | clean                                                                     |
| `pnpm lint`                            | clean                                                                     |
| `pnpm design:check`                    | DESIGN.md and the generated styles agree                                  |
| `pnpm test:unit`                       | 136 files, 1354 passed                                                    |
| `pnpm test:integration`                | 185 files, 1353 passed                                                    |
| `pnpm build`                           | compiled                                                                  |
| `pnpm test:e2e`, main suite            | 64 passed, 48 skipped (desktop- or mobile-only specs, as in CI), 0 failed |
| `pnpm test:e2e`, recovery suite (T056) | 10 passed (5 on desktop, 5 at 360 px)                                     |
| `pnpm threat-model:status --release`   | 162 rows: 160 closed, 2 accepted (I4, D4), 0 open                         |
| `pnpm licence:check`                   | 615 packages: 611 allowed, 4 accepted, 0 flagged                          |

**SC-005** (a deployment with no email set up needs no extra values and passes every existing check): the main e2e suite's server has no email key and needed no new value; every check above passed. On that server, `sign-in.spec.ts` checks the sign-in page says "Email reset isn't set up for this studio" with no reset link, and that `/sign-in/forgot` and `/sign-in/reset` send a visitor back to sign-in (quickstart V1). `integration/account-reset-routes.test.ts` checks both API routes answer 404 without a key, and `unit/account-config.test.ts` that email is off with no key ("no key"), which is the status Settings shows.

~~Still to confirm on the real deployment, with T059: the same studio, deployed from this `main` with no key, works as before and applies migration 0028 in its build (`scripts/migrate.mjs`).~~ Confirmed 2026-12-17 on the DC deployment (`persona-studio-dc`, built from `1a2626c`) with no email key: its build log shows `[migrate] migrations applied`, the studio loads, and Settings → Account says email reset is not available for this studio.

## T059 (deferred)

The owner deferred the live check with Resend until after the release (2026-12-17). Email reset stays off on the deployment until a key is added, which SC-005 above covers, so the release does not wait on T059. It resumes once the owner chooses a sender, and the Vercel team's billing is settled:

- **A:** their own domain, verified in Resend, with `ACCOUNT_EMAIL_FROM` on it; or
- **B:** a Resend account made at resend.com with the same address the owner signs in with, using the shared sender, with `RESEND_API_KEY` added to the project by the owner.

Found while starting it: the Vercel Marketplace Resend integration asks for a domain at install ("you must own a domain to be able to send"), so it suits A only. The guide's step 1 now says so; research R7 is noted. The rest of T059 (test message, a full reset, sender, provider status and elapsed time, R7's open points) is unchanged.

## Browser tests (T056)

`pnpm test:e2e` now runs a second Playwright config, `playwright.recovery.config.ts`, after the main suite. It starts a server of its own: a fresh embedded database, a fake email key, and `BETTER_AUTH_URL` set to `https://studio.recovery.test` (a reserved name). The app's https-only rule is unchanged: no http exception was added.

Checked first that the setup works (2026-12-14, production build on `main` `3896356`): the sign-up API creates the synthetic owner; Better Auth refuses a sign-in whose origin is `http://localhost` (403) and accepts one from the https address, which sets a `__Secure-` session cookie that Chromium keeps on localhost; the forgot and reset pages load; another address gets 202 and a made-up link gets `invalid_link`. So the spec signs in through the API and hands the cookie to the browser.

The server never reaches the provider. A reset request that names the owner's address is answered by the spec (202, as the server answers) and never sent; other addresses go to the server, which has nothing to send. The reset route only sees a made-up link, which it refuses; the success case is answered by the spec, and the integration tests cover a real reset. Settings' test message is never pressed.

Covered, on desktop (1280 px) and at 360 px, each with axe (no serious or critical) and no sideways scrolling:

- The sign-in page links to the form.
- The same answer for another address and for the owner's, by keyboard; an empty field keeps focus.
- A link that doesn't work: the token leaves the address bar and history at once; it goes only in the reset request's body, with no `Referer`; no request address or `Referer` holds it; analytics isn't requested on the page.
- A link that works: the form's own checks, the success message with focus on its heading, and no token in any request after leaving the page.
- Settings → Account shows email as set up, with the shared-sender note.

Removal checks (production build each time, desktop): the address bar not cleared (`lib/reset-token-reader.ts`): 1 failed; analytics allowed on the reset page (`lib/site-analytics.ts`): 1 failed. Both restored and checked by SHA-256 (`b12bf95a…`, `07d0a5c4…`).

## Review of #40 and the T054 reading list (2026-11-30)

Supplied by the owner, at `0cff607`: no blockers, four should-fix items, five nits. The reviewer ran the unit tests and the account integration tests. It isn't the owner's recorded review (T054).

| Finding                                                    | Result                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 the race script didn't use production's driver settings | Fixed: queries over HTTP, transactions over a WebSocket; asks for the pooled address                                                                                                                                                                              |
| S2 any error read as a failed race                         | Fixed: only a race's own complaint is a failure; anything else is an error, exit 3                                                                                                                                                                                |
| S3 the locks assumed READ COMMITTED                        | **Confirmed and fixed.** With the database's default at REPEATABLE READ, 22 of 30 sends went through instead of 3 (PostgreSQL 14). Both transactions now state their level; every race holds with the default at read committed, repeatable read and serializable |
| S4 clean-up deleted whole tables                           | Fixed: deletes only what the run made, and the harness itself refuses a database with rows (tested: nothing changes)                                                                                                                                              |
| N1 AC2 overclaimed                                         | Reworded                                                                                                                                                                                                                                                          |
| N2 a flood queues on one lock                              | Done in T055: a lock-free check first, and a 2 s lock timeout                                                                                                                                                                                                     |
| N3 one shared limit without a trusted address              | Documented in the guide                                                                                                                                                                                                                                           |
| N4 older Node                                              | The script says it needs Node 24                                                                                                                                                                                                                                  |
| N5 tool connections survive a reset                        | Documented in the guide                                                                                                                                                                                                                                           |

## For the owner's review (T054)

| PR      | What to read                                                           |
| ------- | ---------------------------------------------------------------------- |
| PR1 #29 | `lib/server/account/password.ts`, `limits.ts`                          |
| PR5 #30 | `lib/server/account/reset-command.ts` (used on production, 2026-11-29) |
| PR2 #35 | `lib/server/account/email.ts`, `config.ts`                             |
| PR3 #36 | `lib/server/account/reset.ts`, `lib/site-analytics.ts`                 |
| PR4 #38 | `lib/server/account/change.ts`                                         |

~~No independent or automated review has been done: the code and its tests have the same author, and Doomer returned no findings for #29 and ran no new review for the others (#30's description says otherwise).~~ The owner reviewed PR1–PR5 on 2026-12-14 at `main` `e76b2d9` (T054, [review on #40](https://github.com/decision-crafters/Persona-Studio/pull/40#issuecomment-7708320293)): accepted with follow-ups, with removal checks of their own. A separate read of this list (#40, 2026-11-30) came before it. No automated review was done (Doomer returned nothing for #29 and #30), and neither is a security audit.

The review's follow-ups:

1. T053 recorded and AC3 and AC6 closed: done in #145 ([its review](https://github.com/decision-crafters/Persona-Studio/pull/145#issuecomment-7708505229)).
2. T055: the owner chose option A, a check before the lock, with the edge rate limit (B) described in the guide as an optional extra. Done; see "Flood (T055)" below.
3. This record: the review linked, the line above corrected, T052 ticked (#145) and risk 3's window given as about 80 ms. Done.

Residual risks, accepted on 2026-11-29 (spec Clarifications), ~~to confirm~~ confirmed against the code in the T054 review:

1. Whoever controls the owner's inbox can take the studio.
2. Someone who knows the owner's address can use up the day's 10 messages, or replace an outstanding link. The recovery command remains.
3. A sign-in with the old password that passed its check just before a reset can leave a session alive. The window is about 80 ms, the sign-in's scrypt check. Changing the password ends it.
4. Resend handles the message and the link. Click tracking must stay off.
