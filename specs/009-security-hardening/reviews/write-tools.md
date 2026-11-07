# Write-tool security review (009 FR-005, FR-006; gates stage R11)

Format: [data-model.md](../data-model.md) › Review record. Write tools stay locked
(`WRITE_TOOLS_REVIEWED = false` in `lib/server/mcp/policy.ts`) until **Outcome** below says
`passed` and every write-tool row in [threat-model.md](../threat-model.md) is closed or
accepted. Only a separate R11 PR that links this record may change the constant.

## Scope

**Changes reviewed** (all merged to `main` unless noted):

| PR      | Part                                                                   | Touches approval / memory / tools?          |
| ------- | ---------------------------------------------------------------------- | ------------------------------------------- |
| #21     | 1: redacting logger, mock model out of production, removal checks      | no (logging, test seam)                     |
| #22     | 2: outbound pinning, address classes, MCP limits, no retries           | tool transport                              |
| #23     | 3: upload checks, per-persona source limit, rate limits                | tool-execution limit                        |
| #24     | 4: owner-only access sweep, sign-in limits, cross-site check, deletion | access                                      |
| #25     | 5: key rotation, secrets out of logs and stored errors                 | tool credentials                            |
| #27     | 6: escaping, memory-proposal origin, injection tests, render safety    | **yes, approval and memory (needs review)** |
| #28     | 7: secrets scan, licence check, dependency audit, inventory            | no                                          |
| this PR | 8: approval binding test, write-tool gate constant                     | **yes, tool permission (needs review)**     |

**Threat-model rows covered:** O1–O7 (outbound requests), S1 (owner-only access), K1–K5 and
K7 (secrets), P1–P8 (approvals and execution; P7 is the write-tool run-once row and is tested
in R11), I1–I6 (planted instructions). Each closed row's removal check is in
[removal-checks.md](./removal-checks.md).

## What the reviewer should confirm

1. **Every tool call needs the owner's card** (P1). `approvalFor` in
   `lib/server/mcp/policy.ts` returns `user-approval` for every exposed tool, and
   `chat-tools.test.ts` shows nothing runs before approval.
2. **An approved call runs at most once** (P2, P3, P4): the conditional claim, the args-hash
   check on approval and in execute, the approval bound to its own conversation's card,
   `maxRetries: 0`, and a 30 s limit (`mcp-outbound.test.ts`).
3. **Write and unknown tools can't be switched on** (P5): the constant is a literal `false`,
   setting a permission is refused, and nothing is offered even when the database is
   forced (`write-tool-gate.test.ts`).
4. **Planted text can't approve, enable or exfiltrate** (I1–I3, I5): escaping in
   `instructions.ts`; the obedient-model tests in `injection.test.ts`; memory proposals
   flagged "Not from you".
5. **Credentials never leave the server** (K2, K4, K5, K7): even a server that echoes
   headers back can't make them show up (`secrets-in-logs.test.ts`).
6. **Outbound requests can't reach private addresses** (O1–O7), including through DNS
   rebinding (`outbound-pinning.test.ts`).
7. Read the **accepted risks** (I4, D4) and the **open row L2** (history, Q10); L2 doesn't
   block write tools.

## Record

| Field                                                                                                                                                                        | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Author                                                                                                                                                                       | Claude Code (Opus 5.5), an agent, working in the owner's repository                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Reviewer                                                                                                                                                                     | The owner (Tosin), by recorded GitHub comment reviews, per Q14. The author is an agent, so the reviewer isn't the author                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Reviews                                                                                                                                                                      | [#27](https://github.com/decision-crafters/Persona-Studio/pull/27): recorded 2026-11-07 15:23 UTC · [#29](https://github.com/decision-crafters/Persona-Studio/pull/29): recorded 2026-11-07 15:39 UTC                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Findings                                                                                                                                                                     | From the #27 review: (1) `&` wasn't escaped, so a source could spell a literal `&lt;`. **Fixed in #29:** `&` is escaped first, with a test and a removal check. (2) A planted memory the model _paraphrases_ fell below the 60% match and was credited to the persona. **Fixed in #29:** light stemming, plus a 30–60% "partial" band shown on the card as "May not be from you … may have come from a knowledge passage / tool result", with tests and removal checks. From the #29 review, **accepted, to watch**: (3) in the partial band a passage can be flagged even when the user's own message matched about as well; acceptable because the warning is soft. (4) Stemming to 5 letters may make unrelated words look alike; fine for now. |
| Outcome                                                                                                                                                                      | **passed**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Date                                                                                                                                                                         | 2026-11-07                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **Passed on 2026-11-07.** R11 may now start in a separate PR. Before the review passed, the instructions were: add their links and any findings with their resolution above, |
| then set Outcome to `passed` with the date. After that, a separate R11 PR may set                                                                                            |
| `WRITE_TOOLS_REVIEWED = true` and add the write-tool tests for P7 (approve runs exactly                                                                                      |
| once, decline runs 0 times, concurrent approvals and replays run at most once).                                                                                              |
