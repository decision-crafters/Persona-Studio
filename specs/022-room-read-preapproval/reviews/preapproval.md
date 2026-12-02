# Room read pre-approval review (022 FR-018, FR-019; amends roadmap C-11 and threat row RM1; Q14)

Read tools without a card in rooms stay off (`ROOM_READ_PREAPPROVAL_REVIEWED = false` in
`lib/server/mcp/policy.ts`) until **Outcome** below says `passed`. A test
(`tests/unit/mcp-policy.test.ts`) ties the literal to this record: it may be `true` only while
the record says `passed`. Nothing in the environment, the database or content can switch it
on. Only a PR that links the passed review may change it.

## Scope

**What changes when it's on:** in a room whose switch is on, a read tool on the list the owner
confirmed runs without a card in an independent round the owner started, at most 8 a round and
4 a reply, with arguments of at most 200 characters. Each such call is recorded on
`tool_calls` with `decided_by = 'room'` and its round, before it is sent, and shown in its
reply as "Pre-approved for this room". Every other call still waits for the owner's card.

| PR  | Part                                                                                | Touches approval / memory / tools?      |
| --- | ----------------------------------------------------------------------------------- | --------------------------------------- |
| PR1 | Schema, repo, eligible list, argument length, covered turn, `tool-view` mapping     | schema and pure rules; no behaviour     |
| PR2 | `roomApprovalFor`, `reserveRoomCall`, caps, time guard, scope; race script; RP1–RP7 | **yes, tool permission (needs review)** |
| PR3 | Actions and UI, injection tests (RP8), threat model, C-11 and RM1 amended           | **yes (needs review)**                  |
| PR4 | Sets this record to `passed` and the literal to `true`                              | **yes (opens the gate)**                |

**Threat-model rows covered** (to be added to
[009's threat model](../../009-security-hardening/threat-model.md)):

- **RP1:** scope (another tool, member, room, round kind or style, run, chat).
- **RP2:** kind (a write or unknown tool).
- **RP3:** a changed tool or server.
- **RP4:** the limits under concurrency.
- **RP5:** a call running twice.
- **RP6:** a call after the round ended or after the switch was turned off.
- **RP7:** the gate.
- **RP8:** planted text.

## Real-database race run (T026)

Not yet run. Counts only, on a disposable real Postgres chosen by the owner.

## Accepted risk (FR-019; RP-A1)

_Not yet accepted._ What FR-006 and FR-007 leave: planted text can still make members send up to
**1,600 characters a round** (8 calls × 200) of what they can see in a covered round to a server
on the room's confirmed list. The owner accepts it in writing, in their review, before the gate
opens; if they don't, the feature isn't shipped.

## Record

| Field    | Value                                                                                                 |
| -------- | ----------------------------------------------------------------------------------------------------- |
| Author   | Claude Code (Opus 5.5), an agent, working in the owner's repository                                   |
| Reviewer | The owner, by a recorded GitHub comment review, per Q14. The author is an agent, so they're different |
| Reviews  | _none yet_                                                                                            |
| Findings | _none yet_                                                                                            |
| Outcome  | **pending**                                                                                           |
| Date     | _not yet_                                                                                             |

When the owner's review passes: add its link and any findings with their resolution above,
record the race run and the accepted risk, set Outcome to `passed` with the date, and in the
same PR set `ROOM_READ_PREAPPROVAL_REVIEWED = true`.
