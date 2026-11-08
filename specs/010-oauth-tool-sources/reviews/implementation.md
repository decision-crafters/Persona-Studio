# 010 implementation review (owner's recorded review, Q14)

The constitution requires a reviewer other than the author for changes to approval,
memory or tool-permission behaviour. Q14 makes the owner's recorded GitHub comment review
count as that review while the code is agent-written. PRs #35–#40 were merged without
one (debrief finding F1, [roadmap-reviews](../roadmap-reviews/)). This record closes that
gap after the fact. **010 stays `implemented`, not `verified`, until Outcome below says
`passed`.**

## Scope

| PR                                                                 | Part                                                                                            | Touches approval / memory / tools?   |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- | ------------------------------------ |
| [#35](https://github.com/decision-crafters/Persona-Studio/pull/35) | 1: schema, one auth method per source, outbound and resource checks                             | **yes, tool credentials**            |
| [#36](https://github.com/decision-crafters/Persona-Studio/pull/36) | 2: US1 sign-in, callback, shared sign-in, revocation                                            | **yes, tool access and credentials** |
| [#37](https://github.com/decision-crafters/Persona-Studio/pull/37) | 3: US2 renewal under a lease, reconnect needed; approved calls on a source that can't open fail | **yes, tool execution**              |
| [#38](https://github.com/decision-crafters/Persona-Studio/pull/38) | 4: US3 sign-out                                                                                 | **yes, tool credentials**            |
| [#39](https://github.com/decision-crafters/Persona-Studio/pull/39) | 5: US4 owner-entered client                                                                     | **yes, tool credentials**            |
| [#40](https://github.com/decision-crafters/Persona-Studio/pull/40) | 6: key rotation, secrets sweep, threat model, guide                                             | yes, credential storage              |

**Threat-model rows covered:** T1–T11 (area "OAuth sign-in for tool sources" in
[009's threat model](../../009-security-hardening/threat-model.md)), each with its removal
check in [removal-checks.md](../../009-security-hardening/reviews/removal-checks.md).

## What the reviewer should confirm

1. **Tool calls still need your card** (C-11, P1). An OAuth source's call shows an
   approval card and runs once after approval (`oauth-approval.test.ts`). A shared sign-in
   never turns a tool on for another persona, and new sources start Off
   (`oauth-shared.test.ts`, T8).
2. **A forged or replayed callback stores nothing** (T1, T2, T3): the state is hashed,
   session-bound, single-use and expires in 10 minutes; `iss` is checked
   (`oauth-callback.test.ts`).
3. **The sign-in server must be one the MCP server lists, and no OAuth request reaches a
   private address or follows a redirect** (T3, T4, T9): `oauth-resource.test.ts`,
   `oauth-outbound.test.ts`. The callback address comes from configuration, never the
   Host header.
4. **Tokens never leave the server** (T5, C-11): encrypted at rest, covered by
   `secrets:rotate` (`oauth-rotate.test.ts`), redacted from logs (`log.test.ts` "010 T5"),
   and absent from action results, the Tools tab and prompts (`oauth-secrets.test.ts`).
   Read the note there: the end-to-end sweep can't prove the redaction with today's
   `@ai-sdk/mcp`, so the unit test is the evidence.
5. **One refresh at a time** (T6, `oauth-refresh.test.ts`), and **sign-out, removal,
   switching away and persona delete leave no usable tokens** (T7,
   `oauth-signout.test.ts`, `oauth-revoke.test.ts`).
6. **One auth method per source** (T10, database check, `tool-auth-method.test.ts`) and
   the **sign-in rate limit** (T11).
7. **The behaviour change beyond 010** (PR #37, debrief F3): an approved call whose source
   can't open, header-token sources included, is now recorded as failed instead of staying
   "approved". Confirm you accept it.

## Record

| Field    | Value                                                                                                       |
| -------- | ----------------------------------------------------------------------------------------------------------- |
| Author   | Claude Code (Opus 5.5), an agent, working in the owner's repository                                         |
| Reviewer | The owner, by recorded GitHub comment review(s), per Q14                                                    |
| Reviews  | _to fill in: links to the comment review(s) on #35–#40, or on the PR that adds this record, with UTC times_ |
| Findings | _to fill in: anything to fix (each with the PR that fixes it) or accept (with the reason)_                  |
| Outcome  | **pending**                                                                                                 |
| Date     | _to fill in when Outcome is set_                                                                            |

When the review is done: add the links and findings above, set Outcome to `passed` with
the date, and then 010 can move to `verified` (after the manual real-provider check,
debrief F2) via `/speckit-roadmap-write`.
