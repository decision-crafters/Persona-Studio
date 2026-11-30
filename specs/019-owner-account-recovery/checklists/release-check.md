# Release check: 019 Owner account recovery

**Created**: 2026-11-30 · **Base**: `ab9e7d1`

| Step                                                          | State                                                                                          |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| T051 threat rows AC1–AC10                                     | Done                                                                                           |
| T052 removal checks                                           | 28 of 28 fail as they should. AC3 and AC6 stay open for T053                                   |
| T053 races on a throwaway Neon branch                         | **Not run.** Needs the owner's approval; the owner runs it, since it takes a connection string |
| T054 owner's recorded review of PR1–PR5                       | **Not done.** Email stays off until it is                                                      |
| T055 gate on, T056 browser tests, T057 docs, T058 full checks | Not started (after T054)                                                                       |
| T059 live check with Resend                                   | Not started (after T055 merges)                                                                |

## Races (T053)

`pnpm account:races` runs seven races over two connection pools, 10 rounds each, then two with a lock removed, which must break. It refuses a database that holds any row.

**Rehearsal, 2026-11-30**, on a temporary local PostgreSQL 14 with node-postgres, synthetic rows only, deleted afterwards (2 of 387 migration statements, for the missing vector extension, were skipped): three runs, every race held. Without the limit's lock all 30 takes succeeded instead of 3; without the password row's lock two to four of four changes were reported as done. Removing each control in the source (the limit's lock, the row lock, the row lock's re-check, the link's deletion with its fingerprint, ending sessions) made a race fail.

This shows the locks work on real connections. It is not Neon or its driver, so T053 and rows AC3 and AC6 stay open.

To run it on Neon (the owner):

1. In Neon, create a **schema-only** branch, for example `test/019-races`. If schema-only isn't offered, delete nothing and stop: the script refuses a branch that holds data.
2. In a terminal: `npx -y pnpm@12.3.4 account:races`. Paste that branch's connection string (hidden), then type `throwaway`.
3. Record the result here, with no connection details, and delete the branch.

## For the owner's review (T054)

| PR      | What to read                                                           |
| ------- | ---------------------------------------------------------------------- |
| PR1 #29 | `lib/server/account/password.ts`, `limits.ts`                          |
| PR5 #30 | `lib/server/account/reset-command.ts` (used on production, 2026-11-29) |
| PR2 #35 | `lib/server/account/email.ts`, `config.ts`                             |
| PR3 #36 | `lib/server/account/reset.ts`, `lib/site-analytics.ts`                 |
| PR4 #38 | `lib/server/account/change.ts`                                         |

No independent or automated review has been done: the code and its tests have the same author, and Doomer returned no findings for #29 and ran no new review for the others (#30's description says otherwise).

Residual risks, accepted on 2026-11-29 (spec Clarifications), to confirm:

1. Whoever controls the owner's inbox can take the studio.
2. Someone who knows the owner's address can use up the day's 10 messages, or replace an outstanding link. The recovery command remains.
3. A sign-in with the old password that passed its check just before a reset can leave a session alive. Changing the password ends it.
4. Resend handles the message and the link. Click tracking must stay off.
