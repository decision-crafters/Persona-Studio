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
