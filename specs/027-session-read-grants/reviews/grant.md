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

| PR   | Part                                                                           | Touches approval / memory / tools?      |
| ---- | ------------------------------------------------------------------------------ | --------------------------------------- |
| PR1  | Schema, migration, pure rules, repo reads, `tool-view` and summary mapping     | schema and pure rules; no behaviour     |
| PR2a | Chat: granting at the decision, reservation, the card's offer, scope           | **yes, tool permission (needs review)** |
| PR2b | Rooms and runs: the room's and the run's sessions, after 022                   | **yes, tool permission (needs review)** |
| PR2c | Argument limit and copied-passage check under a grant; the card's early reason | **yes, tool permission (needs review)** |
| PR2d | Escalation, race script, Stop allowing, End session, idle end; SG1–SG8         | **yes, tool permission (needs review)** |
| PR3  | Actions and UI, injection tests (SG9), threat model, C-11 and RM1 amended      | **yes (needs review)**                  |
| PR4  | Sets this record to `passed` and the literal to `true`                         | **yes (opens the gate)**                |

## Record

| Field   | Value                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Outcome | **pending**                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Owner   |                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Date    |                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Reviews | PR1 (#132, schema and pure rules, gate off): owner's Q14 review, 2026-12-07, https://github.com/decision-crafters/Persona-Studio/pull/132#issuecomment-7468817817                                                                                                                                                                                                                                                                   |
|         | PR2a (#134, granting and reservation in direct chat, gate off): owner's Q14 review, 2026-12-07, https://github.com/decision-crafters/Persona-Studio/pull/134#issuecomment-7470314587                                                                                                                                                                                                                                                |
|         | PR2b (#135, rooms and room runs, gate off): owner's Q14 review, changes requested, 2026-12-07, https://github.com/decision-crafters/Persona-Studio/pull/135#issuecomment-7488591141; approved at `479c7ed`, 2026-12-07, https://github.com/decision-crafters/Persona-Studio/pull/135#issuecomment-7489732316. Its open item, the copied-passage check before the gate opens, was done in PR2c (#136)                                |
|         | PR2c (#136, copied-passage check and argument limit, gate off): owner's Q14 review, 2026-12-07, https://github.com/decision-crafters/Persona-Studio/pull/136#issuecomment-7492758574. Follow-up before the gate opens: the check's mechanical rewrites. PR2d closes the cheap ones (marks between words, zero-width characters, object keys, Chinese and Japanese text) and records what is left in threat row SG8, for SG-A1 (PR3) |

Dates in this record are UTC (a review posted on the evening of Dec 6, Eastern time, is
dated 2026-12-07).

FR-024's accepted risk (threat row SG-A1), to be signed by the owner before the gate opens:
planted text can still steer up to 100 calls per persona, per tool, per session, each with up to
200 characters, to a server the owner allowed, from what the persona can see.
