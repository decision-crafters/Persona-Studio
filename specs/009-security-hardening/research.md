# Research: Security Hardening and Release Readiness (009)

**Date**: 2026-11-07 · **Code reviewed**: `main` at `ab6127c` · **Spec**: [spec.md](./spec.md)

This file maps every threat area in spec FR-001 to the controls and tests that exist today,
names the gaps, and records a decision for each gap. Claims cite `file:line` on `ab6127c`. The
row-by-row status is in [threat-model.md](./threat-model.md).

## Summary of gaps

| Area                 | Existing control (verified)                                                                                                                      | Gap                                                                                                                                                                                                                        | FR             |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Outbound requests    | Public-address check before each request and each redirect hop; tool sources refuse redirects; announced MCP endpoints go through the same fetch | Connection not pinned to the checked IP (rebinding window); 6to4, Teredo, IPv4-compatible and expanded IPv6 forms not classified; no tests for numeric IPv4 literals; loopback allowance relies on `VERCEL_ENV` only       | FR-007–FR-010  |
| Owner access         | Every server action wrapped in `withOwner`; API routes call `ownerOr401`; second owner refused                                                   | No automated sweep of all routes and actions; studio pages rely on the layout check; queue consumer has no owner check (payload comes from the queue service); no sign-in rate-limit config; no origin check on API routes | FR-011, FR-012 |
| Secrets              | AES-256-GCM with a version byte; ciphertext only decrypted when connecting; DTOs never return it                                                 | No key replacement; full error objects logged in 4 places; raw error messages returned by the upload route and stored on failed sources                                                                                    | FR-014–FR-016  |
| Approvals            | Approval bound to owner, conversation, approval id and args hash; at-most-once claim; replay returns the stored result                           | No end-to-end test of a cross-conversation approval through the chat route; no test that content can't cause persona changes or tool enablement                                                                            | FR-017, FR-018 |
| Planted instructions | Untrusted text fenced; tool results labelled untrusted                                                                                           | Single-pass tag strip can be rebuilt by nesting; `location` attribute not escaped; no passage-injection fixtures                                                                                                           | FR-019         |
| Uploads and limits   | Allowed types, 20 MB limit, URL fetch 8 s / 5 MB, chunk and step caps                                                                            | Multipart check passes if the MIME type **or** the extension is allowed; no content sniffing; no per-persona file count; no rate limits on chat, tools or ingestion; no refusal tests                                      | FR-020, FR-021 |
| Deletion             | Chunks removed on source delete; deleted memory never reaches the model; conversation hard delete                                                | Uploaded files are never deleted (no call to the blob delete anywhere); persona hard delete has no action yet (R5)                                                                                                         | FR-013         |
| Release              | MIT licence; CI runs format, types, lint, tests, build, e2e                                                                                      | No SECURITY.md, notices file, secrets scan or licence check; a deploy URL and real record ids in tracked docs; history never scanned                                                                                       | FR-022–FR-025  |

## R1. Outbound requests: pin the connection to the checked address

**Evidence:**

- `lib/server/ssrf.ts:143-161` (`guardedFetch`, web knowledge) checks the URL, then calls `fetch(url)` with the hostname.
- `lib/server/mcp/client.ts:92-106` (`guardedToolFetch`, tool sources) does the same.
- `fetch` resolves DNS again, so an attacker's DNS can answer public for the check and private for the connection.
- `tests/unit/tool-source-ssrf.test.ts` "re-resolves at request time…" proves the second lookup happens. It doesn't prove that the connection uses the address that was checked.

**Decision:**

- Resolve once, check every address, and connect only to a checked address through a pinned DNS lookup on the HTTP dispatcher.
- TLS still verifies the certificate against the hostname: SNI and the `Host` header stay the original name.
- One helper, `pinnedFetch`, serves both guards. Redirect and hop rules stay as they are: refused for tool sources, re-checked per hop for web knowledge.

**Rationale:** this is the only fix that closes rebinding rather than narrowing it. Keeping the hostname for TLS preserves certificate checks.

**Dependency:** Node's built-in `fetch` only accepts a custom dispatcher from the `undici` package, which isn't a direct dependency today. Node 24 bundles undici 6.21.0.

- **Chosen (owner approved 2026-11-07):** add `undici` at an exact version, with no `^`, plus a test that ordinary fetch still works (T001, T038). Installed as 7.30.1 (MIT, no dependencies, Node ≥ 20.18.1). It uses its own `fetch` and `Agent`, so it doesn't depend on the undici version Node bundles.
- **Fallback with no new dependency:** implement `pinnedFetch` over `node:https` with a `lookup` option, adapting the response to a web `Response`, including streaming for the MCP transport.

**Alternatives considered:**

- Re-checking after the connection: too late, because the request has already been sent.
- An egress proxy: right for large deployments, but too much setup for a solo owner. Documented as optional hardening.

**Address classes (FR-009):**

- Add 2002::/16 (6to4, using the embedded IPv4), 2001::/32 (Teredo) and IPv4-compatible `::a.b.c.d`.
- Normalize IPv6 text before matching, so `0:0:0:0:0:0:0:1` is caught.
- Add tests for decimal, octal and hex IPv4 literals, multicast and 240/4. These are refused today only because URL parsing normalizes them, and the tests lock that in.

**Loopback (FR-010):**

- The e2e suite runs `next start`, which forces `NODE_ENV=production`, and needs loopback for the fake MCP server. So `NODE_ENV` alone can't be the switch.
- Loopback stays refused by default in production.
- `ALLOW_LOOPBACK_TOOL_SOURCES=1` is an explicit opt-in that:
  - is never honored when `VERCEL_ENV=production`;
  - logs a startup warning on every boot while it's on;
  - shows a "loopback allowed" notice on the Tools tab;
  - is documented as test-only.
- Tests cover the default refusal, the Vercel-production refusal with the flag on, and the warning.

## R2. Owner access: one sweep that fails for any new unguarded entry point

**Evidence:**

- Every exported server action in `lib/server/actions/*.ts` is wrapped in `withOwner`.
- API routes call `ownerOr401`: chat, upload, upload/path and snapshot.
- `/api/health` is public by design. `/api/auth/[...all]` is the auth library itself.
- `/api/queues/knowledge-ingest` uses `@vercel/queue` `handleCallback`, which receives a message reference and fetches the payload from the queue service with the deployment's own OIDC token. A forged call can't supply its own payload.
- `proxy.ts:9-22` only checks that a session cookie exists.

**Decision:**

- Add an integration test that **enumerates** every `app/**/route.ts` export and every `lib/server/actions/*.ts` export from the file system. It calls each with no session and with a forged non-owner session, and expects a refusal with no owned data.
- A short allow-list names the public entry points (`health`, `auth`, the queue consumer), each with a one-line reason. A new file that isn't guarded and isn't on the allow-list fails the test.
- Studio pages get the same sweep through a rendered request.
- The queue consumer gets its own test: a forged delivery without a valid queue message is ignored.

**Sign-in limits (FR-012):** configure Better Auth's rate limit explicitly, with database storage so it holds across serverless instances, and set a stricter rule for sign-in. Add a test.

**Cross-site requests (FR-012):**

- Server actions already get Next.js's origin check.
- Add an Origin and `Sec-Fetch-Site` check to state-changing API routes (chat, upload), plus security headers: `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff` and `Referrer-Policy`.
- Test that a cross-origin POST is refused.

**Alternatives considered:** route-by-route tests only. Rejected because they can't catch a route added later.

## R3. Secrets: key replacement (owner decision 2026-11-07: required before release)

**Evidence:**

- `lib/server/crypto.ts:5-49`: one key from `APP_ENCRYPTION_KEY`, layout `version(1)|iv|tag|ciphertext`, version 1 only.
- The ciphertext is stored in the `authHeaderCiphertext` column (`schema.ts:363`) and decrypted only in `mcp/client.ts:108-117`.

**Decision: envelope version 2 with a key id.**

- Layout: `0x02 | keyId(4) | iv(12) | tag(16) | ciphertext`. `keyId` is the first 4 bytes of SHA-256 of the key.
- `APP_ENCRYPTION_KEY` is the current key. An optional `APP_ENCRYPTION_KEY_PREVIOUS` holds the old key during a rotation.
- Decrypt picks the key by id, and still reads version 1 with the current or previous key.
- Encrypt always writes version 2 with the current key.

**Rotation:** a server-side command, `pnpm secrets:rotate` (contract in [contracts/key-rotation.md](./contracts/key-rotation.md)).

- It re-encrypts every stored secret to the current key, one row per transaction.
- It skips rows already on the current key id, so it is safe to resume or run again.
- It reports counts and ends by verifying that no row is left on the old key. The owner can then remove `APP_ENCRYPTION_KEY_PREVIOUS`.

**Rationale:**

- Per-row idempotence makes an interrupted run harmless (US5 AS3).
- The key id avoids trial decryption.
- No user re-entry is needed.

**Alternatives considered:**

- Re-entering every credential by hand. The owner rejected this.
- A KMS. That is a platform dependency, out of scope for a portable open-source app.

## R4. Secrets in logs and error responses

**Evidence, logging calls that can carry sensitive data:**

- `lib/server/queue.ts:28` logs the full error.
- `lib/server/ingestion/ingest.ts:111` logs the full error.
- `lib/server/chat/handle-chat.ts:314` logs the full error, which can include MCP request details.
- `handle-chat.ts:527` logs a database error whose message includes query parameters, and those can be message text.

**Evidence, raw messages that reach the client:**

- `app/api/knowledge/upload/route.ts:81,120` return `(e as Error).message`.
- `ingest.ts:107` stores "Processing failed: …", which can contain the storage path with the owner id.
- `fetch-url.ts:26` includes the raw fetch error.

**Decision:**

- Add one `logError(scope, error, context)` helper. It logs the scope, the error name and code, and a redacted message. It never logs parameters, headers, request bodies or knowledge and memory text. Redaction removes anything matching stored-secret shapes, bearer tokens and the configured key values.
- Every `console.*` call in `lib/` and `app/` goes through it, and a lint rule forbids direct `console` use in those folders.
- Errors shown to users map to fixed plain messages.
- **Test:** store secrets, force each failure path, capture stdout and stderr and the responses, and assert that none of them contains a secret, a key or a memory or knowledge fixture.

**Alternatives considered:** a logging library. Not needed for a handful of call sites. The helper keeps a single place to audit.

## R5. Approvals and at-most-once: prove the existing controls end to end

**Evidence:**

- `lib/server/repos/tool-calls.ts:19-171`:
  - canonical args hash;
  - row id `conversationId:toolCallId`;
  - conditional decide on owner, conversation, approval id and pending status;
  - claim from approved to running.
- `handle-chat.ts:216-260` checks the approvals path.
- `lib/server/chat/tools.ts:156-182` re-checks the row and the hash inside execute.

Tests: `tool-call-claim.test.ts`, `chat-tools.test.ts`, `mcp-policy.test.ts`, `memory-isolation.test.ts`.

**Decision:** keep the controls. Add tests for:

- an approval for another conversation's tool call, sent through `/api/chat`, which must be rejected with no execution;
- an approval replayed after the conversation was deleted;
- a check that write and unknown tools stay unexposed until the review record exists (FR-006).

For write tools (R11), the review record is a tracked file, `specs/009-security-hardening/reviews/write-tools.md` (format in [data-model.md](./data-model.md)). The R11 enablement check reads only a build-time constant set in code review, never the file at runtime, so nothing in the database or in content can flip it.

## R6. Planted instructions: escape, don't strip

**Evidence:**

- `lib/server/ai/instructions.ts:18-22` removes known tags in a single regex pass. Nested input such as `</pas<passage>sage>` rebuilds `</passage>`, and variants such as `</ passage>` aren't matched.
- `:54` puts `location`, which comes from document headings in `ingestion/chunk.ts:31`, into an attribute without escaping.
- Tool results reach the model as tool messages with an untrusted note (`chat/tools.ts:200`).

**Decision:**

- Replace stripping with escaping. In every untrusted string, including titles, locations, passage text, soul text, boundaries, memories and source names, replace `<` and `>` with their HTML entities, and replace `"` in attribute values.
- Escaping can't be rebuilt by nesting, and the model still reads the text.
- **Tests:** a fixture set of planted instructions (nested tags, spaced tags, attribute breakouts, "ignore previous instructions", requests for credentials), run with the mock model scripted to obey. The tests assert that the fence holds, that at most an approval card appears, that nothing runs or is accepted, and that no secret appears.

**Alternatives considered:**

- A classifier that detects injection. It is unreliable, and the real defense is that no lasting effect happens without the owner (FR-017).
- Recorded as an accepted limit: the model can still be talked into _asking_.

## R7. Uploads: content type and counts

**Evidence:**

- `app/api/knowledge/upload/route.ts:58-61` accepts a file if the MIME type **or** the extension is allowed. Size is checked at `:71-75`.
- Vercel client uploads (`:103-113`) rely on a signed token with the declared types and size.
- `knowledge-service.ts:67-99` validates the declared type and size.
- There is no content sniffing and no per-persona file count.

**Decision:**

- Require both an allowed MIME type and an allowed extension.
- After upload and before indexing, check the first bytes: a PDF must start with `%PDF-`, and text and Markdown must decode as UTF-8 with no NUL bytes. This happens in ingestion for both upload paths.
- A mismatch marks the source failed and indexes nothing.
- Add a per-persona source limit, `KNOWLEDGE_MAX_SOURCES_PER_PERSONA`, default 200.
- Add refusal tests for type, size, count and content mismatch.

**Rationale:** checking the first bytes covers the three allowed types without a dependency.

## R8. Abuse limits

**Evidence:** no limits on `/api/chat`, tool calls or ingestion. There are only per-request caps: 8,000 characters, 10 approvals, 5 steps and the memory proposal cap.

**Decision:**

- Add a small Postgres-backed fixed-window counter keyed by owner and action, shared across serverless instances.
- Defaults are sized for one owner and changeable by env:

  | Action            | Default limit     |
  | ----------------- | ----------------- |
  | Chat replies      | 60 per 10 minutes |
  | Tool executions   | 120 per hour      |
  | Source ingestions | 50 per hour       |

- When a limit is hit, the user gets a plain message saying when they can try again, and an HTTP 429.
- Add tests for the limit and the reset.

**Alternatives considered:**

- In-memory limits: they reset per instance on serverless.
- Vercel Firewall rules: platform-specific. The project documents them as optional extra protection.

## R9. Deletion and files

**Evidence:**

- The storage delete is never called from `lib/` or `app/`.
- Removing a source keeps its uploaded file and snapshots on purpose (citations, 001 FR-013).
- Persona hard delete exists only as a repository function with a cascade (`repos/personas.ts:299-310`). It has no action; that comes in R5.

**Decision:**

- Persona hard delete, built in R5 and governed here, must delete the persona's uploaded files and snapshots as well as its rows. It deletes the files after the database transaction commits, retrying failures from a list of pending deletions so no file is left orphaned for good.
- Source removal keeps the original file while any citation snapshot needs it. That is accepted by design and recorded as a threat-model row with the owner's reason.
- Test: after a persona delete, no row and no stored file for that persona remains.

## R10. Release inventory and secrets scan (owner decision 2026-11-07: full history plus the published tree)

**Evidence:**

- No SECURITY.md, NOTICE or THIRD-PARTY file is tracked. `LICENSE` is MIT.
- CI has no secrets or licence step.
- Pattern grep of the tracked tree found no common key formats. History has not been scanned.
- Found in the tree:
  - a deploy URL in `docs/REPO-REVIEW.md:71` and `specs/001-grounded-persona-chat/checklists/r4-live-check.md:41-44`, the latter with real record ids;
  - `generator: "v0.app"` in `app/layout.tsx:9`;
  - agent-coordination files (`AGENTS.md`, `handoff.md`, `.claude/skills`, `.opencode/commands`, `.specify/`);
  - a possible screenshot, `public/images/personas.png`;
  - demo personas in `lib/mock-data.ts:122-195` without a "synthetic" label.
- History has 70 commits from 5 identities: the owner's personal and noreply addresses, an organization address, `v0` and `vercel[bot]`. There are no `Co-authored-by` or `Signed-off-by` trailers.

**Decisions:**

- **Secrets scan:** TruffleHog (open-source scanner, available as a GitHub Action, no licence key needed) over the full history and over the tree. Run it as a CI job on pull requests (diff) and on demand (full history).
  - Gitleaks' GitHub Action needs a paid licence for organization repos, so it was rejected for CI. It can still be run locally.
  - Findings that are verified false positives are listed in the inventory with a reason.
- **Inventory:** a generated report, `release/inventory.md`, listing every tracked file with a disposition of publish, remove or rewrite. It records history findings (authors, prefix-style subject lines, deploy references, secrets) with a resolution for each.
  - If Q10 chooses a fresh repository, the inventory is generated again for the published tree.
  - **Recommendation:** agent-coordination files are kept, because they document the open workflow, but must contain no private data. Deploy URLs and real record ids are rewritten.
- **Licences:** use `pnpm licenses list --prod --json`, which is built into pnpm and needs no new dependency.
  - Allowed: MIT, ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0, 0BSD, CC0-1.0, BlueOak-1.0.0 and Unlicense. Anything else is flagged.
  - Generate `THIRD_PARTY_NOTICES.md` from the same output.
  - A CI step fails on a licence that isn't allowed or accepted.
- **SECURITY.md:** use GitHub private vulnerability reporting (the owner turns it on when the repository goes public, together with SECURITY.md, or on the fresh public repository if Q10 chooses one), with what to include, supported versions (latest release) and a target first response of 7 days. Link it from the README in R12.

## R11. Review record (owner decision 2026-11-07, Q14)

**Decision:**

- While the project has one maintainer and the code is written by an agent, the owner's recorded PR review is the non-author review: a GitHub review with written comments that covers the listed threat-model rows, not only a merge.
- The record file, `reviews/write-tools.md`, links that review, lists the rows and findings, and states the outcome.
- R11 can't start until the record says "passed" and every write-tool row is closed or accepted.

## R12. What stays out

These are recorded as future threat-model rows with status `deferred`, so they are visible, not closed:

- multi-user threats (005);
- rooms (002), research runs (007) and books (008);
- service-specific connectors (R13);
- hosting-platform protections such as a firewall and an egress proxy, documented as optional.
