---
description: "Tasks for 019 owner account recovery"
---

# Tasks: Owner account recovery

**Input**: Design documents from `specs/019-owner-account-recovery/` ([plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/recovery.md](./contracts/recovery.md), [quickstart.md](./quickstart.md))

**Prerequisites**: the owner's acceptance of the plan's residual risks and default limits (T001).

**Tests**: required (constitution IX, AGENTS.md "Tests first"). Each test task is written first and seen failing before its implementation.

**Organization**: grouped by user story. Both P1 stories are needed for release; US2 comes first because US1 sends through it. PR slices follow [plan.md](./plan.md):

- **PR1:** Phases 1–2
- **PR2:** Phase 3 (US2)
- **PR3:** Phase 4 (US1), gate off
- **PR4:** Phase 5 (US3)
- **PR5:** Phase 6 (US4)
- **PR6:** Phase 7 (removal checks, review, gate, live check)

No task installs a dependency. Agents never handle the Resend key. All addresses and passwords in tests are synthetic.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1–US4 from spec.md

---

## Phase 1: Setup

- [x] T001 Record the owner's answers on the four residual risks, the 30-minute expiry and the limits in `specs/019-owner-account-recovery/spec.md` (Clarifications). Stop if a risk is rejected.
- [x] T002 Run the full CI command set from `AGENTS.md` on `main` and record the baseline counts in the PR1 description; run `/speckit-roadmap-brief` and save its report under `specs/019-owner-account-recovery/roadmap-reviews/`.

---

## Phase 2: Foundational (blocks every story)

### Tests first

- [x] T003 [P] Unit tests in `tests/unit/password-rules.test.ts`: 9 refused, 10 and 128 accepted, 129 refused, and the same limits as Better Auth's configuration in `lib/server/auth.ts` (FR-019).
- [x] T004 [P] Integration tests in `tests/integration/account-schema.test.ts`: a second `password_reset` row and an unknown `account_events.kind` are refused by the database; deleting the user cascades to `password_reset`.
- [x] T005 [P] Integration tests in `tests/integration/account-password.test.ts`: the writer changes only the owner's `credential` row; ends all sessions, or all but a given one; rolls back password and sessions together when a step throws; refuses when the stored hash changed after it was verified; never touches a non-owner's account.
- [x] T006 [P] Integration tests in `tests/integration/account-limits.test.ts` with an injected clock: every limit in research R5; rolling, not fixed (3 at 0:59 blocks at 1:01); 20 concurrent takes allow exactly the limit; refused events add no row; rows over 24 hours old are pruned; kinds are independent of each other and of sign-in (SC-004, FR-009).
- [x] T007 [P] Unit tests in `tests/unit/account-client-key.test.ts`: `x-forwarded-for` trusted on Vercel or with the opt-in only, one shared bucket otherwise, and the raw address never in the key.
- [x] T008 [P] Integration tests in `tests/integration/auth-disabled-paths.test.ts`: the five endpoints in the contract's "Built-in endpoints" answer 404 over HTTP with and without a session; `GET /api/auth/reset-password/x` gives no usable token; sign-in, sign-up refusal, sign-out and get-session still work (AC9).

### Implementation

- [x] T009 Add both tables to `lib/server/db/schema.ts` exactly as in data-model.md: `password_reset` (`id` check `= 'singleton'`; `owner_id` "references `user.id`, cascade on delete; not null"; `token_hash` "SHA-256 hex of the token; unique; not null"; `password_fingerprint` not null; `expires_at`, `created_at` not null) and `account_events` (`kind` check in `reset_request`, `reset_failure`, `reset_email`, `test_email`, `change_attempt`; `client_key` nullable; index on `(kind, created_at)`). Run `pnpm db:generate`, name the file `drizzle/0024_owner_account_recovery.sql` (or the next free number) and keep the journal tag in sync.
- [x] T010 [P] Implement `lib/password-rules.ts` (10–128) and use it from `lib/auth-validation.ts` and `lib/server/auth.ts` (`minPasswordLength`, `maxPasswordLength`). Sign-in must not start enforcing the rules.
- [x] T011 [P] Implement `lib/server/account/client-key.ts` by extracting the address rule shared with `lib/server/demo/visitor.ts`; the demo's behaviour, variable name and tests don't change.
- [x] T012 Implement `lib/server/account/limits.ts` (research R5): rolling counts under a transaction-scoped advisory lock per kind, constants not environment variables (depends on T009).
- [x] T013 Implement `lib/server/account/password.ts` (research R10): hash before the transaction, lock the credential row, re-check the hash, update by id, delete sessions (depends on T009).
- [x] T014 Add `disabledPaths` to `lib/server/auth.ts` with a comment saying why each path is off.

**Checkpoint**: PR1. No visible change. CI green.

---

## Phase 3: User Story 2 - Set up email, or leave it off (Priority: P1)

**Goal**: email is optional, its state is visible to the owner, and a test message proves delivery.

**Independent Test**: without a key nothing changes; with a fake sender and the gate on (injected), Settings shows email is set up and a test message goes to the stored owner only (V1, V14).

### Tests first

- [x] T015 [P] [US2] Extend `tests/unit/ssrf.test.ts`: with `maxRedirects: 0` a 302 is refused and the second host receives no request; the default still follows five and refuses the sixth.
- [x] T016 [P] [US2] Unit tests in `tests/unit/account-config.test.ts`, one per condition in research R8: no key, no site address, http on a public host, http on `localhost`, `127.0.0.1` and `[::1]` in development and production (all refused), preview, custom Vercel environment, gate off, all met; `sharedSender` true and false.
- [x] T017 [P] [US2] Integration tests in `tests/integration/account-email.test.ts` with an injected fetch: exact URL, headers and body; recipient read from the stored owner whatever the caller passes; exact text of all three messages with planted persona and conversation text absent (FR-011); redirect, timeout, 401, 403, 429, 5xx and oversized responses map to the fixed results; logs and results contain no key, token, link, address or raw provider text; nothing is sent when `config.ts` says no, even when called directly (AC7, AC8, AC10).
- [x] T018 [P] [US2] Import-boundary test in `tests/unit/account-boundary.test.ts`, modelled on `tests/unit/mock-model-boundary.test.ts`: only `lib/server/account/`, the two routes under `app/api/account/` and `lib/server/actions/account.ts` import `email.ts` or `reset.ts`, directly, dynamically or through a re-export (FR-012).
- [x] T019 [P] [US2] Integration tests in `tests/integration/account-test-message.test.ts`: refused without the owner's session, takes no recipient, 3 an hour, counted separately from `reset_email` (FR-016).

### Implementation

- [x] T020 [US2] Add `maxRedirects` (default 5) to `guardedFetch` in `lib/server/ssrf.ts`; existing callers unchanged.
- [x] T021 [US2] Implement `lib/server/account/config.ts` (research R8) with `ACCOUNT_RECOVERY_REVIEWED = false`. Tests inject the gate as a parameter; no environment variable may override it.
- [x] T022 [US2] Implement `lib/server/account/email.ts` (contract "Messages", research R6–R7): three functions, no general send function, `maxRedirects: 0`, 10 s timeout, no retry, an `Idempotency-Key` without the token (depends on T020, T021).
- [x] T023 [US2] Implement `sendTestEmail` in `lib/server/actions/account.ts` with `withOwner`, and the owner-only status read in `lib/server/studio-data.ts` or beside the other settings data (depends on T012, T022).
- [x] T024 [US2] Build `components/settings/account-email.tsx` and add it to the Account section of `components/settings-panel.tsx`: state, shared-sender warning, test button, polite live region; `var(--…)` colours only.
- [x] T025 [US2] Add e2e cases to `tests/e2e/settings.spec.ts`: not set up, keyboard-only, axe serious and critical, desktop and 360 px.
- [x] T026 [P] [US2] Add `RESEND_API_KEY` and `ACCOUNT_EMAIL_FROM` to `.env.example` (placeholders, optional). Don't add them to the deploy button.
- [x] T027 [US2] Write the Resend setup part of `docs/account-recovery.md`: integration, shared-sender limits, verified domain, click tracking off, previews, "not available yet" while the gate is off; link it from `docs/deploy.md`.

**Checkpoint**: PR2. Nothing can be sent while the gate is off.

---

## Phase 4: User Story 1 - Reset a forgotten password by email (Priority: P1) 🎯 MVP

**Goal**: a locked-out owner gets a link and sets a new password.

**Independent Test**: with the gate injected on and a fake sender, request, follow and submit; the new password works, the old is refused, all sessions ended (V2–V7).

### Tests first

- [x] T028 [P] [US1] Integration tests in `tests/integration/account-reset.test.ts`: issue stores only hashes; expiry at 30 minutes; used, superseded, wrong, revoked by a change made in `password.ts` and by direct SQL, and ownership moved, all refused with nothing changed; a too-short password keeps the link usable; two concurrent submissions give one success; a failure after the delete rolls everything back (FR-004, FR-005, FR-008, SC-002).
- [x] T029 [P] [US1] Integration tests in `tests/integration/account-reset-routes.test.ts`, every row of both contract tables: identical status, headers and body for matching and other addresses; the response resolves while the sender hangs, and no owner lookup runs before it; over the message limit and the 200 total still 202; body size caps; no `Set-Cookie`; `invalid_link` the same for every cause; password hashing not called for a bad token; a valid token accepted when the client is over the failure limit; 404 with the gate off; no effect on sign-in (FR-003, FR-009, SC-003).
- [x] T030 [P] [US1] Integration tests in `tests/integration/account-reset-link.test.ts`: forged `Host`, `X-Forwarded-Host` and `Origin` don't change the link; no redirect parameter is honoured; the token is only in the fragment (FR-006).
- [x] T031 [P] [US1] Extend `tests/integration/account-email.test.ts`: the password-changed notice follows a successful reset, has no link, and its failure leaves the reset in place (FR-010).
- [x] T032 [P] [US1] Unit tests in `tests/unit/reset-token-reader.test.ts`: reads the fragment once, replaces the history entry, rejects malformed values.

### Implementation

- [x] T033 [US1] Implement `lib/server/account/reset.ts` (data-model "Consuming"; research R3), using `password.ts` inside the same transaction.
- [x] T034 [US1] Implement `app/api/account/reset-request/route.ts`: `crossSiteRefusal`, shape, limit, 202, the rest in `after()`.
- [x] T035 [US1] Implement `app/api/account/reset/route.ts`: check the token, then the rules, then hash and consume; send the notice in `after()`.
- [x] T036 [US1] Add both routes to `PUBLIC_ROUTES` in `tests/integration/route-sweep.test.ts` with reasons and test names.
- [x] T037 [US1] Build `app/(auth)/sign-in/forgot/page.tsx` and `components/auth/forgot-form.tsx` in the style of `components/auth/auth-form.tsx`: the uniform message mentions the spam folder.
- [x] T038 [US1] Build `app/(auth)/sign-in/reset/page.tsx`, `lib/reset-token-reader.ts` and `components/auth/reset-form.tsx`; add `Cache-Control: no-store` and `Referrer-Policy: no-referrer` for the page in `next.config.mjs`, with a header test beside the existing ones. No third-party script or link on the page.
- [x] T039 [US1] Replace the "no email reset yet" text in `components/auth/auth-form.tsx`: "Forgot password?" when available, otherwise a link to the recovery guide. Availability is passed from `app/(auth)/sign-in/page.tsx` as a boolean.
- [x] T040 [US1] Update `tests/e2e/sign-in.spec.ts`: unavailable state with the guide link, keyboard and axe at desktop and 360 px.
- [x] T041 [US1] Describe the reset flow in `docs/account-recovery.md`, still marked not available.

**Checkpoint**: PR3. The flow is complete and tested but off.

---

## Phase 5: User Story 3 - Change the password while signed in (Priority: P2)

**Goal**: routine change in Settings.

**Independent Test**: with two sessions, changing in one ends the other only (V9).

### Tests first

- [x] T042 [P] [US3] Integration tests in `tests/integration/account-change-password.test.ts`: success keeps the caller's session and ends the rest; wrong current password, rules, 5 attempts per 15 minutes and a concurrent change each give the contract's code with nothing changed; an outstanding reset link stops working; works with email off; the notice is attempted only when email is set up and its failure doesn't undo the change (FR-010, FR-018).

### Implementation

- [x] T043 [US3] Implement `changePassword` in `lib/server/actions/account.ts` with `withOwner`, keeping the caller's session by its id from `getOwnerSession`, with its core in `lib/server/account/change.ts` (depends on T012, T013).
- [x] T044 [US3] Build `components/auth/change-password-form.tsx` with `autocomplete` values and add it to the Account section of `components/settings-panel.tsx`.
- [x] T045 [US3] Add `tests/e2e/change-password.spec.ts`: wrong current password, rules, keyboard, axe, 360 px. It must not change the shared owner's password or end the session other specs reuse; success stays in T042.

**Checkpoint**: PR4. Usable at once; only the notice waits for the gate.

---

## Phase 6: User Story 4 - Recover without email (Priority: P3)

**Goal**: a supported way back in with database access.

**Independent Test**: run it on a test database; the new password works, all sessions end, no secret printed (V10).

### Tests first

- [x] T046 [P] [US4] Integration tests in `tests/integration/owner-reset-command.test.ts` for the command's core with injected prompts: success; no owner, wrong address, short, long and mismatched passwords change nothing; all sessions end; every other table unchanged; output contains no password, hash or connection string, including on a database error.
- [x] T047 [P] [US4] Process tests in `tests/unit/owner-reset-cli.test.ts`: without a terminal it exits 2 before connecting; it ignores `DATABASE_URL` and arguments.

### Implementation

- [x] T048 [US4] Implement `scripts/owner-reset-password.ts` (contract, research R9), with its core in `lib/server/account/reset-command.ts`, on `lib/server/account/password.ts`, with a database handle for the prompted address that doesn't go through `getDb()`, and close it on every path.
- [x] T049 [US4] Add `owner:reset-password` to `package.json` scripts (no dependency change) and to the command tables in `AGENTS.md` and `README.md`.
- [x] T050 [US4] Add the command, and the warning not to delete the owner account to repeat setup, to `docs/account-recovery.md`; check the hidden prompts in a real terminal on a throwaway database and record it in the PR.

**Checkpoint**: PR5. A locked-out deployer has a supported way in, with no gate.

---

## Phase 7: Polish & release

- [x] T051 Add AC1–AC10 to `specs/009-security-hardening/threat-model.md` with their tests and status `open`.
- [x] T052 For each row, disable the control, see its test fail, restore by checksum, and log it in `specs/009-security-hardening/reviews/removal-checks.md`; close the row (SC-006, V12).
- [x] T053 Run V5's races on a throwaway Neon branch (owner approves creating and deleting it) with `pnpm account:races` and record the result in `specs/019-owner-account-recovery/checklists/release-check.md`. PGlite has one connection and can't prove them.
- [x] T054 Ask for the owner's recorded comment review of PR1–PR5, including the residual risks; link it in `release-check.md`. Don't continue without it.
- [x] T055 First decide how a flood of reset requests is kept off the per-kind lock and the connection pool: an edge rate limit, or a cheap check before the lock (review of #40, N2). Then set `ACCOUNT_RECOVERY_REVIEWED = true` in `lib/server/account/config.ts`, and update the not-available wording in `docs/account-recovery.md`.
- [x] T056 Add `tests/e2e-recovery/account-recovery.spec.ts` and `playwright.recovery.config.ts`: a separate test server with its own database, a synthetic owner created through the sign-up API, a fake key and `BETTER_AUTH_URL` set to an https address, so no http exception is needed in the app. Run it from `test:e2e` so CI includes it. Both API routes are intercepted and the server must not reach the provider. Cover: uniform message, invalid link, success message, token gone from the address bar and from every request URL and `Referer` and from analytics requests, the set-up state of Settings → Account, keyboard, axe, desktop and 360 px. Check first that the setup works; if it doesn't, stop and report, and don't relax the https rule.
- [x] T057 Update `README.md`, `SECURITY.md` and `CHANGELOG.md`.
- [x] T058 Run every CI command in `AGENTS.md` plus `pnpm threat-model:status`, and confirm a deployment with no key passes unchanged (SC-005); record the counts in `release-check.md`.
- [ ] T059 _(Deferred 2026-12-17 by the owner until after the release; waits on a sender choice and the Vercel team's billing. See `checklists/release-check.md`, "T059 (deferred)".)_ **Owner, live (V8)**: after merge, the owner adds Resend, sends a test message and completes one reset. Record the sender address, provider status and elapsed time in `release-check.md`, with no addresses or tokens; correct research R7 if it differs (SC-001).
- [ ] T060 Follow the guide from a fresh checkout (V15), run `/speckit-roadmap-debrief`, and propose the roadmap status in `.specify/memory/roadmap.md`.

---

## Dependencies & Execution Order

```text
T001–T002 ─▶ Phase 2 (PR1) ─┬─▶ US2 (PR2) ─▶ US1 (PR3) ─┐
                            ├─▶ US3 (PR4) ─────────────┼─▶ Phase 7 (PR6)
                            └─▶ US4 (PR5) ─────────────┘
```

- **US1** needs US2 (the sender).
- **US3** and **US4** need only Phase 2. US3's notice needs T022; if US3 goes first, T042's notice cases and that call move to PR2. `actions/account.ts` is created by whichever of US2 and US3 lands first. US4's T050 creates the guide if US2 hasn't.
- **Dropping US3 or US4** removes its phase only. Dropping US4 also removes the fallback for residual risk 2.
- T051–T053 before T054; T054 before T055; T055 before T056; T059 last but for T060.

## Parallel Opportunities

- **Phase 2**: T003–T008 together; then T010 and T011 beside T009.
- **US2**: T015–T019 together; T026 any time.
- **US1**: T028, T029, T030 and T032 together; T031 edits `tests/integration/account-email.test.ts`, so only after T017.
- **US3 / US4**: whole phases in parallel with US2 and each other, apart from `settings-panel.tsx` (T024, T044).
- **US4**: T046 and T047 together.

## Implementation Strategy

1. **MVP**: Phases 1–4 plus Phase 7. Email reset works.
2. **Fastest supported way back in**: Phase 2 then US4 (PR1, PR5). It needs no Resend account and no gate.
3. **Order chosen (owner, 2026-11-29)**: PR1, PR5, PR2, PR3, PR4, PR6. Each PR is small, has green CI and is merged by the owner. Stop at each checkpoint.
