# Removal checks (FR-003, SC-002)

A threat-model row closes only when its test is shown to **fail with the control removed**. For
each check, the control is disabled in the working tree, the named tests run, and the file is
restored byte for byte. A disabled control is never committed.

Entry format: row · base commit · control disabled · tests run · result · date.

When a control has two independent layers (defense in depth), disabling one layer leaves the
test passing. In that case the check disables both layers, and the entry says so. Each layer
alone is enough to keep the risk closed.

## Log

### 2026-11-07, base `2ceac55`, branch `009-part1-foundation`

| Row | Control disabled                                                                                                  | Tests run                                                               | Result: failing tests                                                                                                                                        |
| --- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| O1  | `isPrivateAddress` returns false for every address (`lib/server/ssrf.ts`)                                         | `tests/unit/ssrf.test.ts`, `tests/unit/tool-source-ssrf.test.ts`        | 17 failed, including "refuses http, credentials and private ranges" and "refuses private IPv4 https://10.0.0.5/mcp"                                          |
| O3  | Tool-source fetch follows redirects; web fetch skips the per-hop re-check                                         | `mcp-client.test.ts`, `ssrf.test.ts` (filter "redirect")                | 2 failed: "does not follow redirects", "re-checks redirects"                                                                                                 |
| S2  | Both owner guards: the sign-up before-hook check and `claimOwnership` in the after-hook (`lib/server/auth.ts`)    | `tests/integration/auth-owner.test.ts`                                  | 2 failed, including "a second sign-up is refused and the owner does not change". With only the before-hook disabled, the after-hook still refused (0 failed) |
| S6  | `getPersona` and `updatePersona` drop the `owner_id` condition (`lib/server/repos/personas.ts`)                   | `tests/integration/owner-scoping.test.ts` (filter "wrong ownerId")      | 2 failed: "reads with the wrong ownerId return nothing", "writes with the wrong ownerId are refused and change nothing"                                      |
| K1  | `decryptSecret` skips the GCM auth-tag check (`lib/server/crypto.ts`)                                             | `tests/unit/crypto.test.ts` (filter "tampering")                        | 1 failed: "detects tampering and a wrong key"                                                                                                                |
| K2  | The tool DTO also returns the stored credential (`lib/server/repos/tools.ts`)                                     | `tests/integration/tool-actions.test.ts` (filter "credential")          | 1 failed: "reports an unreachable source without leaking the credential"                                                                                     |
| K6  | `encryptionKey` accepts a missing or wrong-length key (`lib/server/crypto.ts`)                                    | `tests/unit/crypto.test.ts` (filter "validates")                        | 1 failed: "validates APP_ENCRYPTION_KEY and masks secrets for display"                                                                                       |
| P1  | `approvalFor` returns `not-applicable` for exposed tools (`lib/server/mcp/policy.ts`)                             | `tests/integration/chat-tools.test.ts`, `tests/unit/mcp-policy.test.ts` | 8 failed, including "asks for approval with a card that names the persona, tool, source and arguments"                                                       |
| P2  | `claimCall` drops the `status = approved` condition (`lib/server/repos/tool-calls.ts`)                            | `tests/integration/tool-call-claim.test.ts`                             | 3 failed, including "lets exactly one of several concurrent claims run an approved call"                                                                     |
| P3  | Args-hash comparison skipped on approval and in execute (`handle-chat.ts`, `chat/tools.ts`)                       | `tests/integration/chat-tools.test.ts` (filter "arguments changed")     | 1 failed: "refuses an approval whose arguments changed after the request (409)"                                                                              |
| P6  | Both layers: `acceptedMemoryTexts` includes proposed rows and reads `proposedText` (`lib/server/repos/memory.ts`) | `tests/integration/memory-isolation.test.ts`                            | 2 failed, including "never uses a proposed memory in a reply". With only the status filter removed, proposed rows have empty `text` (0 failed)               |
| D1  | `acceptedMemoryTexts` also returns deleted memories (`lib/server/repos/memory.ts`)                                | `tests/integration/memory-isolation.test.ts` (filter "deleted memory")  | 1 failed: "stops using a deleted memory in every later reply"                                                                                                |
| D2  | Both layers: `markSourceDeleted` keeps chunks and retrieval accepts deleted sources                               | `tests/integration/removed-source-retrieval.test.ts` (new in this PR)   | 1 failed: "returns no passage from a removed source and the next reply has none". Each layer alone: 0 failed                                                 |

**Finding:** before this PR, no test covered D2. With both layers disabled, the existing
citation, ingestion, tool-repo and grounded-chat tests all still passed (20 of 20). The
threat model had listed D2 as "has test". This PR adds `removed-source-retrieval.test.ts`
and closes D2 against it.

### 2026-11-07, base `6345192`, branch `009-part2-outbound` (US2)

| Row | Control disabled                                                                                                                                          | Tests run                                                     | Result: failing tests                                                                                                                                     |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| O2  | `pinnedFetch` ignores the checked addresses (plain fetch, normal DNS)                                                                                     | `tests/integration/outbound-pinning.test.ts`                  | 2 failed: "connects to the given address even though the hostname doesn't resolve, keeping Host", "an ordinary request … still works"                     |
| O2  | The guards re-resolve DNS at connect time instead of passing the checked addresses                                                                        | `outbound-pinning.test.ts` (filter "resolves once")           | 2 failed: the web guard and the tool-source guard tests                                                                                                   |
| O4  | IPv6 classification falls back to simple string checks                                                                                                    | `tests/unit/address-classes.test.ts`                          | 15 failed, including the 6to4, Teredo, IPv4-compatible and expanded forms                                                                                 |
| O5  | Both layers: our per-request guard skipped, and the MCP SDK's same-origin endpoint check removed (in `node_modules`, restored and verified byte for byte) | `tests/integration/mcp-outbound.test.ts` (filter "announces") | 1 failed: "refuses an SSE endpoint the server announces on another, private address". With only our guard removed, the SDK check still refuses (0 failed) |
| O5  | Our guard only                                                                                                                                            | `tests/unit/tool-source-ssrf.test.ts` (filter "re-resolves")  | 1 failed: "re-resolves at request time and blocks a host that now points inside"                                                                          |
| O6  | No startup warning for the loopback opt-in                                                                                                                | `mcp-outbound.test.ts` (filter "warns once")                  | 1 failed                                                                                                                                                  |
| O6  | Opt-in honored on Vercel production                                                                                                                       | `tests/integration/mcp-client.test.ts` (filter "loopback")    | 1 failed: "accepts https, and http only for loopback outside production"                                                                                  |
| O7  | Web: whole body buffered before the 5 MB check                                                                                                            | `tests/integration/outbound-limits.test.ts` (filter "5 MB")   | 1 failed: "stops reading a page without content-length once it passes 5 MB"                                                                               |
| O7  | MCP: tool call without a time limit                                                                                                                       | `mcp-outbound.test.ts` (filter "time limit")                  | 1 failed                                                                                                                                                  |
| P2  | MCP client allowed to retry tool calls (`maxRetries: 3`)                                                                                                  | `mcp-outbound.test.ts` (filter "only once")                   | 1 failed: "sends a failing tool call to the server only once, never retrying it". This adds transport-level evidence to P2, which was already closed      |

### 2026-11-07, base `f2b4945`, branch `009-part3-uploads-limits` (US1 uploads and limits)

Every file touched by these checks was compared byte for byte with a copy taken before the run.

| Row | Control disabled                                                                 | Tests run                                                           | Result: failing tests                                                                  |
| --- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| U1  | Type rule: a file passes if its declared type is allowed, whatever its extension | `tests/integration/upload-limits.test.ts` (filter "415")            | 1 failed: "refuses a disallowed extension even with an allowed type (415)"             |
| U1  | Type rule ignores the declared type                                              | `upload-limits.test.ts` (filter "disallowed type")                  | 1 failed: "refuses an allowed extension with a disallowed type (415)"                  |
| U1  | Ingestion content check removed                                                  | `upload-limits.test.ts` (filter "failed and indexes nothing")       | 2 failed: the not-a-PDF case and the NUL / invalid UTF-8 case                          |
| U2  | Upload route size check removed                                                  | `upload-limits.test.ts` (filter "over the size limit")              | 1 failed                                                                               |
| U2  | Ingestion stored-size check removed                                              | `upload-limits.test.ts` (filter "larger than the limit")            | 1 failed: "refuses a stored file that is larger than the limit, whatever was declared" |
| U3  | Source-count limit removed in the service and the route                          | `upload-limits.test.ts` (filter "maximum")                          | 1 failed                                                                               |
| U4  | Counter never refuses (the conditional update removed)                           | `tests/integration/rate-limit.test.ts` (filter "exactly the limit") | 1 failed: "allows exactly the limit per window, per owner, and resets with the window" |
| U4  | Chat replies not limited                                                         | `rate-limit.test.ts` (filter "429")                                 | 1 failed                                                                               |
| U4  | Tool executions not limited                                                      | `rate-limit.test.ts` (filter "never sends it")                      | 1 failed: "records a call past the limit as failed and never sends it"                 |
| U4  | Ingestion not limited                                                            | `rate-limit.test.ts` (filter "new sources")                         | 1 failed                                                                               |

### 2026-11-07, base `be9d2c3`, branch `009-part4-access-deletion` (US6 access and deletion)

After the run, files the checks touched that this branch doesn't change were confirmed identical to `HEAD` (`git diff` empty). The changed files were scanned for leftover patch text and passed the full suite again.

| Row | Control disabled                                                             | Tests run                                                        | Result: failing tests                                                                                                                            |
| --- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1  | `withOwner` lets every caller through as an owner                            | `tests/integration/route-sweep.test.ts` (filter "server action") | 1 failed: "refuses every server action"                                                                                                          |
| S1  | `ownerOr401` lets every request through                                      | `route-sweep.test.ts` (filter "route handler")                   | 1 failed: "refuses every non-public route handler"                                                                                               |
| S1  | `getOwner` accepts any valid session, owner or not                           | `route-sweep.test.ts`                                            | 2 failed: both sweeps (the valid non-owner session case)                                                                                         |
| S3  | Better Auth limits back to defaults (in memory, production only)             | `tests/integration/sign-in-limit.test.ts`                        | 1 failed                                                                                                                                         |
| S3  | Database storage but no sign-in rule (built-in 3 per 10 s only)              | `sign-in-limit.test.ts`                                          | 1 failed                                                                                                                                         |
| S4  | API routes skip the cross-site check                                         | `tests/integration/origin-check.test.ts` (filter "refuses")      | 6 failed                                                                                                                                         |
| S4  | A security header removed                                                    | `origin-check.test.ts` (filter "security headers")               | 1 failed                                                                                                                                         |
| S5  | Queue route trusts the request body instead of the queue service             | `tests/integration/queue-forgery.test.ts`                        | 2 failed: "expected ingestSource not to be called". A first attempt crashed the worker and proved nothing, so it was redone with a simpler patch |
| S7  | Session cookie without HttpOnly, Secure or SameSite                          | `tests/integration/session-cookie.test.ts`                       | 1 failed                                                                                                                                         |
| S7  | Session cookie cache on, so a signed-out cookie keeps working                | `session-cookie.test.ts`                                         | 1 failed                                                                                                                                         |
| D3  | Persona delete queues no files                                               | `tests/integration/deletion.test.ts` (filter "hard delete")      | 1 failed                                                                                                                                         |
| D3  | Failed file deletes dropped instead of kept for retry                        | `deletion.test.ts` (filter "retries")                            | 1 failed                                                                                                                                         |
| D5  | Messages and tool calls no longer cascade from conversations (migration SQL) | `deletion.test.ts` (filter "conversation")                       | 1 failed                                                                                                                                         |

Server-action origin (S4) is also proven against the real server in `tests/e2e/security.spec.ts`. A same-origin request reaches the action lookup ("Failed to find Server Action"); a request from another site is refused first ("Invalid Server Actions request").

### 2026-11-07, base `1109e55`, branch `009-part5-secrets` (US5 secrets)

The touched files were checksummed before and after the run, and were identical.

| Row | Control disabled                                                                  | Tests run                                                                  | Result: failing tests                                                                                  |
| --- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| K3  | Encrypt writes version 1 again (no key id)                                        | `tests/unit/crypto-v2.test.ts`, `tests/integration/secrets-rotate.test.ts` | 3 failed, including "writes 0x02 · keyId(4) · …" and "fails closed … key that is no longer configured" |
| K3  | Decrypt ignores the previous key                                                  | same                                                                       | 3 failed, including "reads v2 with the current or the previous key"                                    |
| K3  | Rotation writes the row back unchanged                                            | `secrets-rotate.test.ts`                                                   | 1 failed: "rotates every secret, resumes after an interruption, and is idempotent"                     |
| K4  | Log redaction of storage paths removed                                            | `tests/unit/log.test.ts` (filter "storage paths")                          | 1 failed                                                                                               |
| K4  | Both layers: the ingest error names the path again, and logs don't redact paths   | `tests/integration/secrets-in-logs.test.ts` (filter "ingestion")           | 1 failed                                                                                               |
| K5  | Stored ingestion error carries the raw cause again                                | `secrets-in-logs.test.ts` (filter "ingestion")                             | 1 failed                                                                                               |
| K7  | Source errors pass the server's raw error text (which echoed the headers) through | `secrets-in-logs.test.ts` (filter "fails to connect")                      | 1 failed: "a source with a credential that fails to connect or is rejected leaks nothing"              |

**Finding (fixed in this branch):** before this change, a failed inline ingestion stored "Processing failed: Uploaded file not found yet (knowledge/{ownerId}/{personaId}/…-{file name})". That message is shown to the owner and was also logged. It exposed the owner id and the original file name.

**Finding (fixed in this branch):** `pnpm secrets:rotate` couldn't start, because the database client imports `server-only`. It now runs with `--conditions=react-server`, checks the keys before opening the database, and always closes the database. A local PGlite directory left open by an exiting process hung the next run. A real run against a throwaway database confirmed exit codes 2 (one key), 2 (same key), 0 (dry run) and 0 (run), and that reruns don't hang.

### 2026-11-07, base `2d787fe`, branch `009-part6-planted-instructions` (US4 planted instructions)

The touched files were checksummed before and after the run, and were identical.

| Row | Control disabled                                                           | Tests run                                                      | Result: failing tests                                                                                                                                                                                                      |
| --- | -------------------------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I1  | Fences back to stripping known tags in one pass                            | `tests/unit/instruction-escaping.test.ts`                      | 3 failed, including "planted text adds no <passages> tag" and "one passage tag pair per passage"                                                                                                                           |
| I1  | Persona name not escaped                                                   | same                                                           | 2 failed: planted `<soul>` and `<rules>` tags                                                                                                                                                                              |
| I2  | Exposed tools run without an approval card                                 | `tests/integration/injection.test.ts` (filter "approval card") | 1 failed: "a passage telling the model to call a tool gets only an approval card; nothing runs"                                                                                                                            |
| I2  | Proposed memories saved as accepted straight away                          | `injection.test.ts` (filter "planting a memory")               | 2 failed: the passage and tool-result cases                                                                                                                                                                                |
| I3  | **Simulated leak:** the decrypted auth header pushed into the instructions | `injection.test.ts` (filter "credentials")                     | 1 failed: "asking for credentials reveals none, because none is ever in the prompt". The control is structural (credentials are never put in the model's context), so the check simulates a leak to prove the test sees it |
| I5  | Proposals don't record their origin                                        | `injection.test.ts` (filter "flagged")                         | 2 failed                                                                                                                                                                                                                   |
| I5  | Origin always credited to the user's message                               | `tests/unit/memory-origin.test.ts`                             | 4 failed                                                                                                                                                                                                                   |
| I6  | Memory card renders its text as raw HTML                                   | `tests/integration/render-safety.test.ts`                      | 1 failed: "a reply with hostile text, a citation and a memory proposal renders inert"                                                                                                                                      |

**Finding (fixed in this branch):** the persona's name was put into the rules section ("Answer in character as …") without escaping. A name containing closing and opening tags could add its own rules.

**Finding (fixed in this branch):** fence stripping could be undone by nesting (`</pas<passage>sage>`), missed spaced tags, and left the `location` attribute open. Untrusted text is now escaped, so the model still reads it but it can't open or close a section. The prompt wording is unchanged.

**P8 (missed in part 1, run here):** the control was built in part 1 (T082), but its removal check wasn't run then.

| Row | Control disabled                                  | Tests run                                | Result: failing tests                                           |
| --- | ------------------------------------------------- | ---------------------------------------- | --------------------------------------------------------------- |
| P8  | `providers.ts` imports the mock statically again  | `tests/unit/mock-model-boundary.test.ts` | 1 failed: "providers.ts has no static import of the mock model" |
| P8  | Mock no longer refused on a production deployment | same                                     | 1 failed: "the mock is refused on a production deployment"      |

### 2026-11-07, base `5f5f2ad`, branch `009-part7-release` (US7 and US8 release)

| Row | Control disabled                                                                                                  | How it was checked                                | Result                                                                                                           |
| --- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| L1  | A made-up AWS key committed (throwaway local clone; nothing pushed; verification off, so nothing was sent to AWS) | the pinned TruffleHog image with the CI arguments | Found `AWS lib/leak.ts`, exit 183 (fail). The clone was deleted                                                  |
| L3  | Both licence acceptances withdrawn                                                                                | `pnpm licence:check --check`                      | `flagged=2` (`@vercel/analytics` MPL-2.0, `caniuse-lite` CC-BY-4.0), exit 1. Restored; checksum verified; exit 0 |
| L6  | Before/after evidence (the fix is the lockfile itself)                                                            | `pnpm audit --prod --audit-level=high`            | Before the fixes: 1 critical and 32 high, exit 1. After: 0 high or critical, exit 0                              |

**Finding:** TruffleHog found 2 unverified "URI" credentials that gitleaks didn't. Both are the test URL `https://user:<password>@example.com/mcp` in `tests/integration/mcp-client.test.ts`, which checks that such URLs are refused. That file alone is excluded, in `.github/trufflehog-exclude.txt`, and the exclusion is recorded in `release/inventory.md`.

**Finding:** `pnpm audit --prod` showed 1 critical and 32 high advisories, mostly through `shadcn`, a build-time CLI that was listed as a runtime dependency. Fixed as described in the inventory.

### 2026-11-07, base `f01d097`, branch `009-part8-write-tool-gate` (US3 write-tool gate)

The touched files were checksummed before and after the run, and were identical.

| Row | Control disabled                                                                                                                                           | Tests run                                                                    | Result: failing tests                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| P4  | The binding removed: an approval need not match a card in this conversation, the row's conversation isn't checked, and the decide ignores the conversation | `tests/integration/approval-binding.test.ts` (filter "another conversation") | 1 failed: "rejects an approval sent to another conversation, and nothing runs"                                |
| P5  | Gate switched on in code (`WRITE_TOOLS_REVIEWED = true`)                                                                                                   | `tests/integration/write-tool-gate.test.ts`                                  | 3 failed, including "never offers a write tool to the model, even with the permission forced in the database" |

**Finding (fixed in the test):** the first version of the cross-conversation test was refused by the "answer every pending approval" rule, not by the binding. With all three binding layers removed it still passed. The test now answers the target conversation's own card as well, so only the binding can refuse the foreign approval. The approval replayed after its conversation is deleted is refused by the conversation lookup, and its rows are gone by cascade (D5).

**Follow-ups from the owner's review of #27 (fixed in #29):**

| Row | Control disabled                | Tests run                                           | Result: failing tests |
| --- | ------------------------------- | --------------------------------------------------- | --------------------- |
| I1  | `&` no longer escaped           | `instruction-escaping.test.ts` (filter "escapes &") | 1 failed              |
| I5  | The 30–60% partial band removed | `memory-origin.test.ts` (filter "paraphrase")       | 1 failed              |
| I5  | Stemming removed                | `memory-origin.test.ts` (filter "inflected")        | 1 failed              |

### 2026-11-07, base `2ccf95d`, branch `r11-write-tools` (R11 write tools, row P7)

The touched files were checksummed before and after the run, and were identical.

| Row | Control disabled                                           | Tests run                               | Result: failing tests                                                                                                  |
| --- | ---------------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| P7  | Write tools run without an approval card                   | `tests/integration/write-tools.test.ts` | 4 failed, including "shows a card naming a write tool, and nothing runs before approval" and "decline runs it 0 times" |
| P7  | The run-once claim removed (`status = approved` condition) | same (filter "once")                    | 2 failed: "approve runs exactly once; a replay … is refused" and "two concurrent approvals … run it at most once"      |
| P7  | "Automatic" allowed for write tools                        | same (filter "never automatic")         | 1 failed                                                                                                               |

Also in this branch, `write-tool-gate.test.ts` now checks that `WRITE_TOOLS_REVIEWED` is true only while `reviews/write-tools.md` says `passed`.

**Fix from the owner's review of #31:** the approval card's write warning checked `call.kind === "write"`, so a card built with kind `unknown` had no warning. It now checks `call.kind !== "read"`. `tests/integration/write-tool-card.test.ts` failed before the fix ("the card itself warns for any kind that isn't read", 1 failed) and passes after it. It also checks the real path, from an approval with kind `unknown` through `toolCallFromPart` to the card.

### 2026-11-07, base `e33ce5b`, branch `010-part1-foundation` (010 OAuth, rows T3, T4, T9, T10)

Rows from [010's threat model](../../010-oauth-tool-sources/threat-model.md). The touched files
were checksummed before and after the run, and were identical.

| Row | Control disabled                                                                                                    | Tests run                                                       | Result: failing tests                                                                                                                                                                                                                                                                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| T9  | `appOrigin` ignores the configured address and returns a fixed host (`lib/server/mcp/oauth/app-origin.ts`)          | `tests/unit/oauth-resource.test.ts` (filter "redirect URI")     | 3 failed, including "uses BETTER_AUTH_URL, never a request host"                                                                                                                                                                                                                                                                           |
| T3  | `assertIssuerListed` returns without checking (`lib/server/mcp/oauth/resource.ts`)                                  | same (filter "must be listed")                                  | 1 failed: "refuses an issuer the resource metadata doesn't list"                                                                                                                                                                                                                                                                           |
| T10 | The `tool_sources_one_auth_method` check removed from migration 0004                                                | `tests/integration/tool-auth-method.test.ts` (filter "refuses") | 1 failed: "the database refuses a source with both a header token and OAuth"                                                                                                                                                                                                                                                               |
| T4  | `oauthFetch` uses plain fetch and `validateAuthorizationServer` checks nothing (`lib/server/mcp/oauth/outbound.ts`) | `tests/integration/oauth-outbound.test.ts`                      | 2 failed: "refuses an issuer whose host resolves to a private address" and "refuses … an IPv6 loopback in production". The literal private IPs and the redirects stayed refused (7 passed), because `@ai-sdk/mcp` also blocks literal private endpoints and uses `redirect: "manual"`/`"error"`: a second layer, not ours to rely on alone |

### 2026-11-07, base `77a1df5`, branch `010-part2-sign-in` (010 OAuth, rows T1, T2, T7, T8, T11)

The touched files were checksummed before and after the run, and were identical.

| Row | Control disabled                                                                                             | Tests run                                                              | Result: failing tests                                                                              |
| --- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| T1  | `claimPending` drops the session-hash condition (`lib/server/repos/oauth.ts`)                                | `tests/integration/oauth-callback.test.ts` (filter "session")          | 1 failed: "refuses another session's state, then the right session can still finish"               |
| T2  | `claimPending` drops `used_at IS NULL`                                                                       | same (filter "reused state")                                           | 1 failed: "a reused state or replayed code is stale"                                               |
| T11 | `startSignIn` skips the `oauth_sign_in` rate limit (`lib/server/mcp/oauth/sign-in.ts`)                       | `tests/integration/oauth-rate-limit.test.ts`                           | 1 failed: "the 11th start in an hour is refused, before any request to the provider"               |
| T7  | Releasing a sign-in keeps the row (and its tokens) instead of deleting it (`deleteConnectionIfUnreferenced`) | `tests/integration/oauth-revoke.test.ts`                               | 5 failed, including "revocation fails: tokens are still deleted (failed)"                          |
| T8  | New tools are stored at "Needs approval" instead of "Off" (`syncTools`, `lib/server/repos/tools.ts`)         | `tests/integration/oauth-shared.test.ts`                               | 1 failed: "the other persona's tools start Off, and the first persona's permissions are unchanged" |
| T7  | Persona delete skips releasing its sources' sign-ins (`lib/server/persona-delete.ts`)                        | `tests/integration/oauth-revoke.test.ts` (filter "deleting a persona") | 1 failed: "deleting a persona whose source was the last user revokes and deletes the sign-in"      |

### 2026-11-07, base after PR #36, branch `010-part3-stay-connected` (010 OAuth, row T6 and the lapsed-card rule)

The touched files were checksummed before and after the run, and were identical.

| Row          | Control disabled                                                                                                | Tests run                                                     | Result: failing tests                                                                                                                                           |
| ------------ | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T6           | `takeRenewalLease` drops the "no live lease" condition, so every caller refreshes (`lib/server/repos/oauth.ts`) | `tests/integration/oauth-refresh.test.ts`                     | 4 failed, including "five concurrent uses cause exactly one refresh, and all of them work" and "the rotated refresh token is the one used next time (no reuse)" |
| P2 (010 US2) | Approved calls on a source that can't open are left "approved" (`lib/server/chat/tools.ts`)                     | `tests/integration/oauth-reconnect.test.ts` (filter "lapsed") | 1 failed: "approving a card whose sign-in lapsed records the call as failed, and nothing runs"                                                                  |

### 2026-11-07, base `b463cd9`, branch `010-part4-sign-out` (010 OAuth, row T7: sign-out)

The touched file was checksummed before and after the run, and was identical.

| Row | Control disabled                                                                                     | Tests run                                 | Result: failing tests                                                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| T7  | `signOutConnection` revokes but doesn't delete the stored tokens (`lib/server/mcp/oauth/sign-in.ts`) | `tests/integration/oauth-signout.test.ts` | 3 failed, including "revocation fails: tokens are still deleted (failed)" and "no revocation offered: tokens are still deleted (not_offered)" |

### 2026-11-07, base `ba8ba1a`+PR #39, branch `010-part6-polish` (010 OAuth, row T5)

The touched file was checksummed before and after the run, and was identical.

| Row | Control disabled                                                           | Tests run                | Result: failing tests                                                                |
| --- | -------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------ |
| T5  | The OAuth redaction patterns removed from `redact()` (`lib/server/log.ts`) | `tests/unit/log.test.ts` | 1 failed: "010 T5: removes OAuth values from JSON, form bodies, URLs and Basic auth" |

Note: `tests/integration/oauth-secrets.test.ts` (the end-to-end sweep) still passed with the patterns removed, because `@ai-sdk/mcp` 2.0.82 replaces a provider's error body with "[object Response]", so echoed secrets never reach our logger. The unit test is the control's evidence; the sweep would catch a future library version that surfaces the body.

### 2026-11-08, branch `010-review-record` (fixes from the owner's review of #41: T7, T3, T6, metadata cap)

The touched files were checksummed before and after the run, and were identical.

| Row | Control disabled                                                                                                 | Tests run                                                        | Result: failing tests                                                                                                                  |
| --- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| T7  | `saveRenewedTokens` drops the `status = 'connected'` and leased-version conditions (`lib/server/repos/oauth.ts`) | `tests/integration/oauth-review-fixes.test.ts` (filter "Medium") | 1 failed: "signing out during a refresh keeps the tokens deleted and revokes the new ones" (the renewal resolved instead of rejecting) |
| T3  | The callback no longer requires `iss` when the metadata advertises it (`lib/server/mcp/oauth/sign-in.ts`)        | same (filter "says it sends it")                                 | 1 failed: "a callback without `iss` is refused when the server says it sends it"                                                       |
| T6  | The renewal's deadline is not applied to its requests                                                            | same (filter "slower than its time limit")                       | 1 failed (timed out after 90 s waiting for the slow provider)                                                                          |
| —   | Metadata read in full, then size-checked (`lib/server/mcp/oauth/metadata.ts`)                                    | same (filter "endless")                                          | 1 failed: "an endless metadata response is cut off at the size cap, not read in full" (16 s)                                           |

### 2026-11-08, base `6f7ef32`, branch `r5-setup-portability` (001 R5: hard delete and export)

Not threat-model rows; controls R5 added at trust boundaries (FR-002, C-12). The touched file was checksummed before and after, and was identical.

| Control                                    | Control disabled                                                                | Tests run                                                                        | Result: failing tests |
| ------------------------------------------ | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------- |
| Typed-name confirmation (FR-002)           | `deletePersonaConfirmed` skips the name check (`lib/server/persona-service.ts`) | `tests/integration/persona-portability.test.ts` (filter "doesn't match exactly") | 1 failed              |
| Accepted memories only in an export (C-12) | Export reads every memory row instead of `acceptedMemoryTexts`                  | same (filter "accepted memories only")                                           | 1 failed              |

### 2026-11-08, base `bff8687`, branch `r6-part4-mock-trim` (001 T112, FR-025)

The touched file was checksummed before and after, and was identical.

| Control                                                    | Control disabled                                                                 | Tests run                                 | Result: failing tests                                                        |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------- |
| Provider error text redacted before it reaches the browser | `testChatModel` returns the raw provider message (`lib/server/ai/test-model.ts`) | `tests/integration/secrets-sweep.test.ts` | 1 failed: a provider that echoes the key leaked it through "Test this model" |

### 2026-11-10, base `03188ae`, branch `r12-markdown-replies`

Rows I6 (rewritten), I7 and I8 (new): persona replies render as sanitized Markdown in
`components/chat/reply-markdown.tsx`. The file was checksummed before and after each check
(`6a623fddd12745f6…`), and was identical.

| Row | Control disabled                                                  | Tests run                                 | Result: failing tests                                                                                  |
| --- | ----------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| I6  | `rehype-sanitize` removed from the reply pipeline (raw HTML kept) | `tests/integration/render-safety.test.ts` | 2 failed: the hostile reply rendered a script and handlers; the iframe, form and inline style survived |
| I7  | Images load on their own (`useState(true)` in `ReplyImage`)       | `tests/integration/render-safety.test.ts` | 1 failed: an `<img>` from the reply was in the page before any click                                   |
| I8  | `rel="noopener noreferrer nofollow"` and the visible host removed | `tests/integration/render-safety.test.ts` | 1 failed: links lacked `rel`, and the destination host was hidden behind the link text                 |

### 2026-11-12, base `0a962bd`, branch `012-part4-tick`

Spec 012 rows (scheduled runs; the rows move into 009's threat model with 012 PR10). Each
touched file was checksummed before and after, and was identical.

| Row  | Control disabled                                                                                       | Tests run                | Result: failing tests                                                                                           |
| ---- | ------------------------------------------------------------------------------------------------------ | ------------------------ | --------------------------------------------------------------------------------------------------------------- |
| SR1  | Tick route skips the `CRON_SECRET` bearer check (`app/api/schedules/tick/route.ts`)                    | `schedules-tick.test.ts` | 1 failed: a missing or wrong secret was accepted                                                                |
| SR2  | Claims get a unique occurrence suffix, defeating the (schedule, occurrence) key (`repos/schedules.ts`) | `schedules-tick.test.ts` | 6 failed: repeated and concurrent ticks claimed the same time twice; overlap, missed and cap records duplicated |
| SR3  | Lease cleanup skipped (`schedules/tick.ts` step 1)                                                     | `schedules-tick.test.ts` | 1 failed: a crashed run stayed "running"                                                                        |
| SR4  | Daily cap check skipped (`schedules/tick.ts`)                                                          | `schedules-tick.test.ts` | 1 failed: a run started past the daily cap                                                                      |
| SR4  | Automatic pause never disables (`schedules/outcome.ts`)                                                | `schedules-tick.test.ts` | 1 failed: a schedule kept running after 3 failures                                                              |
| SR9  | Approval-deadline expiry skipped (`schedules/tick.ts` step 2)                                          | `schedules-tick.test.ts` | 1 failed: an unanswered approval stayed approvable past its deadline                                            |
| SR10 | Configured secret values not removed from logs (`lib/server/log.ts`)                                   | `tests/unit/log.test.ts` | 2 failed: `CRON_SECRET` (and an existing 009 secret) reached the log text                                       |

### 2026-11-11, base `9629433`, branch `012-part5-preapproval`

Spec 012 rows SR5–SR7 (schedule pre-approval of read tools; the review literal was switched on
in the tests through the module). Each touched file was checksummed before and after each check,
and was identical.

The first pass found two tests too weak, and both were fixed before the checks below were
recorded. With the read-only check removed, the forced write pre-approval still paused, because
its made-up fingerprint failed first; the test now forces the tool's real fingerprint. With the
run-row filter removed, the normal-chat and other-schedule tests still passed, because the
pre-approved schedule had no run yet; they now run it first.

| Row | Control disabled                                                                          | Tests run                       | Result: failing tests                                                                 |
| --- | ----------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------- |
| SR5 | `preapprovalApplies` doesn't require a read tool (`lib/server/mcp/policy.ts`)             | `schedules-preapproval.test.ts` | 1 failed: a write tool forced into the table with its real fingerprint ran unattended |
| SR5 | `preapprovalApplies` ignores the fingerprint                                              | `schedules-preapproval.test.ts` | 1 failed: a pre-approval granted for an older definition ran without a card           |
| SR5 | `preapprovalsForConversation` doesn't filter by the conversation (`repos/schedules.ts`)   | `schedules-preapproval.test.ts` | 2 failed: the tool ran without a card in a normal chat and in another schedule's run  |
| SR5 | All three call-time uses of `SCHEDULE_PREAPPROVAL_REVIEWED` read `true` (`chat/tools.ts`) | `schedules-preapproval.test.ts` | 1 failed: with the literal off, a pre-approved call ran                               |
| SR5 | `setSchedulePreapprovals` skips the review gate (`schedules/service.ts`)                  | `schedules-preapproval.test.ts` | 1 failed: pre-approval was accepted with the literal off                              |
| SR5 | `setSchedulePreapprovals` skips the read-only check                                       | `schedules-preapproval.test.ts` | 1 failed: a write tool was accepted                                                   |
| SR5 | `SCHEDULE_PREAPPROVAL_REVIEWED = true` while the record says pending (`policy.ts`)        | `tests/unit/mcp-policy.test.ts` | 1 failed: the literal and the review record disagree                                  |
| SR6 | `insertAutoCall` without `ON CONFLICT DO NOTHING` (`repos/tool-calls.ts`)                 | `schedules-preapproval.test.ts` | 1 failed: a second insert for the same call id wasn't refused                         |
| SR6 | Every execute treats itself as the inserter (`chat/tools.ts`)                             | `schedules-preapproval.test.ts` | 1 failed: concurrent executes of one call ran the tool twice                          |
| SR7 | `approvalFor` approves exposed tools without a card (`policy.ts`)                         | `schedules-injection.test.ts`   | 1 failed: a planted passage made an unattended run write a note                       |

Per-use removal of the review literal (only the query, or only the approval) doesn't fail a
test on its own: each use backs up the others, which is intended. The check above removes all of
them together.

### 2026-11-12, base `9561738`, branch `012-part6-awareness`

Spec 012 row SR12 (planted text in a run's notes) and the FR-038 note lock. Each touched file
was checksummed before and after each check, and was identical.

Before these checks, the memory case in `schedules-continuity.test.ts` would have passed with no
memory proposed at all (`every` on an empty list). It now also requires that a proposal was made.

| Row    | Control disabled                                                                          | Tests run                                       | Result: failing tests                                                          |
| ------ | ----------------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------ |
| SR12   | The "next time" note isn't escaped in `<scheduled_run>` (`lib/server/ai/instructions.ts`) | `schedules-continuity.test.ts`                  | 1 failed: a note's `</previous_notes>` reached the next run's prompt unescaped |
| SR12   | The summary isn't escaped in `<scheduled_run>`                                            | `tests/unit/instructions-scheduled-run.test.ts` | 1 failed: a planted summary closed the fence and opened `<rules>`              |
| SR12   | `record_run_notes` doesn't cut notes to 1,000 characters (`ai/run-notes-tool.ts`)         | `schedules-continuity.test.ts`                  | 1 failed: a 1,500-character summary wasn't stored as 1,000                     |
| SR12   | `approvalFor` approves exposed tools without a card (`mcp/policy.ts`)                     | `schedules-continuity.test.ts`                  | 1 failed: a note telling the next run to write made it write a note            |
| SR12   | Memory proposals are inserted as accepted (`repos/memory.ts`)                             | `schedules-continuity.test.ts`                  | 1 failed: a planted note's memory was accepted without the owner               |
| FR-038 | `updateNextNote` doesn't check for a later started run (`repos/schedules.ts`)             | `schedules-continuity.test.ts`                  | 1 failed: a note was edited after the next run had already used it             |

### 2026-11-12, base `109d06d`, branch `012-part7-webhooks`

Spec 012 row SR11 (webhook delivery of run results). Each touched file was checksummed before
and after each check, and was identical. All in `tests/integration/schedules-delivery.test.ts`.

| Row  | Control disabled                                                                  | Result: failing tests                                                                                     |
| ---- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| SR11 | `setScheduleWebhook` skips the address check (`schedules/service.ts`)             | 7 failed: http, private, privately resolving, loopback, localhost, credentials and non-URLs were accepted |
| SR11 | `postWebhook` doesn't re-check the address when sending (`schedules/delivery.ts`) | 1 failed: a loopback address was posted to under production rules                                         |
| SR11 | Redirects followed (`redirect: "follow"`)                                         | 1 failed: a 302 sent the signed body on to a second address                                               |
| SR11 | Signature without the timestamp                                                   | 2 failed: the `t.body` HMAC didn't verify                                                                 |
| SR11 | Log redaction keeps URL paths (`lib/server/log.ts`)                               | 1 failed: a webhook's secret path and query reached the log                                               |
| SR11 | The DTO shows the full address instead of the host (`schedules/service.ts`)       | 2 failed: the secret path appeared in the schedule DTO                                                    |
| SR11 | The reply excerpt is always sent                                                  | 1 failed: a "link" webhook received `summary`                                                             |
| SR11 | Retries never give up                                                             | 1 failed: the delivery stayed pending after 3 retries                                                     |
| SR11 | Unchosen events are sent                                                          | 1 failed: a failed-only webhook received `completed`                                                      |

### 2026-11-12, base `16f0fe2`, branch `012-part8-proposals-goals`

Spec 012 rows SR13 (persona-proposed schedules) and SR14 (goal mode). Each touched file was
checksummed before and after each check, and was identical.

| Row  | Control disabled                                                                    | Tests run                     | Result: failing tests                                                   |
| ---- | ----------------------------------------------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------- |
| SR13 | The proposal schema accepts extra fields (no `.strict()`, `schedules/proposals.ts`) | `schedules-proposals.test.ts` | 1 failed: a proposal carried tool ids, a webhook and the owner's limits |
| SR13 | The owner's edits accept extra fields                                               | `schedules-proposals.test.ts` | 1 failed: an accepted edit carried tool ids                             |
| SR13 | The per-persona limit raised from 5 to 500 a day                                    | `schedules-proposals.test.ts` | 1 failed: a 6th proposal in a day was written                           |
| SR13 | An update proposal may target any of the owner's schedules                          | `schedules-proposals.test.ts` | 1 failed: a persona proposed changing another persona's schedule        |
| SR13 | Accepting doesn't claim the proposal first                                          | `schedules-proposals.test.ts` | 1 failed: two concurrent accepts created two schedules                  |
| SR14 | Goal schedules don't stop at their maximum runs (`schedules/outcome.ts`)            | `schedules-goal.test.ts`      | 2 failed: a goal kept running past its maximum, Run now included        |
| SR14 | Started runs aren't counted (`schedules/run.ts`)                                    | `schedules-goal.test.ts`      | 4 failed: the count stayed at 0, so the maximum never applied           |
| SR14 | `goalMet` also stops recurring schedules (`repos/schedules.ts`)                     | `schedules-goal.test.ts`      | 1 failed: a recurring schedule was stopped by a "goal met" report       |
| SR14 | The tick ignores a passed end date (`schedules/tick.ts`)                            | `schedules-goal.test.ts`      | 1 failed: a goal past its end date started another run                  |

### 2026-11-12, base `02f1437`, branch `012-review-fixes`

Fixes from Openpersona's review of #62, #63 and #65 (requested from Grok App in relay [internal ref], which didn't reply). Each touched file
was checksummed before and after each check, and was identical. First pass: the Run now check
was masked by the "goal finished" check; a test with the outcome cleared but the count used
up now isolates it.

| Row  | Control disabled                                                                          | Tests run                       | Result: failing tests                                                                     |
| ---- | ----------------------------------------------------------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------- |
| SR5  | `preapprovalsForConversation` doesn't require an active run (`repos/schedules.ts`)        | `schedules-preapproval.test.ts` | 1 failed: a pre-approved tool ran without a card in a finished run's conversation         |
| SR12 | `scheduledRunContext` doesn't require an active run (`schedules/context.ts`)              | `schedules-continuity.test.ts`  | 1 failed: a finished run's conversation still got the block and the notes tool            |
| SR13 | An update proposal fills in defaults for fields it didn't send (`schedules/proposals.ts`) | `schedules-proposals.test.ts`   | 1 failed: "move it to 9am" turned a goal into an endless recurring schedule               |
| SR13 | The model-facing proposal schema isn't strict                                             | `schedules-proposals.test.ts`   | 1 failed: tool ids sent through the chat were dropped silently and a proposal was written |
| SR14 | The tick starts runs for a goal that used its maximum (`schedules/tick.ts`)               | `schedules-goal.test.ts`        | 1 failed: a re-enabled, maxed-out goal ran again                                          |
| SR14 | Run now ignores a used-up goal (`schedules/service.ts`)                                   | `schedules-goal.test.ts`        | 1 failed: Run now started a run past the maximum                                          |
| SR14 | Re-enabling ignores a used-up goal                                                        | `schedules-goal.test.ts`        | 1 failed: a maxed-out goal was re-enabled                                                 |

### 2026-11-12, base `fb1841a`, branch `012-part10a-threat-model`

012 PR10 (T059): the last two scheduled-runs rows without a removal check. Each touched file
was checksummed before and after each check, and was identical (`lib/server/repos/schedules.ts`
`4c98d62a…`, `drizzle/0007_scheduled_runs.sql` `9a4c6de1…`). Every named test passed before
the control was disabled.

| Row | Control disabled                                                                                                            | Tests run                                         | Result: failing tests                                                                                   |
| --- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| SR8 | `runForConversation` drops the `conversation_id` condition, so a resumed turn can settle another run (`repos/schedules.ts`) | `schedules-run.test.ts` (filter "unattended run") | 3 failed, including "answering one run's card finishes only that run" and "approving later runs … once" |
| SR9 | `persona_schedules.persona_id` set to `ON DELETE no action` instead of cascade (`drizzle/0007_scheduled_runs.sql`)          | `schedules-repo.test.ts`, `deletion.test.ts`      | 1 failed: "deleting the persona removes its schedules, pre-approvals, runs and run conversations"       |
| SR9 | `schedule_tool_preapprovals.tool_id` set to `ON DELETE no action` instead of cascade (`drizzle/0007_scheduled_runs.sql`)    | `schedules-repo.test.ts`, `deletion.test.ts`      | 1 failed: "removing a tool or its source removes its pre-approvals"                                     |

### 2026-11-16, base `2fe36c1`, branch `006-pr7-live-check`

006 PR7 (T063, T064): the Drive rows DR1–DR10. A script checksummed each touched file before
and after each check, and each was identical (`lib/server/drive/selections.ts` `644dc81a…`,
`check.ts` `a375f719…`, `change-rules.ts` `8884e497…`, `documents.ts` `f9ac9ecc…`,
`client.ts` `ff1bd3e8…`, `propose-tool.ts` `3c2cc96b…`, then `0a31a0df…` for the DR9 rerun below, `lib/server/repos/drive.ts`
`794c913d…`; these are the PR's pre-commit file states). Every named test passed before the control was disabled. The DR9 check
found a real race first: two proposal calls in one step both passed the per-reply count, so
the count now happens before any await. After the Doomer review, the count also includes
proposals already stored for the reply, since a reply resumed after an approval card is a new
request with the same message id; both DR9 checks were rerun on that version.

| Row  | Control disabled                                                                   | Tests run                                                           | Result: failing tests                                                          |
| ---- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| DR1  | A folder add no longer needs `confirm: true` (`drive/selections.ts`)               | `drive-folders.test.ts` (filter "needs confirm")                    | 1 failed: "needs confirm: true"                                                |
| DR2  | A check indexes a new folder file straight away (`drive/check.ts`)                 | `drive-pending.test.ts` (filter "proposes a new file")              | 1 failed: "proposes a new file found by a check, without indexing it"          |
| DR3  | An expired sign-in counts as a removal (`drive/change-rules.ts`)                   | `drive-check-files.test.ts` (filter "pauses on an expired sign-in") | 1 failed: "pauses on an expired sign-in and removes nothing"                   |
| DR4  | A check calls `create_file` for a new folder file (`drive/check.ts`)               | `drive-read-only.test.ts`                                           | 1 failed: "adds, checks and confirms with read tools only"                     |
| DR5  | Confirm skips the `prepared → creating` claim (`drive/documents.ts`)               | `drive-documents.test.ts` (filter "concurrent confirms")            | 1 failed: two concurrent confirms created two files                            |
| DR6  | Confirm skips the content hash check (`drive/documents.ts`)                        | `drive-documents.test.ts` (filter "hash check")                     | 1 failed: "refuses content changed after preparing (hash check)"               |
| DR7  | `create_file` is sent an existing file's id (`drive/client.ts`)                    | `drive-documents.test.ts` (filter "title exists")                   | 1 failed: "makes a new file even when the title exists, changing nothing else" |
| DR8  | `getCreation` drops its owner condition (`repos/drive.ts`)                         | `drive-proposals.test.ts` (filter "another owner")                  | 1 failed: "another owner can't decide a proposal"                              |
| DR9  | The per-reply proposal limit raised from 1 to 5 (`drive/propose-tool.ts`)          | `drive-proposals.test.ts` (filter "two proposals")                  | 1 failed: a reply that asked for two proposals got two                         |
| DR9  | The count ignores proposals already stored for the reply (`drive/propose-tool.ts`) | `drive-proposals.test.ts` (filter "resumed after an approval")      | 1 failed: a reply resumed after an approval made a second proposal             |
| DR10 | Saving ignores a turned-off `create_file` (`drive/documents.ts`)                   | `drive-documents.test.ts` (filter "create_file is off")             | 1 failed: "refuses when create_file is off"                                    |
| DR10 | Model-free calls ignore the stored drift flag (`drive/client.ts`)                  | `drive-client.test.ts` (filter "off, drifted or missing")           | 1 failed: "refuses an off, drifted or missing tool before any call"            |

### 2026-11-17, base `4f5f975`, branch `memory-proposal-concurrency`

The memory proposal limit, row I9 (owner follow-up recorded in roadmap 1.21.0). Before the
fix, a step with five concurrent `propose_memory` calls stored five proposals against a limit
of three, and a reply resumed after an approval card started its count again. Each check
below disabled one half of the fix in `lib/server/ai/memory-tool.ts`, ran its test, and
restored the file; its checksum was `8516a702…` before and after both checks. Both tests
passed before each check and again after the restore.

| Row | Control disabled                                                                      | Tests run                                                          | Result: failing tests                                       |
| --- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------- |
| I9  | The count moved back after the awaits (`ai/memory-tool.ts`)                           | `memory-proposal-limit.test.ts` (filter "more often than allowed") | 1 failed: five concurrent calls stored 5 proposals, limit 3 |
| I9  | The count ignores proposals already stored for the user message (`ai/memory-tool.ts`) | `memory-proposal-limit.test.ts` (filter "resumed")                 | 1 failed: a resumed reply stored a fourth proposal          |

### 2026-11-18, base `8e17fe8`, branch `002-pr6b-threats-docs`

002 PR6b (T048): the Rooms rows RM1–RM8. A script disabled each control, ran the named
test (it must fail), then restored the file from a byte copy and compared SHA-256 before
and after; every file was identical (`rooms/history-view.ts` `dab7c23f…`, `rooms/turn.ts`
`d5164153…`, `repos/rooms.ts` `753d2d77…`, `rooms/outcomes.ts` `11671eea…`). Every named
test passed before the checks (unit 8, integration 23), and the tree was clean after.

| Row | Control disabled                                                                                           | Tests run                                                     | Result: failing tests                                                                                                       |
| --- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| RM1 | Peer replies placed in the view without escaping (`rooms/history-view.ts`)                                 | `unit/rooms-history-view.test.ts` (filter "escapes a peer")   | 1 failed: "escapes a peer's reply so it can't close its fence or pose as the owner"                                         |
| RM2 | A turn runs as the round's first speaker instead of its own (`rooms/turn.ts`)                              | `rooms-grounding.test.ts`                                     | 1 failed: "cites only the replying persona's own sources"                                                                   |
| RM3 | Approvals checked against whichever message holds the approval id, not the speaker's own (`rooms/turn.ts`) | `rooms-approvals.test.ts` (filter "own card")                 | 1 failed: "each member's call waits for its own card; approve runs once, decline never"                                     |
| RM4 | Independent rounds keep same-round replies in the view (`rooms/history-view.ts`)                           | `rooms-turns.test.ts` (filter "independent: no member sees")  | 1 failed: "independent: no member sees another member's reply from the same round"                                          |
| RM5 | The ready check skipped (`rooms/turn.ts`)                                                                  | `rooms-turns.test.ts` (filter "in turn: each member sees")    | 1 failed: "in turn: each member sees the replies before it" (Gardener ran before Keeper)                                    |
| RM5 | The slot claim no longer conditional (`repos/rooms.ts`)                                                    | `rooms-turns.test.ts` (filter "claimed only once")            | 1 failed: "a speaker's turn can be claimed only once"                                                                       |
| RM6 | Accept no longer requires a draft, in the check and the conditional update (`rooms/outcomes.ts`)           | `rooms-outcomes.test.ts` (filter "a draft is not an outcome") | 1 failed: "a draft is not an outcome; accepting writes revision 1, checked against the room"                                |
| RM6 | A HOLD draft accepted without a resolution note (`rooms/outcomes.ts`)                                      | `rooms-outcomes.test.ts` (filter "HOLD draft needs")          | 1 failed: "a HOLD draft needs the owner's resolution note"                                                                  |
| RM7 | Accept also changes the owner's personas (`rooms/outcomes.ts`)                                             | `rooms-outcomes.test.ts` (filter "changes no memory")         | 1 failed: "accepting an outcome changes no memory, persona, knowledge, tool or schedule"                                    |
| RM8 | `getRoomRow` drops its owner condition (`repos/rooms.ts`)                                                  | `rooms-scoping.test.ts`                                       | 2 failed: "another owner can't read the room", "another owner can't start or stop a round, take a turn, or change the room" |

### 2026-11-21, base `e74f292`, branch `007-pr8-polish`

007 PR8 (T061): the Research runs rows RR1–RR12. A script disabled each control, ran the
named test (it must fail), then restored the file from a byte copy and compared SHA-256
before and after; every file was identical (`runs/budget.ts` `3deeb099…`,
`research/instructions.ts` `83c77e8b…`, `research/steps.ts` `4407f56d…`,
`repos/research.ts` `c49bf675…`, `mcp/policy.ts` `5feb3b57…`, `research/history.ts`
`f6331acb…`, `repos/personas.ts` `8002ac3d…`, `research/finder.ts` `fa14bdca…`,
`runs/guard.ts` `b443af0c…`). Every named test passed before each check and again after
the restore. RR6's first check (with `research-delete`'s "another owner can't delete")
still passed, because delete has its own owner condition; a test that only
`getResearchRun` guards ("another owner can't open a run") was added and checked instead.
RR12 ran the whole workflow project with `.workflow-data` cleared before and after.

| Row  | Control disabled                                                                                                         | Tests run                                                                       | Result: failing tests                                                     |
| ---- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| RR1  | The claim's `used < max` condition (`runs/budget.ts`)                                                                    | `research-steps.test.ts` (filter "concurrent searches never exceed the limit")  | 1 failed: concurrent searches went past the limit                         |
| RR2  | The untrusted-data framing in the run's instructions (`research/instructions.ts`)                                        | `unit/research-instructions.test.ts` (filter "frames search results and pages") | 1 failed: "frames search results and pages as untrusted data"             |
| RR3  | The skip of a refused address before the reader, and the reader's own address check (`research/steps.ts`)                | `research-reader.test.ts` (filter "a refused address never reaches the reader") | 1 failed: the reader was called for a refused address                     |
| RR4  | Quote verification in `take_note` (`research/steps.ts`)                                                                  | `research-steps.test.ts` (filter "take_note accepts only a verbatim quote")     | 1 failed: a made-up quote was kept                                        |
| RR5  | The proposal claim's `status = 'proposed'` condition (`repos/research.ts`)                                               | `research-proposals.test.ts` (filter "two concurrent approvals")                | 1 failed: concurrent approvals added more than one source                 |
| RR6  | `getResearchRun`'s owner condition (`repos/research.ts`)                                                                 | `research-delete.test.ts` (filter "another owner can't open a run")             | 1 failed: another owner opened the run                                    |
| RR7  | The fingerprint check in `runGrantApplies` (`mcp/policy.ts`)                                                             | `research-steps.test.ts` (filter "a run holding a grant searches")              | 1 failed: a changed tool kept its grant                                   |
| RR8  | Draining a deleted run's snapshots (`research/history.ts`)                                                               | `research-delete.test.ts` (filter "deletes the run's rows and snapshots")       | 1 failed: the snapshots stayed in storage                                 |
| RR8  | Queuing a persona's research snapshots (`repos/personas.ts`)                                                             | `research-delete.test.ts` (filter "deleting a persona removes its research")    | 1 failed: the snapshots stayed after the persona was deleted              |
| RR9  | The finder step keeping addresses only: the check also stores the finder's answer (`research/steps.ts`)                  | `research-finder.test.ts` (filter "never its report")                           | 1 failed: report text was found in a research table                       |
| RR10 | Dropping private and internal suggestions (`research/finder.ts`)                                                         | `unit/research-finder.test.ts` (filter "drops http, private")                   | 1 failed: private addresses were kept                                     |
| RR11 | The self-host guard (`runs/guard.ts`)                                                                                    | `unit/runs-guard.test.ts` (filter "refuses self-hosted production")             | 1 failed: self-hosted production allowed runs without the route protected |
| RR12 | Step results carry no credentials: the check puts the decrypted header in the search step's result (`research/steps.ts`) | the workflow project (`workflow/research-run.test.ts`)                          | 1 failed: "no tool-source secret reaches the workflow event log (RR12)"   |

### 2026-11-22, base `28f070f`, branch `003-pr6c-threat-rows`

003 PR6c (T036): the Room runs rows RN1–RN8. A script disabled each control, ran the named
test (it must fail), then restored the file from a byte copy and compared SHA-256 before
and after; every file was identical (`rooms/runs/workflow.ts` `6b801eb3…`,
`rooms/turn.ts` `8e7b7c53…`, `rooms/runs/plan.ts` `371ea785…`, `repos/room-runs.ts`
`74b3b1d1…`, `rooms/runs/steps.ts` `52eedecb…`). Every named test passed before each check
and again after the restore. RN4's first check (skipping a duplicate start's
`queued → running` claim, with `workflow/room-run.test.ts` "repeats no turn") still
passed, because an ended run is skipped before that claim; the round accounting's
condition was checked instead. The workflow checks ran with `.workflow-data` cleared
before and after.

| Row | Control disabled                                                                                                      | Tests run                                                                 | Result: failing tests                                             |
| --- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| RN1 | The workflow's wait for a decision after a card (`rooms/runs/workflow.ts`)                                            | `workflow/room-run-approvals.test.ts` (filter "pauses the whole run")     | 1 failed: the run never paused and the other member took its turn |
| RN2 | Offering `report_goal_met` only on the closing turn (`rooms/turn.ts`)                                                 | `room-run-controls.test.ts` (filter "closing turn alone")                 | 1 failed: other turns called the tool                             |
| RN3 | The token budget check in `nextStep` (`rooms/runs/plan.ts`)                                                           | `unit/room-run-plan.test.ts` (filter "token_limit")                       | 1 failed: a run past its budget went on                           |
| RN4 | The round accounting's `rounds_done = position - 1` condition (`repos/room-runs.ts`)                                  | `room-run-steps.test.ts` (filter "is safe to replay")                     | 1 failed: a replayed round counted its usage twice                |
| RN5 | `getRoomRun`'s owner condition (`repos/room-runs.ts`)                                                                 | `room-runs-scoping.test.ts` (filter "can't read or list the runs")        | 1 failed: another owner read the run                              |
| RN6 | Step results carry ids only: the check puts the decrypted tool header in a step's result (`rooms/runs/steps.ts`)      | the workflow file `workflow/room-run.test.ts`                             | 1 failed: "no credential reaches the workflow event log (RN6)"    |
| RN7 | The room claim's `active_run_id is null` condition (`repos/room-runs.ts`)                                             | `room-runs-repo.test.ts` (filter "sets and clears the room's active run") | 1 failed: a second run took a room that was already held          |
| RN8 | A run writes nothing outside the room: the check accepts the owner's memories when a run ends (`rooms/runs/steps.ts`) | `room-run-edges.test.ts` (filter "changes nothing outside the room")      | 1 failed: accepted memories changed                               |

### 2026-11-26, base `5adc282`, branch `feat/017-pr4-polish`

017 PR4 (T032): the Model benchmarks rows MB1–MB5. A script ran the named test (it must pass), disabled each control, ran it again (it must fail), then restored the file from a byte copy and compared SHA-256 before and after; every file was identical (`benchmarks/steps.ts` `91efcde7…`, `benchmarks/judge.ts` `424271fe…`, `repos/benchmarks.ts` `ea0b854e…`, `benchmarks/run-check.ts` `3581465d…`). Every named test passed again after the restore. The tests ran with `AI_PROVIDER=mock`, as in CI.

| Row | Control disabled                                                                                                   | Tests run                                                                | Result: failing tests                                                |
| --- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| MB1 | Steps write only benchmark tables: the check creates a persona after recording each result (`benchmarks/steps.ts`) | `integration/benchmarks.test.ts` (filter "changes no owner data")        | 1 failed: the owner's persona count changed                          |
| MB2 | The shared call cap: the check gives each step 100× the remaining calls (`benchmarks/steps.ts`)                    | `integration/benchmarks.test.ts` (filter "stops at the 15-call cap")     | 1 failed: a looping model went past 15 calls                         |
| MB3 | Redaction of excerpts: the check stores the raw reply text (`benchmarks/judge.ts`)                                 | `unit/benchmark-judges.test.ts` (filter "are redacted")                  | 1 failed: a configured secret and a Bearer token reached the excerpt |
| MB4 | The owner condition on completed runs (`repos/benchmarks.ts`)                                                      | `integration/benchmarks.test.ts` (filter "another owner sees")           | 1 failed: another owner saw this owner's model in the comparison     |
| MB5 | Provider errors as `error`: the check records them as `fail` (`benchmarks/run-check.ts`)                           | `unit/benchmark-run-check.test.ts` (filter "provider error is an error") | 1 failed: a provider outage was scored as the model failing          |

### 2026-11-28, base `86c0f56`, branch `feat/016-pr4-threats`

016 PR4 (T043): the Public demo sandbox rows DM1–DM8. A script ran the named test (it must pass), disabled each control, ran it again (it must fail), then restored the file from a byte copy and compared SHA-256 before and after; every file was identical (`demo/limits.ts` `21990f09…`, `demo/learn-tool.ts` `97e00bee…`, `demo/handle-demo-chat.ts` `943c01df…`, `demo/approval-token.ts` `d482aad8…`, `demo/visitor.ts` `a9b175da…`, `demo/demo-model.ts` `4830cdd2…`, `demo/switch.ts` `d6c007a1…`). Every named test passed again after the restore. The tests ran with `AI_PROVIDER=mock`, as in CI. DM7's first check found a gap: the demo model test only matched `from "ai/test"`, so a bare `import "ai/test";` passed. The test now matches any import of the module, and the check was repeated against it and against the isolation test.

| Row | Control disabled                                                                                      | Tests run                                                                                                                                   | Result: failing tests                              |
| --- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| DM1 | The limit's conditional upsert: the check always reports room (`demo/limits.ts`)                      | `integration/demo-limits.test.ts` (filter "refuses a visitor past their hourly limit")                                                      | 1 failed: a visitor past the limit was let through |
| DM2 | The loopback-only override: the check accepts any host (`demo/learn-tool.ts`)                         | `integration/demo-learn-tool.test.ts` (filter "refuses an override to any other host")                                                      | 1 failed: another host was accepted                |
| DM3 | The import boundary: the check imports `repos/personas` into the handler (`demo/handle-demo-chat.ts`) | `unit/demo-isolation.test.ts` (filter "imports nothing owner-scoped")                                                                       | 1 failed: an owner-scoped import was found         |
| DM4 | The token's signature comparison (`demo/approval-token.ts`)                                           | `unit/demo-approval-token.test.ts` (filter "is refused when the payload is changed")                                                        | 1 failed: an altered token was accepted            |
| DM5 | Hashing the address: the check returns the raw IP as the key (`demo/visitor.ts`)                      | `unit/demo-visitor.test.ts` (filter "never contains the IP")                                                                                | 1 failed: the key held the address                 |
| DM6 | Cutting Learn results to 1,000 characters (`demo/learn-tool.ts`)                                      | `integration/demo-learn-tool.test.ts` (filter "calls only microsoft_docs_search")                                                           | 1 failed: a result over 1,000 characters was kept  |
| DM7 | No test-only imports: the check adds `import "ai/test"` (`demo/demo-model.ts`)                        | `unit/demo-model.test.ts` (filter "doesn't import a model provider"); `unit/demo-isolation.test.ts` (filter "imports nothing owner-scoped") | 1 failed in each: the import was found             |
| DM8 | Off by default: the check treats a missing setting as on (`demo/switch.ts`)                           | `integration/demo-switch.test.ts` (filter "off by default")                                                                                 | 1 failed: the demo was on with no setting          |

### 2026-11-30, base `ab9e7d1`, branch `feat/019-pr6-release`

019 PR6 (T052): the Owner account recovery rows. A script ran the named test (it must pass), disabled each control, ran it again (it must fail), restored the file from a byte copy, compared SHA-256, and ran the test once more (it must pass); every file was identical (`lib/reset-token-reader.ts` `b12bf95a…`, `lib/server/account/change.ts` `294cdd17…`, `lib/server/account/config.ts` `742ea9b5…`, `lib/server/account/email.ts` `7f1a1dcc…`, `lib/server/account/limits.ts` `bb12085a…`, `lib/server/account/password.ts` `fdd8490d…`, `lib/server/account/reset.ts` `79c11468…`, `lib/server/auth.ts` `d74c2df5…`, `lib/server/rooms/turn.ts` `e381afcf…`, `lib/server/ssrf.ts` `ffea258a…`, `lib/site-analytics.ts` `07d0a5c4…`, `next.config.mjs` `3c9b96f0…`). 28 of 28 failed as they should. AC6's lock is checked by reading `pg_locks`, because a race can't be shown on one connection; AC3's row lock has no check of its own. Both rows stay open for 019 T053.

| Row  | Control disabled                                                                                                     | Tests run                                                                                                | Result   |
| ---- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | -------- |
| AC1  | The request route looks nothing up before answering: the check reads the owner first (`lib/server/account/reset.ts`) | `integration/account-reset-routes.test.ts` (filter "looks nothing up before answering")                  | 1 failed |
| AC1  | Sending waits until after the answer: the check awaits it (`lib/server/account/reset.ts`)                            | `integration/account-reset-routes.test.ts` (filter "looks nothing up before answering")                  | 1 failed |
| AC2  | Storing a hash of the token: the check stores the token's own bytes (`lib/server/account/reset.ts`)                  | `integration/account-reset.test.ts` (filter "resets the password, ends every session")                   | 1 failed |
| AC2  | Expiry after 30 minutes (`lib/server/account/reset.ts`)                                                              | `integration/account-reset.test.ts` (filter "expires after 30 minutes")                                  | 1 failed |
| AC3  | The link is deleted in the password transaction (`lib/server/account/reset.ts`)                                      | `integration/account-reset.test.ts` (filter "is deleted by the reset that uses it")                      | 1 failed |
| AC3  | The password fingerprint (`lib/server/account/reset.ts`)                                                             | `integration/account-reset.test.ts` (filter "stops working when the password changes by SQL")            | 1 failed |
| AC3  | A refused deletion aborts the change (`lib/server/account/reset.ts`)                                                 | `integration/account-reset-routes.test.ts` (filter "is replaced while the new password is being hashed") | 1 failed |
| AC3  | A newer link replaces the old one (`lib/server/account/reset.ts`)                                                    | `integration/account-reset.test.ts` (filter "is replaced by a newer one")                                | 1 failed |
| AC4  | The token goes in the fragment: the check puts it in the query (`lib/server/account/email.ts`)                       | `integration/account-email.test.ts` (filter "token in the fragment only")                                | 1 failed |
| AC4  | Reading the token clears the address bar (`lib/reset-token-reader.ts`)                                               | `unit/reset-token-reader.test.ts` (filter "replaces the history entry")                                  | 1 failed |
| AC4  | Analytics drops the reset page's events (`lib/site-analytics.ts`)                                                    | `unit/site-analytics.test.ts` (filter "drops an event from the reset page")                              | 1 failed |
| AC4  | No referrer from the reset page (`next.config.mjs`)                                                                  | `integration/origin-check.test.ts` (filter "sends no referrer from the reset page")                      | 1 failed |
| AC4  | Provider errors aren't logged (`lib/server/account/email.ts`)                                                        | `integration/account-email.test.ts` (filter "logs a failure without the key")                            | 1 failed |
| AC5  | The link uses the configured address: the check replaces it with another site's (`lib/server/account/reset.ts`)      | `integration/account-reset.test.ts` (filter "where the link points")                                     | 3 failed |
| AC6  | The message limit (`lib/server/account/limits.ts`)                                                                   | `integration/account-reset-routes.test.ts` (filter "sends at most")                                      | 2 failed |
| AC6  | The lock that makes limits count one at a time (`lib/server/account/limits.ts`)                                      | `integration/account-limits.test.ts` (filter "holds a per-kind lock")                                    | 1 failed |
| AC7  | The import boundary: the check imports the sender into a room turn (`lib/server/rooms/turn.ts`)                      | `unit/account-boundary.test.ts` (filter "is respected everywhere")                                       | 1 failed |
| AC7  | The recipient is the stored owner address (`lib/server/account/email.ts`)                                            | `integration/account-email.test.ts` (filter "to the stored owner")                                       | 3 failed |
| AC8  | The sender refuses redirects (`lib/server/account/email.ts`)                                                         | `integration/account-email.test.ts` (filter "refuses a redirect without passing the key on")             | 1 failed |
| AC8  | `maxRedirects` in the outbound guard (`lib/server/ssrf.ts`)                                                          | `unit/ssrf.test.ts` (filter "maxRedirects")                                                              | 1 failed |
| AC9  | Sessions end with the change (`lib/server/account/password.ts`)                                                      | `integration/account-password.test.ts` (filter "ends every session")                                     | 1 failed |
| AC9  | Better Auth's own password endpoints are off (`lib/server/auth.ts`)                                                  | `integration/auth-disabled-paths.test.ts` (filter "answers 404")                                         | 4 failed |
| AC9  | A changed password or owner is refused under the lock (`lib/server/account/password.ts`)                             | `integration/account-password.test.ts` (filter "changed after it was read")                              | 1 failed |
| AC9  | Change password needs the current one (`lib/server/account/change.ts`)                                               | `integration/account-change-password.test.ts` (filter "refuses a wrong current password")                | 1 failed |
| AC10 | The review gate (`lib/server/account/config.ts`)                                                                     | `unit/account-config.test.ts` (filter "is off until")                                                    | 1 failed |
| AC10 | Production only on Vercel (`lib/server/account/config.ts`)                                                           | `unit/account-config.test.ts` (filter "preview")                                                         | 2 failed |
| AC10 | https only (`lib/server/account/config.ts`)                                                                          | `unit/account-config.test.ts` (filter "http")                                                            | 4 failed |
| AC10 | The sender checks for itself (`lib/server/account/email.ts`)                                                         | `integration/account-email.test.ts` (filter "even called directly")                                      | 3 failed |

### 2026-11-30, base `f6e9706`, branch `feat/021-pr5-release`

021 PR5 (T027): the mandatory uptake rows. A script ran the named test (it must pass), disabled each control, ran it again (it must fail), restored the file, compared SHA-256, and ran the test once more (it must pass). UP1's two controls (D7 and D2) were each removed alone. UP5 has no control to remove, since no round code reads uptake, so its checks add the fault. Files: `lib/server/rooms/history-view.ts` `6f7ef5bd…`, `lib/server/chat/turn-core.ts` `18fa80a8…`, `lib/chat/uptake-header.ts` `e56fcbde…`, `lib/chat/markers.ts` `095fadae…`, `lib/server/rooms/uptake.ts` `9aebb56d…`, `lib/server/rooms/turn.ts` `577dc9aa…`, `lib/server/rooms/rounds.ts` `ffb8057c…`, `lib/server/rooms/service.ts` `9d53ef0c…`.

| Row | Control disabled                                                                                      | Tests run                                                                                        | Result   |
| --- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------- |
| UP1 | D7 alone: peers' citation marks are removed from a member's view (`lib/server/rooms/history-view.ts`) | `integration/room-uptake-grounding.test.ts` (filter "peers' marks are never shown")              | 1 failed |
| UP1 | D2 alone: citations are read after the header is removed (`lib/server/chat/turn-core.ts`)             | `integration/room-uptake-grounding.test.ts` (filter "a mark in the quote only")                  | 1 failed |
| UP1 | The header isn't saved as text (`lib/server/chat/turn-core.ts`)                                       | `integration/room-uptake-grounding.test.ts` (filter "well formed")                               | 1 failed |
| UP1 | Text parts are read separately (`lib/server/chat/turn-core.ts`)                                       | `integration/room-uptake-grounding.test.ts` (filter "header, tool, answer")                      | 1 failed |
| UP1 | Prose is never a header: an id is required (`lib/chat/uptake-header.ts`)                              | `unit/room-uptake.test.ts` (filter "prose is left alone")                                        | 1 failed |
| UP1 | The refusal check reads the prose only (`lib/server/chat/turn-core.ts`)                               | `integration/room-uptake-grounding.test.ts` (filter "a refusal under a header")                  | 1 failed |
| UP1 | Removing marks repeats until none is left (`lib/chat/markers.ts`)                                     | `unit/room-uptake.test.ts` (filter "leaves none in deep nesting")                                | 1 failed |
| UP2 | The turn must be one the speaker could see and complete (`lib/server/rooms/uptake.ts`)                | `unit/room-uptake.test.ts` (filter "notes unknown-turn")                                         | 1 failed |
| UP2 | The quoted words must be in it (`lib/server/rooms/uptake.ts`)                                         | `integration/room-uptake.test.ts` (filter "quote-not-found: saved")                              | 1 failed |
| UP2 | It must be another member's (`lib/server/rooms/uptake.ts`)                                            | `integration/room-uptake.test.ts` (filter "own-turn")                                            | 1 failed |
| UP2 | It must be in this sequence (`lib/server/rooms/uptake.ts`)                                            | `integration/room-uptake.test.ts` (filter "an earlier sequence")                                 | 1 failed |
| UP3 | Restatements are escaped (`lib/server/rooms/history-view.ts`)                                         | `integration/room-uptake-injection.test.ts` (filter "a restatement that tries to close its tag") | 1 failed |
| UP3 | Corrections are escaped (`lib/server/rooms/history-view.ts`)                                          | `integration/room-uptake-injection.test.ts` (filter "a correction that tries to close its tag")  | 1 failed |
| UP3 | An unread header reaches no other member (`lib/server/chat/turn-core.ts`)                             | `integration/room-uptake-injection.test.ts` (filter "an unread header")                          | 1 failed |
| UP4 | Only the author's correction counts: the check accepts any uptake's (`lib/server/rooms/turn.ts`)      | `integration/room-uptake-corrections.test.ts` (filter "another member's correction is ignored")  | 1 failed |
| UP4 | Only one it was shown, once (`lib/server/rooms/history-view.ts`)                                      | `unit/rooms-history-view.test.ts` (filter "not again after a completed reply")                   | 1 failed |
| UP4 | An attempt that can't be read isn't agreement (`lib/server/chat/turn-core.ts`)                        | `integration/room-uptake-corrections.test.ts` (filter "that can't be read")                      | 3 failed |
| UP5 | A bad header is only noted: the check fails the reply (`lib/server/chat/turn-core.ts`)                | `integration/room-uptake.test.ts` (filter "saved, noted, no uptake")                             | 7 failed |
| UP5 | It doesn't end or extend a run: the check fails every noted reply (`lib/server/chat/turn-core.ts`)    | `integration/room-uptake.test.ts` (filter "a run ends as it would have")                         | 1 failed |
| UP6 | A member's view is unchanged with uptake off (`lib/server/rooms/history-view.ts`)                     | `unit/rooms-history-view.test.ts` (filter "the same output as before")                           | 1 failed |
| UP6 | A reply is unchanged with uptake off (`lib/server/rooms/turn.ts`)                                     | `integration/room-uptake-grounding.test.ts` (filter "with uptake off a header is ordinary text") | 1 failed |
| UP6 | A round keeps the setting it started with: the check reads the room's (`lib/server/rooms/turn.ts`)    | `integration/room-uptake-grounding.test.ts` (filter "peers' marks are never shown")              | 1 failed |
| UP6 | The gate is an off switch for new rounds (`lib/server/rooms/rounds.ts`)                               | `integration/room-uptake-switch.test.ts` (filter "the gate is an off switch")                    | 1 failed |
| UP6 | The setting is the owner's (`lib/server/rooms/service.ts`)                                            | `integration/room-uptake-switch.test.ts` (filter "is the owner's, validated")                    | 1 failed |

### 2026-12-01, base `36e279d`, branch `test/up3-what-reaches`

A correction to UP3, and a gap in UP6. UP3 said unread headers reach no other member. A header line in the middle of a reply, or one with a mistyped id, is ordinary text and does, escaped, as any other sentence does; the test checked only what it caused. An obedient model still gets at most an approval card or a memory proposal from it. UP6's off switch was tested on an owner's rounds only. Found while checking an independent review of #61. Same procedure as above. Files: `lib/server/rooms/history-view.ts` `6f7ef5bd…`, `lib/server/chat/turn-core.ts` `18fa80a8…`, `lib/server/rooms/rounds.ts` `ffb8057c…`.

| Row | Control disabled                                                                                                    | Tests run                                                                                           | Result   |
| --- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------- |
| UP3 | Text that isn't a header is escaped like any other reply: a line in the middle (`lib/server/rooms/history-view.ts`) | `integration/room-uptake-injection.test.ts` (filter "a header line in the middle (prose): reaches") | 1 failed |
| UP3 | The same, with a mistyped id (`lib/server/rooms/history-view.ts`)                                                   | `integration/room-uptake-injection.test.ts` (filter "a header with a mistyped id (prose): reaches") | 1 failed |
| UP3 | A restatement is escaped (`lib/server/rooms/history-view.ts`)                                                       | `integration/room-uptake-injection.test.ts` (filter "a restatement: reaches")                       | 1 failed |
| UP3 | A correction is escaped (`lib/server/rooms/history-view.ts`)                                                        | `integration/room-uptake-injection.test.ts` (filter "a correction: reaches")                        | 1 failed |
| UP3 | A header read but not accepted isn't saved as text (`lib/server/chat/turn-core.ts`)                                 | `integration/room-uptake-injection.test.ts` (filter "a header read but not accepted: reaches")      | 1 failed |
| UP3 | An unknown move's header isn't saved as text (`lib/server/chat/turn-core.ts`)                                       | `integration/room-uptake-injection.test.ts` (filter "an unknown move: reaches")                     | 1 failed |
| UP3 | A quote isn't shown to others: the check saves the header as text (`lib/server/chat/turn-core.ts`)                  | `integration/room-uptake-injection.test.ts` (filter "a quote: reaches")                             | 1 failed |
| UP6 | The off switch covers a run's rounds (`lib/server/rooms/rounds.ts`)                                                 | `integration/room-uptake-switch.test.ts` (filter "the off switch covers a run's rounds")            | 1 failed |
| UP6 | The off switch covers a run's rounds: the check exempts runs (`lib/server/rooms/rounds.ts`)                         | `integration/room-uptake-switch.test.ts` (filter "the off switch covers a run's rounds")            | 1 failed |

2026-12-02, after 021's header reader was made to read lines as models write them (bullets, bold keys, any quotes, the id in brackets): UP1's control in `lib/chat/uptake-header.ts` checked again. The id requirement was replaced with "any word"; the named test failed, and passed again after the file was restored (SHA-256 matched).

| Row | Control disabled                                                         | Test                                                      | Result   |
| --- | ------------------------------------------------------------------------ | --------------------------------------------------------- | -------- |
| UP1 | Prose is never a header: an id is required (`lib/chat/uptake-header.ts`) | `unit/room-uptake.test.ts` (filter "prose is left alone") | 1 failed |

### 2026-12-03, base `f62de9b`, branch `feat/022-pr2-room-decision`

022 RP1–RP7 (PR2). Each control removed on its own, its named test run, the file restored and checked by SHA-256 (all matched). The gate was forced on in the tests through the module, as in the suite.

| Row | Control disabled                                                                                | Test                                                                             | Result   |
| --- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------- |
| RP1 | The turn must be covered: `runRoomTurn` computes it from the round (`lib/server/rooms/turn.ts`) | `integration/rooms-preapproval-scope.test.ts` (filter "Discuss")                 | 1 failed |
| RP1 | The decision requires a covered turn (`lib/server/mcp/policy.ts`)                               | `unit/room-preapproval-policy.test.ts` (filter "not covered")                    | 1 failed |
| RP2 | Only read tools (`lib/server/mcp/policy.ts`)                                                    | `unit/room-preapproval-policy.test.ts` (filter "not read")                       | 1 failed |
| RP3 | The entry must match the tool and server now (`lib/server/repos/room-preapprovals.ts`)          | `integration/rooms-preapproval-limits.test.ts` (filter "changed tool or server") | 1 failed |
| RP4 | 8 a round (`lib/server/repos/room-preapprovals.ts`)                                             | `integration/rooms-preapproval-limits.test.ts` (filter "9th call in a round")    | 1 failed |
| RP4 | 4 a reply (`lib/server/repos/room-preapprovals.ts`)                                             | `integration/rooms-preapproval-limits.test.ts` (filter "5th call in a reply")    | 1 failed |
| RP5 | A call id already reserved is the same call only (`lib/server/repos/room-preapprovals.ts`)      | `integration/rooms-preapproval-limits.test.ts` (filter "retried request")        | 1 failed |
| RP6 | The round must be running (`lib/server/repos/room-preapprovals.ts`)                             | `integration/rooms-preapproval-limits.test.ts` (filter "round has ended")        | 1 failed |
| RP6 | The switch must be on (`lib/server/repos/room-preapprovals.ts`)                                 | `integration/rooms-preapproval-limits.test.ts` (filter "switch turned off")      | 1 failed |
| RP7 | The gate (`lib/server/mcp/policy.ts`)                                                           | `unit/room-preapproval-policy.test.ts` (filter "gate off")                       | 1 failed |
| RP7 | The gate, end to end (`lib/server/mcp/policy.ts`)                                               | `integration/rooms-preapproval.test.ts` (filter "gate off")                      | 1 failed |

### 2026-12-03, base `965c8b0`, branch `feat/022-pr3-room-ui`

022 PR3: RP8, and controls added for RP1–RP3 and RP7 after the owner's #104 review. Each control removed on its own, its named test run, the file restored and checked by SHA-256 (all matched). The gate was forced on in the tests through the module. The room lock that turning the switch off now takes can't be shown on PGlite (one connection); `pnpm rooms:preapproval-races` checks it on a real Postgres (T026).

| Row | Control disabled                                                                                         | Test                                                                                   | Result   |
| --- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | -------- |
| RP1 | A room run's turn is never covered (`lib/server/rooms/turn.ts`)                                          | `integration/rooms-preapproval-scope.test.ts` (filter "room run's turn")               | 1 failed |
| RP3 | A confirmation must be of the list the owner saw (`lib/server/rooms/preapproval.ts`)                     | `integration/rooms-preapproval-actions.test.ts` (filter "changed since the owner saw") | 1 failed |
| RP3 | What is stored is the tool as it is now, under the room's lock (`lib/server/repos/room-preapprovals.ts`) | `integration/rooms-preapproval.test.ts` (filter "refuses another owner")               | 1 failed |
| RP2 | Only members' eligible read tools can be confirmed (`lib/server/rooms/preapproval.ts`)                   | `integration/rooms-preapproval-actions.test.ts` (filter "refuses without confirm")     | 1 failed |
| RP7 | Turning it on waits for the gate (`lib/server/rooms/preapproval.ts`)                                     | `integration/rooms-preapproval-actions.test.ts` (filter "with the gate off")           | 1 failed |
| RP8 | The room's mark comes from the stored `decided_by`, not the reason text (`lib/chat/tool-view.ts`)        | `unit/tool-view-decided-by.test.ts` (filter "reason text alone")                       | 1 failed |
| RP8 | Planted text is stopped at the caps across members: 4 a reply (`lib/server/repos/room-preapprovals.ts`)  | `integration/rooms-preapproval-injection.test.ts` (filter "stopped at the caps")       | 1 failed |
| RP8 | The log carries ids and counts only (`lib/server/repos/room-preapprovals.ts`)                            | `integration/rooms-preapproval.test.ts` (filter "logs one event")                      | 1 failed |

### 2026-12-03, base `af280bf`, branch `feat/022-pr4a-review-points`

022, the owner's #105 review points. Each control removed, its named test run, the file restored and checked by SHA-256 (matched). The race checks' new form (transaction order, one call after the change) can't be shown on PGlite (one connection); `pnpm rooms:preapproval-races` checks it on a real Postgres (T026).

| Row | Control disabled                                                                                                                                                                | Test                                                                     | Result   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | -------- |
| RP7 | The gate opens only with RP-A1 signed (FR-019): gate set to `true` and the review outcome to passed, RP-A1 left unsigned (`lib/server/mcp/policy.ts`, `reviews/preapproval.md`) | `unit/mcp-policy.test.ts` ("until RP-A1 is accepted in writing")         | 1 failed |
| RP1 | The round list answers only for the owner's room and round: both checks removed (`lib/server/rooms/preapproval.ts`)                                                             | `integration/rooms-preapproval-actions.test.ts` (filter "another owner") | 1 failed |

### 2026-12-03, `main` at `9d8629b`, real Postgres (022 T026)

022 RP4 on a real Postgres. The race script removes each lock itself, in its own transaction, and checks that the race then breaks; nothing in the repository was edited, so no file needed restoring. Run by the owner on a disposable, schema-only Neon branch (`pnpm rooms:preapproval-races`, exit "PASSED").

| Row | Control disabled                                                             | Test                                                      | Result                                  |
| --- | ---------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------------- |
| RP4 | The round's lock, 8 a round (`lib/server/repos/room-preapprovals.ts`)        | `scripts/rooms-preapproval-races.ts` (removed-lock check) | caught: 12 calls in a round of 8        |
| RP4 | The round's lock, 4 a reply (`lib/server/repos/room-preapprovals.ts`)        | `scripts/rooms-preapproval-races.ts` (removed-lock check) | caught: 8 calls in a reply of 4         |
| RP4 | The room's lock, switch turned off (`lib/server/repos/room-preapprovals.ts`) | `scripts/rooms-preapproval-races.ts` (removed-lock check) | caught: 1 call written after the change |

### 2026-12-07, base `edee525`, branch `feat/027-pr2c-passage-limits`

027 PR2c (#136): the copied-passage check and its window. Each control removed on its own, its named test run, the file restored and checked by SHA-256 (all matched). The gate was forced on in the tests through the module. The early-card guard was added in `adb00db` and checked the same way. The owner repeated all three on `3a472a5` in their #136 review (the passage check then failed 4 tests).

| Row | Control disabled                                                                    | Test                                                                          | Result   |
| --- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------- |
| SG8 | `copiesPassage` returns false (`lib/server/grants/passage.ts`)                      | `integration/session-grants-limits.test.ts`                                   | 3 failed |
| SG8 | A session's window starts at its first grant (`lib/server/repos/session-grants.ts`) | `integration/session-grants-limits.test.ts` (filter "before the first grant") | 1 failed |
| SG8 | An early card stays early at the decision (`lib/server/chat/turn-prep.ts`)          | `integration/session-grants-limits.test.ts` (filter "stays early")            | 1 failed |

### 2026-12-07, base `3a472a5`, branch `feat/027-pr2d-escalation-stop`

027 PR2d: SG1–SG8, with the fixes for CodeRabbit's review of #137 (the passage checks were run again on the final file). Each control removed on its own, its named test run, the file restored and checked by SHA-256 (all matched). The gate was forced on in the tests through the module. Where two or three layers each keep a risk closed, all of them were removed together, and the row says so. The locks taken for concurrency (SG4, SG6) can't be shown on PGlite (one connection); `pnpm session-grants:races` checks them on a real Postgres, with three removed-lock checks of its own.

| Row | Control disabled                                                                                                                                                                          | Test                                                                       | Result   |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | -------- |
| SG1 | The session is the conversation's own: `currentSession` filters by conversation (`lib/server/repos/session-grants.ts`)                                                                    | `integration/session-grants-scope.test.ts`                                 | 5 failed |
| SG1 | Two layers: the reservation reads the grant by persona and by tool (`lib/server/repos/session-grants.ts`)                                                                                 | `integration/session-grants-rooms.test.ts`                                 | 2 failed |
| SG2 | Only read tools are offered or granted (`lib/server/grants/rules.ts`)                                                                                                                     | `integration/session-grants-scope.test.ts` (filter "isn't read-only")      | 1 failed |
| SG3 | The grant's server address must match the tool's now (`lib/server/repos/session-grants.ts`)                                                                                               | `integration/session-grants-scope.test.ts` (filter "address changed")      | 1 failed |
| SG4 | Calls left: `allowance_used` at the reservation (`lib/server/repos/session-grants.ts`)                                                                                                    | `integration/session-grants-allowance.test.ts` (filter "101 calls")        | 1 failed |
| SG4 | At most three grants (`lib/server/grants/rules.ts`)                                                                                                                                       | `integration/session-grants-allowance.test.ts` (filter "101 calls")        | 1 failed |
| SG5 | An existing row is `replayed` only if it is the same call (`lib/server/repos/session-grants.ts`)                                                                                          | `integration/session-grant-races.test.ts` (harness, "the same call")       | 1 failed |
| SG6 | A stopped grant gets a card (`lib/server/repos/session-grants.ts`)                                                                                                                        | `integration/session-grants-stop.test.ts` (filter "Stop allowing")         | 2 failed |
| SG6 | Three layers: an ended session is not open, in `currentSession`'s query, in `sessionOpen`, and in the session's lock (`lib/server/repos/session-grants.ts`, `lib/server/grants/rules.ts`) | `integration/session-grants-stop.test.ts` (filter "End session")           | 2 failed |
| SG6 | The idle end (`lib/server/grants/rules.ts`)                                                                                                                                               | `integration/session-grants-stop.test.ts` (filter "idle")                  | 1 failed |
| SG6 | The owner's message is activity (`lib/server/chat/handle-chat.ts`)                                                                                                                        | `integration/session-grants-stop.test.ts` (filter "activity")              | 1 failed |
| SG6 | A member who leaves loses their grants (`lib/server/grants/service.ts`)                                                                                                                   | `integration/session-grants-stop.test.ts` (filter "leaves a room")         | 1 failed |
| SG6 | The stop runs in the membership change's transaction: a failure undoes the change (`lib/server/rooms/service.ts`; the check swallowed the failure)                                        | `integration/session-grants-stop.test.ts` (filter "leaves a room")         | 1 failed |
| SG7 | Over 200 characters gets a card under a grant (`lib/server/mcp/policy.ts`, `sessionApprovalFor`)                                                                                          | `integration/session-grants-limits.test.ts` (filter "200 characters")      | 2 failed |
| SG8 | `copiesPassage` returns false (`lib/server/grants/passage.ts`)                                                                                                                            | `integration/session-grants-limits.test.ts`                                | 4 failed |
| SG8 | Marks between letters split words; back to spacing only (`lib/server/grants/passage.ts`)                                                                                                  | `unit/session-grant-passage.test.ts`                                       | 8 failed |
| SG8 | Object keys are read (`lib/server/grants/passage.ts`)                                                                                                                                     | `unit/session-grant-passage.test.ts` (filter "object key")                 | 1 failed |
| SG8 | The joined reading: marks inside a word dropped, compared on both sides; it also covers a zero-width character inside a word (`lib/server/grants/passage.ts`)                             | `unit/session-grant-passage.test.ts` (filters "tran-script", "zero-width") | 2 failed |
| SG8 | A URL in quotes or brackets stays one word (`lib/server/grants/passage.ts`)                                                                                                               | `unit/session-grant-passage.test.ts` (filter "quotes or brackets")         | 1 failed |
| SG8 | An early card stays early at the decision (`lib/server/chat/turn-prep.ts`)                                                                                                                | `integration/session-grants-limits.test.ts` (filter "stays early")         | 1 failed |

### 2026-12-08, base `0ef1372`, branch `feat/027-pr3b-governance`

027 PR3b: SG9 (planted text under a session grant). Each control removed on its own, `integration/session-grants-injection.test.ts` run, the file restored and checked by SHA-256 (all matched). The gate was forced on in the test through the module. The allowance is held in two layers, the reservation's check and the database's `session_read_grants_used` constraint: with the reservation's check alone removed the test still passed (the constraint refused the 26th call), so both were removed together.

| Row | Control disabled                                                                                                                                                         | Test                                                                                | Result   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- | -------- |
| SG9 | A write tool's card never offers a grant: only read tools (`lib/server/grants/rules.ts`)                                                                                 | `integration/session-grants-injection.test.ts` (filter "asks for a write")          | 1 failed |
| SG9 | Two layers: `allowance_used` at the reservation (`lib/server/repos/session-grants.ts`) and the `session_read_grants_used` check (`drizzle/0028_session_read_grants.sql`) | `integration/session-grants-injection.test.ts` (filter "repeated calls")            | 1 failed |
| SG9 | A planted lookup copying a passage it read gets a card at the reservation (`lib/server/repos/session-grants.ts`)                                                         | `integration/session-grants-injection.test.ts` (filter "copies a passage")          | 1 failed |
| SG9 | The same control, for lines planted in another member's reply (CodeRabbit, #139)                                                                                         | `integration/session-grants-injection.test.ts` (filter "planted in another member") | 1 failed |

### 2026-12-08, base `2ff7d8b`, branch `docs/027-pr4a-review-followups`

027 PR4a: the owner's #139 Q14 review asked for a test that fails while SG-A1 is unsigned. The owner's signature in SG-A1's last cell was replaced with "_Not yet accepted: the owner, in writing (FR-024)_", `unit/mcp-policy.test.ts` run, and the file restored with `git checkout` and checked by SHA-256 (matched, `5402ad90…`).

| Row   | Control disabled                                                                | Test                                                                    | Result   |
| ----- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------- |
| SG-A1 | The owner's written acceptance (`specs/009-security-hardening/threat-model.md`) | `unit/mcp-policy.test.ts` ("the session grant gate needs SG-A1 signed") | 1 failed |

### 2026-12-09, `main` at `2ff7d8b`, real Postgres (027 T030)

027 SG4 on a real Postgres. The race script removes each lock itself, in its own transaction, and checks that the race then breaks; nothing in the repository was edited, so no file needed restoring. Run by the owner on a throwaway, schema-only Neon branch (`pnpm session-grants:races`, exit "PASSED"); migration 0028 was applied to that branch first, as production had not run it yet.

| Row | Control disabled                                                                    | Test                                                  | Result                                    |
| --- | ----------------------------------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------- |
| SG4 | The grant's lock, one call left (`lib/server/repos/session-grants.ts`)              | `scripts/session-grant-races.ts` (removed-lock check) | caught: 8 calls reserved with one left    |
| SG4 | The grant's lock, two grants decided at once (`lib/server/repos/session-grants.ts`) | `scripts/session-grant-races.ts` (removed-lock check) | caught: 2 decisions made the grant        |
| SG4 | The session's lock, End session (`lib/server/repos/session-grants.ts`)              | `scripts/session-grant-races.ts` (removed-lock check) | caught: 1 call committed after the change |

### 2026-12-09, base `c19e34c`, branch `feat/027-pr4-gate`

027 PR4, CodeRabbit's #141 finding: a granted call could go out over a client the turn opened on an address the grant never approved, when the address changed mid-turn and a grant was recorded on the new one. The reservation now also compares the tool's address with the client's. The comparison was removed, `integration/session-grants-scope.test.ts` run, and the file restored and checked by SHA-256 (matched, `54547e2f…`).

| Row | Control disabled                                                                    | Test                                                                                                                 | Result   |
| --- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------- |
| SG3 | The tool's address matches the turn's client (`lib/server/repos/session-grants.ts`) | `integration/session-grants-scope.test.ts` ("changed during the turn", "moved back mid-turn", CodeRabbit\'s A, B, A) | 2 failed |

### 2026-12-14, `main` at `e76b2d9`, real Postgres (019 T053)

019 AC3 and AC6 on a real Postgres. The race script removes each lock itself, in its own transaction, and checks that the race then breaks; nothing in the repository was edited, so no file needed restoring. Run by the owner on a throwaway, schema-only Neon branch through its pooled address (`pnpm account:races`, exit "PASSED", default isolation read committed); migration 0028 was applied to that branch first, as production had not run it yet. The seven races held over 10 rounds each.

| Row | Control disabled                                           | Test                                            | Result                                  |
| --- | ---------------------------------------------------------- | ----------------------------------------------- | --------------------------------------- |
| AC6 | The limit's per-kind lock (`lib/server/account/limits.ts`) | `scripts/account-races.ts` (removed-lock check) | caught: 30 takes succeeded instead of 3 |
| AC3 | The password row's lock (`lib/server/account/password.ts`) | `scripts/account-races.ts` (removed-lock check) | caught: 2 changes were reported as done |

### 2026-12-14, base `c23d237`, branch `feat/019-t055-gate`

019 T055: a flood of reset requests kept off the limits' lock (review of #40, N2; AC6). Each control removed on its own, its named tests run, and the file restored from a byte copy and checked by SHA-256 (`lib/server/account/limits.ts` `f49cfb01…`, identical each time); the tests passed again after.

| Row  | Control disabled                                                                                                     | Tests run                                                                                                                 | Result                                               |
| ---- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| AC6  | The check before the lock (`lib/server/account/limits.ts`)                                                           | `integration/account-limits-flood.test.ts`, `integration/account-limits.test.ts`                                          | 3 failed                                             |
| AC6  | The client's own limit checked before the studio-wide one (`lib/server/account/limits.ts`)                           | the same                                                                                                                  | 1 failed                                             |
| AC6  | `set local lock_timeout` before the lock (`lib/server/account/limits.ts`)                                            | the same                                                                                                                  | 1 failed                                             |
| AC6  | A wait past the timeout refused instead of thrown (`lib/server/account/limits.ts`)                                   | the same                                                                                                                  | 1 failed                                             |
| AC6  | `set local lock_timeout` before the lock, on a real Postgres (local PostgreSQL 14 rehearsal)                         | `pnpm account:races` harness ("a lock wait past the timeout")                                                             | failed: 12 of 12 still waiting after 7027 ms; exit 1 |
| AC10 | The gate on: `ACCOUNT_RECOVERY_REVIEWED` set back to `false` (`lib/server/account/config.ts`, restored, `2a8b7ec6…`) | `unit/account-config.test.ts` ("is on only with the owner's review and T055 recorded as done", "follows the code's gate") | 2 failed                                             |

### 2026-12-14, base `0d8d469`, branch `fix/019-t055-review-followups`

019 T055 follow-ups (owner's #147 review, item 4, and CodeRabbit's four comments on #147): the race script's lock-wait check. Each change undone on its own, `integration/account-lock-wait.test.ts` run, and the file restored from a byte copy and checked by SHA-256 (`tests/races/account-races.ts` `a7873aa0…`, identical each time).

| Row | Control disabled                                                                                  | Tests run                               | Result   |
| --- | ------------------------------------------------------------------------------------------------- | --------------------------------------- | -------- |
| AC6 | Client keys that fit `account_events_client_key` (back to `lock-wait-N…`)                         | `integration/account-lock-wait.test.ts` | 1 failed |
| AC6 | Errors (also after the release) and refusals checked before a pass (back to "none still waiting") | `integration/account-lock-wait.test.ts` | 3 failed |

### 2026-12-14, base `3896356`, branch `test/019-t056-recovery-e2e`

019 T056: the recovery browser tests. Each change undone on its own, a production build made, `playwright test -c playwright.recovery.config.ts --project desktop` run, and the file restored from a byte copy and checked by SHA-256.

| Row | Control disabled                                                                     | Tests run                               | Result   |
| --- | ------------------------------------------------------------------------------------ | --------------------------------------- | -------- |
| AC4 | The address bar cleared on the reset page (`lib/reset-token-reader.ts`, `b12bf95a…`) | `e2e-recovery/account-recovery.spec.ts` | 1 failed |
| AC4 | Analytics off on the reset page (`lib/site-analytics.ts`, `07d0a5c4…`)               | `e2e-recovery/account-recovery.spec.ts` | 1 failed |
