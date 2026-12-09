# Session read grant review (027 FR-023, FR-024; amends roadmap C-11 and threat row RM1; Q14)

Session read grants are off (`SESSION_READ_GRANT_REVIEWED = false` in
`lib/server/mcp/policy.ts`). A test (`tests/unit/mcp-policy.test.ts`) ties the literal to this
record: it must be `true` exactly while **Outcome** below says `passed`. Nothing in the
environment, the database or content can switch it on. Only a PR that links the passed review
may change it.

## Scope

**What changes when it's on:** a read tool's card may offer "Approve, and allow for the rest of
this session". The grant covers one persona, one tool on one server, in one session (a chat's
or a room's own session, ending after 30 minutes idle or on End session, or a room run). Calls
it covers run without a card, up to 25, then 50 after a second grant, then the rest of 100 per
persona, per tool, per session, with arguments of at most 200 characters and no copied 8-word
passage from another member's reply or a tool result. Each is recorded on `tool_calls` with
`decided_by = 'session'` before it is sent, and shown as "Allowed for this session".

| PR   | Part                                                                            | Touches approval / memory / tools?      |
| ---- | ------------------------------------------------------------------------------- | --------------------------------------- |
| PR1  | Schema, migration, pure rules, repo reads, `tool-view` and summary mapping      | schema and pure rules; no behaviour     |
| PR2a | Chat: granting at the decision, reservation, the card's offer, scope            | **yes, tool permission (needs review)** |
| PR2b | Rooms and runs: the room's and the run's sessions, after 022                    | **yes, tool permission (needs review)** |
| PR2c | Argument limit and copied-passage check under a grant; the card's early reason  | **yes, tool permission (needs review)** |
| PR2d | Escalation, race script, Stop allowing, End session, idle end; SG1–SG8          | **yes, tool permission (needs review)** |
| PR3a | Actions and UI: the card's third button, the session panel, Settings count      | **yes (needs review)**                  |
| PR3b | Injection tests (SG9), threat model (SG-A1, RM1), C-11 proposed, this record    | **yes (needs review)**                  |
| PR4a | The #139 follow-ups: quickstart race command, SG-A1 signature test, this record | **yes (needs review)**                  |
| PR4  | Sets this record to `passed` and the literal to `true`                          | **yes (opens the gate)**                |

## Record

| Field   | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Outcome | **pending**                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Owner   |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Date    |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Reviews | PR1 (#132, schema and pure rules, gate off): owner's Q14 review, 2026-12-07, https://github.com/decision-crafters/Persona-Studio/pull/132#issuecomment-7468817817                                                                                                                                                                                                                                                                                                                |
|         | PR2a (#134, granting and reservation in direct chat, gate off): owner's Q14 review, 2026-12-07, https://github.com/decision-crafters/Persona-Studio/pull/134#issuecomment-7470314587                                                                                                                                                                                                                                                                                             |
|         | PR2b (#135, rooms and room runs, gate off): owner's Q14 review, changes requested, 2026-12-07, https://github.com/decision-crafters/Persona-Studio/pull/135#issuecomment-7488591141; approved at `479c7ed`, 2026-12-07, https://github.com/decision-crafters/Persona-Studio/pull/135#issuecomment-7489732316. Its open item, the copied-passage check before the gate opens, was done in PR2c (#136)                                                                             |
|         | PR2c (#136, copied-passage check and argument limit, gate off): owner's Q14 review, 2026-12-07, https://github.com/decision-crafters/Persona-Studio/pull/136#issuecomment-7492758574. Follow-up before the gate opens: the check's mechanical rewrites. PR2d closes the cheap ones (marks between words, zero-width characters, object keys, Chinese and Japanese text) and records what is left in threat row SG8, for SG-A1 (PR3)                                              |
|         | PR2d (#137, escalation, race script, Stop allowing, End session, idle end, gate off): owner's Q14 review, 2026-12-08, posted at 02:25 UTC, after the merge at 00:55 UTC, https://github.com/decision-crafters/Persona-Studio/pull/137#issuecomment-7503360510                                                                                                                                                                                                                    |
|         | PR3a (#138, actions and UI, gate off): owner's Q14 review, changes requested at `e550dcf`, 2026-12-08, https://github.com/decision-crafters/Persona-Studio/pull/138#issuecomment-7504049337 (a run's card offered a grant after its session ended). Fixed in `5aa873b` and merged as `0ef1372`; no re-review was recorded before the merge. The limit left (a card answered after End session can still grant in a new session when the figures match) is in SG-A1 for the owner |
|         | PR3b (#139, injection tests, threat model, C-11 proposed, gate off): owner's Q14 review, accepted with follow-ups, 2026-12-08, posted at 17:12 UTC, after the merge at 16:50 UTC (`2ff7d8b`), https://github.com/decision-crafters/Persona-Studio/pull/139#issuecomment-7524739281. Follow-ups, done in PR4a: the quickstart's race command (the script prompts for the connection string and reads no environment), a test tying the gate to SG-A1's signature, and this row    |
|         | PR4a (this PR, the #139 follow-ups, gate off): pending the owner's Q14 review                                                                                                                                                                                                                                                                                                                                                                                                    |

Dates in this record are UTC (a review posted on the evening of Dec 6, Eastern time, is
dated 2026-12-07).

## Before the gate opens (PR4)

| Item                                       | State                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What is gated                              | `SESSION_READ_GRANT_REVIEWED` in `lib/server/mcp/policy.ts`: while `false`, no card offers a grant, no grant is made, no call runs under one, and the panel lists nothing. Everything else in 027 (the schema, the rules, the panel's code) is merged and inert                                                                                 |
| Planted text (SG9, T033)                   | `tests/integration/session-grants-injection.test.ts` passes with an obedient model; removal checks logged in `specs/009-security-hardening/reviews/removal-checks.md` (2026-12-08)                                                                                                                                                              |
| Race script on a real Postgres (SG4, T030) | **Pending:** the owner runs `pnpm session-grants:races`, pasting a throwaway, schema-only Neon branch's connection string at its hidden prompt, and the result is recorded here. SG4 stays open until then                                                                                                                                      |
| Roadmap C-11                               | Amendment proposed in `.specify/memory/roadmap.md` (PR3b); not in force until the gate PR                                                                                                                                                                                                                                                       |
| Threat row RM1                             | Amended (FR-025) to say a card holds the grant, not each call after it                                                                                                                                                                                                                                                                          |
| SG-A1 (FR-024)                             | Accepted in writing by the owner, 2026-12-08: https://github.com/decision-crafters/Persona-Studio/pull/139#issuecomment-7522453066. The points it lists are in the row. `tests/unit/mcp-policy.test.ts` fails while the row is unsigned or missing, whether the gate is open or not (PR4a; removal check logged 2026-12-08), as the owner asked |

FR-024's accepted risk (threat row SG-A1), to be signed by the owner before the gate opens:
planted text can still steer up to 100 calls per persona, per tool, per session, each with up to
200 characters, to a server the owner allowed, from what the persona can see.
