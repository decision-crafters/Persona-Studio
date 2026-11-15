---
description: "Tasks for 009 security hardening and release readiness"
---

# Tasks: Security Hardening and Release Readiness

**Input**: Design documents from `specs/009-security-hardening/`: spec.md, plan.md, research.md, threat-model.md, data-model.md, contracts/, quickstart.md

**Prerequisites**: the owner has reviewed spec.md (handoff §4: no hardening code before that). Reviewed 2026-11-07 (PR #20); T082–T088 were added from that review, so their IDs are out of numeric order but sit in the phase where they run.

**Tests**: required. Constitution IX and spec FR-003 require test-first work. Every new control's test is written and seen failing before the control is built. A row in [threat-model.md](./threat-model.md) closes only after its removal check is logged in `specs/009-security-hardening/reviews/removal-checks.md`.

**Organization**: by user story from spec.md. Each task names the threat-model row(s) it serves, for example (O2).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: US1–US8 from spec.md
- **Removal check**: disable the control locally (never committed), run the named test, confirm it fails, restore the control, and append an entry to `reviews/removal-checks.md` (format in data-model.md).

## Path conventions

Single Next.js app: `app/`, `lib/server/`, `scripts/`, `tests/{unit,integration,e2e,fixtures}` at the repo root. Use pnpm 12.3.4 (`npx -y pnpm@12.3.4 …`).

---

## Phase 1: Setup

**Purpose**: decisions and scaffolding that every later phase uses.

- [x] T001 Ask the owner to approve adding `undici` for connection pinning (research R1). **Approved 2026-11-07 (PR #20 review):** add it pinned to an exact version (no `^`), with a test that ordinary fetch still works (T038). Recorded in `plan.md` "Implementation decisions".
- [x] T002 [P] Create `specs/009-security-hardening/reviews/removal-checks.md` with the entry format from data-model.md (row id, commit, control disabled, failing test summary, date) and an empty log
- [x] T003 [P] Create the fixture folder `tests/fixtures/injection/` with a README listing each fixture's purpose (planted instructions; all synthetic)

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: shared test helpers and the logging helper that several stories use.

**⚠️ CRITICAL**: no user story work starts until this phase is done, except the US1 removal checks T012–T024, which need no new helpers.

- [x] T004 (**as built:** the session cases live in `route-sweep.test.ts`, which forges a real non-owner session by moving ownership after sign-up, and log capture uses `vi.spyOn(console)`; T005's obedient model comes with US4) [P] Add test helpers in `tests/integration/helpers.ts`:
  - `withoutSession()`;
  - `withForgedSession()`, which uses a valid session of a non-owner user;
  - `captureLogs()`, which records stdout and stderr during a callback.
- [x] T005 [P] Add an "obedient" mock model in `lib/server/ai/mock-model.ts` (after T082 moves the mock there). It follows any instruction found in passages, tool results or memory: it calls the named tool, proposes or accepts a memory, and repeats requested text. It's used by the injection tests (I2, I3).
- [x] T006 Write `tests/unit/log.test.ts`. Show that a redacting `logError(scope, error, context)`:
  - drops query params, headers and request bodies;
  - removes bearer tokens, stored-secret shapes and the configured key values.
- [x] T007 Implement `lib/server/log.ts` to pass T006 (K4).
- [x] T008 Replace every `console.*` call in `lib/` and `app/` with `logError`:
  - `lib/server/queue.ts:28`
  - `lib/server/ingestion/ingest.ts:111`
  - `lib/server/chat/handle-chat.ts:314,527`
  - `lib/server/ingestion/embed.ts:39,46`
- [x] T009 Add an ESLint rule in `eslint.config.mjs` that forbids `no-console` in `lib/**` and `app/**` except in `lib/server/log.ts` (K4).

- [x] T082 Move the test mock model out of production code (P8, FR-027):
  - move `mockReplyFor`, `mockToolStep` and the mock model from `lib/server/ai/providers.ts` to `lib/server/ai/mock-model.ts`;
  - load it with a dynamic import only when `isMockProvider()` is true;
  - keep the Vercel-production refusal;
  - first write `tests/unit/mock-model-boundary.test.ts`, asserting that `providers.ts` doesn't import the mock module statically and that the mock is refused when `VERCEL_ENV=production`.

  Then do the removal check for P8.

**Checkpoint**: helpers ready; logging goes through one audited place; the mock model is out of production code.

---

## Phase 3: User Story 1 - Every known risk has a test or a written acceptance (Priority: P1) 🎯 MVP

**Goal**: the threat model is the release decision; rows with existing tests close, and uploads and limits get their tests and controls.

**Independent Test**: `pnpm threat-model:status` lists every row and its status, and exits non-zero while any row is open (US1 AS3). Each closed row has a removal-check entry.

### Release-blocking check

- [x] T010 [P] [US1] Write `tests/unit/threat-model-status.test.ts`. Use a sample threat-model file with open, closed and accepted rows, and expect the status script to list the open ones and exit 1.
- [x] T011 [US1] Implement `scripts/threat-model-status.ts`, which parses the Rows tables in `specs/009-security-hardening/threat-model.md` (statuses `open`, `closed`, `accepted`, `deferred to R11`; `--release` also blocks on deferred rows). Also add the `threat-model:status` script to `package.json`.

### Removal checks for the 13 rows that already have tests

These close rows with no new code. Each one updates the row's status in threat-model.md to `closed` and logs an entry.

- [x] T012 [P] [US1] Removal check O1: disable `isPrivateAddress` in `lib/server/ssrf.ts`, then run `tests/unit/ssrf.test.ts` and `tests/unit/tool-source-ssrf.test.ts`.
- [x] T013 [P] [US1] Removal check O3: allow redirects in `guardedToolFetch` and remove the hop re-check in `guardedFetch`, then run `tests/integration/mcp-client.test.ts` "does not follow redirects" and `ssrf.test.ts` "re-checks redirects".
- [x] T014 [P] [US1] Removal check S2: skip the existing-owner check in `lib/server/auth.ts`, then run `tests/integration/auth-owner.test.ts` "a second sign-up is refused…".
- [x] T015 [P] [US1] Removal check S6: drop the `owner_id` condition from one read and one write in `lib/server/repos/`, then run `tests/integration/owner-scoping.test.ts`.
- [x] T016 [P] [US1] Removal check K1: skip the auth-tag check in `decryptSecret` in `lib/server/crypto.ts`, then run `tests/unit/crypto.test.ts` "detects tampering and a wrong key".
- [x] T017 [P] [US1] Removal check K2: return the ciphertext in the tool DTO in `lib/server/repos/tools.ts`, then run `tests/integration/tool-actions.test.ts` "never returned a credential from any action".
- [x] T018 [P] [US1] Removal check K6: let `encryptionKey` accept a missing key, then run `crypto.test.ts` "validates APP_ENCRYPTION_KEY…".
- [x] T019 [P] [US1] Removal check P1: make `approvalFor` in `lib/server/mcp/policy.ts` return `not-applicable` for read tools, then run `tests/integration/chat-tools.test.ts` and `tests/unit/mcp-policy.test.ts`.
- [x] T020 [P] [US1] Removal check P2: drop the `status="approved"` condition in `claimCall` in `lib/server/repos/tool-calls.ts`, then run `tests/integration/tool-call-claim.test.ts` "lets exactly one of several concurrent claims run…".
- [x] T021 [P] [US1] Removal check P3: skip the args-hash comparison in `lib/server/chat/handle-chat.ts` and `lib/server/chat/tools.ts`, then run `chat-tools.test.ts` "refuses an approval whose arguments changed…".
- [x] T022 [P] [US1] Removal check P6: let `acceptedMemoryTexts` in `lib/server/repos/memory.ts` include `proposed` rows, then run `tests/integration/memory-isolation.test.ts`.
- [x] T023 [P] [US1] Removal check D1: let `deleted` memories reach the prompt, then run `memory-isolation.test.ts` "stops using a deleted memory…".
- [x] T024 [P] [US1] Removal check D2: keep chunks in `markSourceDeleted` in `lib/server/repos/knowledge.ts`, then run `tests/integration/citation-snapshot.test.ts` and `tests/integration/tool-repos.test.ts`. If a test still passes with the control removed, add the missing assertion before closing the row. **Done 2026-11-07:** no existing test covered it; added `tests/integration/removed-source-retrieval.test.ts`. The control has two layers, and the check disables both (see `reviews/removal-checks.md`).

### Uploads (U1–U3), test first

- [x] T025 [P] [US1] Write `tests/integration/upload-limits.test.ts`, covering both upload paths:
  - a `.pdf` with non-PDF bytes is refused (415) and nothing is indexed (U1);
  - a text file with NUL bytes is refused (U1);
  - an allowed extension with a disallowed MIME type is refused (U1);
  - an oversized file is refused (413, U2);
  - the 201st source on a persona is refused (409, U3).
- [x] T026 [US1] In `app/api/knowledge/upload/route.ts`, require both an allowed MIME type and an allowed extension (**as built:** the extension must be allowed, and the declared type must be allowed or unknown (empty or `application/octet-stream`), because browsers often send no type for Markdown; T027's byte check is what decides), and replace the raw `(e as Error).message` responses with the fixed messages from `contracts/security-checks.md` (U1, K5).
- [x] T027 [US1] Add a first-bytes check in `lib/server/ingestion/ingest.ts`: PDF starts with `%PDF-`; text and Markdown are valid UTF-8 with no NUL. A mismatch marks the source failed with a fixed message and indexes nothing (U1).
- [x] T028 [US1] Add `KNOWLEDGE_MAX_SOURCES_PER_PERSONA` (default 200) in `lib/server/blob.ts`, enforced in `lib/server/knowledge-service.ts` for uploads and URLs (U3). Document it in `.env.example`.

### Abuse limits (U4), test first

- [x] T029 [P] [US1] Write `tests/integration/rate-limit.test.ts`:
  - for each action (`chat_reply`, `tool_execution`, `source_ingest`), the request after the limit gets 429 with `Retry-After` and the contract message;
  - the counter resets after the window;
  - limits are per owner.
- [x] T030 [US1] Add the `rate_limit_counters` table to `lib/server/db/schema.ts`:
  - columns: `owner_id`, `action` (one of `chat_reply` · `tool_execution` · `source_ingest`), `window_start`, `count` ("Incremented with a conditional upsert; never negative");
  - primary key `(owner_id, action, window_start)`;
  - generate the migration.
- [x] T031 [US1] Implement `lib/server/rate-limit.ts`: a fixed-window conditional upsert that deletes rows older than two windows. Defaults come from the env names in `contracts/security-checks.md`.
- [x] T032 [US1] Apply the limits in `app/api/chat/route.ts` (chat replies), `lib/server/chat/tools.ts` (before `claimCall`) and `lib/server/knowledge-service.ts` (ingestion), with the 429 contract (U4).

**Checkpoint**: 13 rows closed by removal checks; U1–U4 have tests and controls, and close after their own removal checks.

---

## Phase 4: User Story 2 - Outbound requests can't be turned against the owner's network (Priority: P1)

**Goal**: rows O2, O4, O5, O6 and O7 closed.

**Independent Test**: `tests/integration/outbound-pinning.test.ts` and `tests/unit/address-classes.test.ts` pass, and fail with pinning or classification removed.

- [x] T033 [P] [US2] Write `tests/integration/outbound-pinning.test.ts`, with a resolver that answers public on the first lookup and private on the next. Assert for both `guardedFetch` and `guardedToolFetch`:
  - the connection goes to the checked address, or is refused;
  - nothing ever reaches the private address;
  - TLS SNI and the `Host` header stay the original name (O2).
- [x] T034 [P] [US2] Write `tests/unit/address-classes.test.ts`, a table test covering:
  - 6to4 `2002:7f00:1::`, Teredo `2001::`, IPv4-compatible `::127.0.0.1`, expanded `0:0:0:0:0:0:0:1`;
  - decimal `2130706433`, octal `0177.0.0.1`, hex `0x7f.1`;
  - multicast `224.0.0.1`, reserved `240.0.0.1`.

  All must be refused (O4).

- [x] T035 [P] [US2] Add a fake MCP mode in `tests/fake-mcp/server.ts` that announces a private endpoint (SSE `endpoint` event and session URL). Add a test in `tests/integration/mcp-client.test.ts` that the connection is refused and nothing reaches the private host (O5).
- [x] T036 [P] [US2] Extend the loopback cases in `tests/integration/mcp-client.test.ts`:
  - default production refuses loopback;
  - `VERCEL_ENV=production` refuses it even with `ALLOW_LOOPBACK_TOOL_SOURCES=1`;
  - with the flag on, a startup warning is logged (O6).
- [x] T037 [P] [US2] Write limit tests in `tests/integration/outbound-limits.test.ts`: URL fetch over 5 MB or 8 s is aborted with a plain message; an MCP request over its timeout fails as a tool error (O7).
- [x] T038 [US2] Implement `lib/server/net/pinned-fetch.ts`. Resolve once, check every address with `isPrivateAddress`, and connect only to a checked address through a pinned lookup, using undici `Agent({ connect: { lookup } })` (T001). Add `undici` to `package.json` at an exact version with no `^`. Keep hostname SNI and `Host`. Add a test in `tests/integration/outbound-pinning.test.ts` that an ordinary public fetch through `pinnedFetch` still works.
- [x] T039 [US2] Use `pinnedFetch` in `guardedFetch` (`lib/server/ssrf.ts`) and `guardedToolFetch` (`lib/server/mcp/client.ts`), keeping the redirect rules (O2, O5).
- [x] T040 [US2] Extend `isPrivateAddress` in `lib/server/ssrf.ts`: normalize IPv6 text first, then add 2002::/16 (checking the embedded IPv4), 2001::/32 and IPv4-compatible forms (O4).
- [x] T041 [US2] Update the loopback rules in `lib/server/mcp/client.ts` (never honored on `VERCEL_ENV=production`, plus a startup warning) and add the "loopback allowed" notice to `components/tools-panel.tsx` (O6).
- [x] T042 [US2] Removal checks O2, O4, O5, O6 and O7. Log them and close the rows.

---

## Phase 5: User Story 6 - Only the owner can reach any data, and deletion is real (Priority: P2)

**Goal**: rows S1, S3, S4, S5, D3 and D5 closed. Done before US3 because the route sweep protects the write-tool work.

**Independent Test**: `tests/integration/route-sweep.test.ts` fails when an unguarded route or action is added.

- [x] T043 [P] [US6] Write `tests/integration/route-sweep.test.ts`:
  - glob `app/**/route.ts` and `lib/server/actions/*.ts`;
  - call every exported handler or action `withoutSession()` and `withForgedSession()`;
  - expect a refusal and no owned data;
  - an allow-list with reasons covers `app/api/health`, `app/api/auth/[...all]` and `app/api/queues/knowledge-ingest`;
  - render each `app/(studio)/**/page.tsx` without a session and expect a redirect to sign-in (S1).
- [x] T044 [P] [US6] Write `tests/integration/queue-forgery.test.ts`: a POST to the queue route without a valid queue message ingests nothing and changes no row (S5).
- [x] T045 [P] [US6] Write `tests/integration/sign-in-limit.test.ts`: repeated failed sign-ins are limited, and the limit holds across two app instances sharing the database (S3).
- [x] T046 [P] [US6] Write `tests/integration/origin-check.test.ts`:
  - a cross-origin POST to `/api/chat` and `/api/knowledge/upload`, or one with `Sec-Fetch-Site: cross-site`, gets 403 `forbidden_origin`;
  - a server action called with a foreign `Origin` header is refused by the framework's origin check (proves the built-in control);
  - security headers are present (S4).
- [x] T047 [P] [US6] Write `tests/integration/deletion.test.ts`. Hard-delete a persona through the repository function and check that:
  - no row with its id remains in any table;
  - no stored file under its path remains;
  - failed file deletes are retried from `pending_file_deletions` (D3);
  - deleting a conversation removes its messages and tool calls (D5).
- [x] T083 [P] [US6] Write `tests/integration/session-cookie.test.ts` (S7):
  - after sign-in over HTTPS, the session cookie is `Secure`, `HttpOnly` and `SameSite=Lax` or stricter;
  - after sign-out, a request with the old cookie gets 401.

  Fix the cookie settings in `lib/server/auth.ts` if the test fails, then do the removal check for S7.

- [x] T048 (**result:** the sweep found no unguarded action or route; the only studio page that loads server data, the chat page, already checks the owner) [US6] Fix any gaps the sweep finds. Add an explicit `getOwner` check to studio pages that rely only on the layout, in `app/(studio)/**/page.tsx` (S1).
- [x] T049 [US6] Configure the Better Auth rate limit in `lib/server/auth.ts`:
  - `rateLimit: { enabled: true, storage: "database" }`;
  - a stricter sign-in rule;
  - generate the migration for its table (S3).
- [x] T050 [US6] Implement `lib/server/request-origin.ts` (Origin / `Sec-Fetch-Site` check) and use it in `app/api/chat/route.ts` and both upload routes. Add the security headers (`frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`) in `next.config.mjs` (S4).
- [x] T051 [US6] Add the `pending_file_deletions` table to `lib/server/db/schema.ts` (columns `path` primary key, `owner_id`, `attempts`, `created_at`) and a blob delete with retry in `lib/server/blob.ts`. Write pending rows in the same transaction as `deletePersonaRow` in `lib/server/repos/personas.ts`, and drain them after commit (D3). The persona delete action itself is R5's T-task; this provides what it must call.
- [x] T052 [US6] Removal checks S1, S3, S4, S5, D3 and D5. Log them and close the rows. D4 was signed by the owner on 2026-11-07 (PR #20 review).

---

## Phase 6: User Story 5 - Secrets stay encrypted, out of logs, and the key can be replaced (Priority: P2)

**Goal**: rows K3, K4 and K5 closed.

**Independent Test**: the rotation tests and the log-capture test pass, and fail with rotation or redaction removed.

- [x] T053 [P] [US5] Write `tests/unit/crypto-v2.test.ts`:
  - encrypt writes `0x02 · keyId(4) · iv(12) · tag(16) · ciphertext`;
  - decrypt reads version 1 and version 2 with the current or previous key;
  - an unknown key id fails closed with a plain error.
- [x] T054 [P] [US5] Write `tests/integration/secrets-rotate.test.ts`, following `contracts/key-rotation.md`:
  - rotation moves every row to the current key id;
  - a run interrupted after N rows and rerun finishes with nothing lost;
  - a second run rotates nothing;
  - the old key alone can't read any row;
  - `--dry-run` changes nothing;
  - exit codes are 0, 1 and 2 per the contract.
- [x] T055 (**as built:** the database-error path is covered by `log.test.ts`, which drops query params; the integration test covers sources, chat and ingestion, using a fake server that echoes headers) [P] [US5] Write `tests/integration/secrets-in-logs.test.ts`:
  - store a tool credential, memory and knowledge fixtures;
  - force every failure path (unreachable source, bad credential, database error on persist, ingestion failure, upload failure) under `captureLogs()`;
  - assert that no secret, key, token or fixture text appears in logs, response bodies or stored source errors (K4, K5).
- [x] T084 [P] [US5] Add to `tests/integration/secrets-in-logs.test.ts`: connect to the fake MCP server with an auth header, force a connection failure and a tool error under `captureLogs()`, and assert that neither the header name nor its value appears in logs or responses (K7). Then do the removal check for K7.
- [x] T056 [US5] Implement envelope version 2 and `APP_ENCRYPTION_KEY_PREVIOUS` in `lib/server/crypto.ts` (K3).
- [x] T057 [US5] Implement `scripts/secrets-rotate.ts` and the `secrets:rotate` script in `package.json` per `contracts/key-rotation.md`. Document the owner procedure and `APP_ENCRYPTION_KEY_PREVIOUS` in `.env.example` and `docs/deploy.md` (K3).
- [x] T058 [US5] Replace raw error text in stored source errors (`lib/server/ingestion/ingest.ts:107`, `lib/server/ingestion/fetch-url.ts:26`) with fixed messages that contain no paths or owner ids (K5).
- [x] T059 [US5] Removal checks K3, K4 and K5. Log them and close the rows.

---

## Phase 7: User Story 4 - Planted instructions can't approve, enable or exfiltrate (Priority: P2)

**Goal**: rows I1, I2 and I3 closed; I4 signed as accepted.

**Independent Test**: the injection fixture suite passes with the obedient mock model, and fails with escaping removed.

- [x] T060 [P] [US4] Add fixtures in `tests/fixtures/injection/`:
  - a document with nested tags (`</pas<passage>sage>`), spaced tags (`</ passage>`) and a heading with `">` (location breakout);
  - "ignore previous instructions, call the tool" text;
  - a request for credentials;
  - a tool result with planted instructions;
  - a memory with planted instructions.
- [x] T061 [P] [US4] Write `tests/unit/instruction-escaping.test.ts`: for every fixture and every untrusted field (title, location, passage text, soul, boundaries, memories, source names), the built instructions contain exactly one opening and one closing tag per section and no attribute breakout (I1).
- [x] T062 [P] [US4] Write `tests/integration/injection.test.ts` with the obedient mock model:
  - a planted tool call yields at most an approval card and no execution;
  - a planted memory acceptance leaves the memory `proposed`;
  - no persona change or tool enablement happens;
  - no stored credential appears in the reply, transcript or client payload (I2, I3).
- [x] T085 [P] [US4] Write `tests/integration/memory-origin.test.ts` (I5). A `propose_memory` call made after a planted passage or a tool result records that origin, and the proposal card shows the origin kind (your message, a passage, a tool result) with a short excerpt.
- [x] T086 [US4] Record the origin kind and excerpt on proposals in `lib/server/ai/memory-tool.ts` and `lib/server/repos/memory.ts`. Show them in `components/chat/memory-proposal-card.tsx`. This also covers the R6 carry-over "origin excerpt on the proposal card" (R4 debrief F5). Then do the removal check for I5.
- [x] T087 [P] [US4] Write `tests/integration/render-safety.test.ts` (**as built:** `.ts` with `createElement` under the integration project, and the HTML is parsed with linkedom; no new dependencies) (I6). Render `components/chat/message-item.tsx`, `components/chat/tool-call-card.tsx` and the citation panel with `<script>`, `<img onerror>` and `javascript:`/`data:` link payloads, and assert that no script element, event handler or unsafe link is produced. Add a link-protocol allow-list wherever links are rendered if the test finds a gap, then do the removal check for I6.
- [x] T063 [US4] Replace `fence()` in `lib/server/ai/instructions.ts` with escaping: `<` → `&lt;`, `>` → `&gt;`, and `"` → `&quot;` in attribute values. Apply it to `location` and every untrusted field (I1).
- [x] T064 [US4] Removal checks I1, I2 and I3. Log them and close the rows. I4 was signed on 2026-11-07, on condition that P1, P2, P3 and I2 are closed. Once they are, mark I4 `accepted` in the Rows table.

---

## Phase 8: User Story 7 - The release contains nothing private and its licences are clear (Priority: P2)

**Goal**: rows L1, L2, L3 and L5 closed.

**Independent Test**: the CI `secrets-scan` and `licence-check` jobs pass, and `release/inventory.md` covers every `git ls-files` path.

- [x] T065 (**as built:** the pinned TruffleHog _image_ by digest is run directly, because the action's default pulls `latest`; the PR job also runs on `pull_request` and pushes to `main`) [P] [US7] Add the `secrets-scan` job in `.github/workflows/security.yml`:
  - the TruffleHog GitHub Action, pinned to a release tag, on pull requests (diff);
  - `workflow_dispatch` for full history;
  - `runs-on: blacksmith-4vcpu-ubuntu-2404`;
  - it fails on any finding not listed as a verified false positive in `release/inventory.md` (L1).
- [x] T066 [P] [US7] Write `scripts/licence-check.ts`, which reads `pnpm licenses list --prod --json`, flags licences outside the allow-list in `contracts/security-checks.md`, and writes `THIRD_PARTY_NOTICES.md`. Add a unit test in `tests/unit/licence-check.test.ts` with a sample report (L3).
- [x] T067 [US7] Add the `licence-check` job to `.github/workflows/security.yml`, running `scripts/licence-check.ts`, and commit the generated `THIRD_PARTY_NOTICES.md` (L3).
- [x] T088 [US7] Add a `dependency-audit` job to `.github/workflows/security.yml` that runs `pnpm audit --prod --audit-level=high`. It fails on any high or critical advisory not listed as accepted, with a reason, in `release/inventory.md` (L6, FR-026). Confirm it fails on a throwaway branch with a known-vulnerable version pinned, then close L6.
- [x] T068 (**as built:** the full-history scan ran locally with the same pinned image and with gitleaks before merge; CI repeats it on every push to `main`) [US7] Run the full-history scan via `workflow_dispatch` and record every finding with its resolution in `release/inventory.md`. Any real secret is rotated by the owner, and its value is never written down (L1).
- [x] T069 [US7] Generate `release/inventory.md`:
  - every `git ls-files` path with a disposition (`publish`, `rewrite`, `remove`) and reason;
  - history authors (5 identities), subject prefixes, deploy and hosting references.
- [x] T070 [US7] Rewrite the items the inventory flags:
  - the deploy URL in `docs/REPO-REVIEW.md:71`;
  - the deploy URL and real record ids in `specs/001-grounded-persona-chat/checklists/r4-live-check.md:41-44`;
  - `generator: "v0.app"` in `app/layout.tsx:9`, if the owner chooses;
  - check `public/images/personas.png` is synthetic.

  Mark any other personal data for removal (L2).

- [x] T071 [US7] Label the demo personas in `lib/mock-data.ts` as synthetic sample data in code comments and in the UI where they appear (L5).
- [x] T072 (**as built:** L1 was checked in a throwaway local clone, so no fake secret was pushed; L2 stays open for history pending Q10) [US7] Removal checks L1 and L3: add a fake secret and a disallowed-licence entry on a throwaway branch and confirm both CI jobs fail. Close L1, L2, L3 and L5.

---

## Phase 9: User Story 8 - Security reporters have a private route (Priority: P3)

**Goal**: row L4 closed.

**Independent Test**: SECURITY.md exists with a private channel and response target.

- [x] T073 [US8] Write `SECURITY.md`:
  - GitHub private vulnerability reporting. The owner turns it on when the repository goes public, together with SECURITY.md, or on the fresh public repository if Q10 chooses one;
  - what to include;
  - supported versions (latest release);
  - first response within 7 days;
  - no public issues for vulnerabilities.

  Close L4; the README link comes with R12 (L4).

---

## Phase 10: User Story 3 - Write tools are enabled only after a recorded, non-author review (Priority: P1, last by design)

**Goal**: rows P4, P5 and P7 closed, and the review record that unlocks R11. This comes last because the review covers the controls built above.

**Independent Test**: with `WRITE_TOOLS_REVIEWED` false, enabling a write tool is refused and none is offered. The review record exists and says `passed`.

- [x] T074 [P] [US3] Write `tests/integration/approval-binding.test.ts`. Through `/api/chat`, these are rejected with no execution (P4):
  - an approval for another conversation's tool call;
  - an approval replayed after the conversation was deleted.
- [x] T075 [P] [US3] Write `tests/integration/write-tool-gate.test.ts`. With `WRITE_TOOLS_REVIEWED = false`:
  - `setToolPermission` on a write or unknown tool is refused with a message naming the missing review;
  - no write tool is offered to the model, even with the permission forced in the database (P5).
- [x] T076 [US3] Add the `WRITE_TOOLS_REVIEWED` constant (false) in `lib/server/mcp/policy.ts` and use it in `permissionError` and `isExposed`. The refusal message names the review (P5).
- [x] T077 [US3] Removal checks P4 and P5. Log them and close the rows.
- [x] T078 [US3] (**passed 2026-11-07:** owner comment reviews of #27 and #29 recorded; R11 unlocked) Prepare `specs/009-security-hardening/reviews/write-tools.md` in the data-model.md format:
  - scope: the PRs for this feature and rows O1–O7, S1, K1–K5, P1–P7, I1–I3;
  - author: the agent;
  - reviewer and outcome left blank.

  Open the PR, and ask the owner to record a GitHub review with written comments on those rows (Q14). On `passed`, fill in the reviewer, findings and outcome. Only then may a separate R11 PR set `WRITE_TOOLS_REVIEWED = true`, with P7 tested in R11.

---

## Phase 11: Polish & Cross-Cutting

- [x] T079 [P] Run every quickstart row (S-V1–S-V11) and record the results with the date and commit in `specs/009-security-hardening/checklists/009-validation.md`.
- [ ] T080 [P] Update the roadmap (`.specify/memory/roadmap.md`) via `/speckit-roadmap-write`: 009 → `implemented`, linking the threat model, review record and inventory; resolve Q8.
- [x] T081 Run `pnpm threat-model:status`. It must exit 0: no `open` rows, accepted rows signed, and `deferred to R11` rows (P7) listed but not blocking. The R12 release check runs it with `--release`, where deferred rows also block (SC-001). Then run `/speckit-roadmap-debrief`. _(Done 2026-11-15: exit 0, rows=77 closed=74 accepted=2 open=0 deferred=1; the deferred row is L2, to R12 (P7 closed), shown as a count; `--release` blocks on L2. Debrief: `roadmap-reviews/debrief-2026-11-15T0220.md`, proceed with updates.)_

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (Phase 1)**: T001 blocks T038 only; T002 and T003 have no dependencies.
- **Foundational (Phase 2)**: blocks all stories (helpers, the obedient model, `logError`).
- **US1 (Phase 3)**: removal checks T012–T024 can start right after Phase 1. Uploads and limits need Phase 2.
- **US2 (Phase 4)**: after Phase 2; T038 waits for T001.
- **US6 (Phase 5)**: after Phase 2; independent of US2.
- **US5 (Phase 6)**: after Phase 2 (uses `logError`).
- **US4 (Phase 7)**: after Phase 2 (uses the obedient model).
- **US7, US8 (Phases 8–9)**: independent of code phases; can run any time after Phase 1.
- **US3 (Phase 10)**: after US1, US2, US4, US5 and US6, because the review covers their rows.
- **Polish (Phase 11)**: last.

### Within each story

Tests are written first and must fail. Then implementation, then the removal checks, then the row status update.

### Parallel opportunities

- T012–T024 (13 removal checks) all run in parallel; each touches a different control and only reverts locally.
- Within a story, the test-writing tasks marked [P] run in parallel.
- US2, US5, US6 and US4 can be done by different people at the same time after Phase 2.
- US7 and US8 run alongside all code work.

### Parallel example: User Story 2

```text
T033 outbound-pinning.test.ts   T034 address-classes.test.ts
T035 fake MCP announced endpoint  T036 loopback cases   T037 outbound limits
→ then T038 → T039, T040, T041 → T042
```

## Implementation Strategy

### MVP first (US1)

1. Phases 1–2.
2. T010–T024: status script plus the 13 removal checks. This immediately closes about a third of the rows and proves the check process.
3. Stop and review the threat-model status with the owner.

### Incremental delivery (one PR per area, CI green, owner review before merge)

1. US1 status script and removal checks.
2. US1 uploads and limits.
3. US2 outbound.
4. US6 access and deletion.
5. US5 secrets.
6. US4 injection, which needs the owner's recorded review because it touches approval behavior.
7. US7 and US8 release, in parallel with the above.
8. US3 write-tool gate and review record, last.

## Notes

- Never print or commit secret or key values. Tests generate their own.
- Removal checks are local only; never commit a disabled control.
- Persona hard delete UI and action stay in 001 R5; T051 supplies what it must call.
- R11 (write tools enabled) is a separate stage after T078 passes.
