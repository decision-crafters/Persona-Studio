# Room read pre-approval review (022 FR-018, FR-019; amends roadmap C-11 and threat row RM1; Q14)

Read tools without a card in rooms are on (`ROOM_READ_PREAPPROVAL_REVIEWED = true` in
`lib/server/mcp/policy.ts`) since the gate PR, [#108](https://github.com/decision-crafters/Persona-Studio/pull/108),
because **Outcome** below says `passed`. A test (`tests/unit/mcp-policy.test.ts`) ties the
literal to this record: it must be `true` exactly while the record says `passed`. To turn it off
in every room, set the literal to `false` and Outcome to something other than `passed` in the
same PR; changing only one fails the test. Nothing in the environment, the database or content can switch it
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

## Findings

| From | Finding                                                                                                                                                                    | Resolution                                                                                                                                                                                                                                                           |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #93  | `replaceRoomPreapproval` didn't check the room, persona and tool were the caller's, and the switch upsert quietly did nothing for another owner                            | PR2: the repo checks under the room's lock and throws; nothing is stored                                                                                                                                                                                             |
| #93  | The argument check could throw on deep nesting                                                                                                                             | PR2: iterative, stops early, and gives a card if anything goes wrong                                                                                                                                                                                                 |
| #93  | Resumed replies needed tests                                                                                                                                               | PR2: a resumed reply keeps its count of 4 while its round runs; a card once it has ended                                                                                                                                                                             |
| #93  | The context bound counts only automatic results                                                                                                                            | PR2: the spec says "automatic results"                                                                                                                                                                                                                               |
| #104 | T026 should also race stopping a round and turning the switch off against reservations                                                                                     | PR3: both races added to the harness. Turning the switch off and removing an entry now take the room's lock, which a reservation holds; stopping a round already waited on the round's lock. RP4 stays open until T026 runs                                          |
| #104 | Tests for a drifted or disabled tool in a covered room, a run's turn and a schedule                                                                                        | PR3: a drifted tool and a disabled server aren't offered and nothing runs; a room run's turn (scheduled or not) gets a card. A persona's scheduled run has no room context, the same path as the chat test                                                           |
| #104 | The confirm action should build the list from the server's rows and refuse a tool that changed since the owner saw it                                                      | PR3: the service builds the entries from the server's rows; the owner's view carries a version of the list and a confirmation of any other version is refused; the repo checks each entry again under the room's lock                                                |
| #104 | The room mark on a card should come from the stored `decided_by`                                                                                                           | PR3: the page passes the calls the server recorded as the room's; the reason text alone shows only "Ran without a card"                                                                                                                                              |
| #104 | Doomer review didn't complete; PR4's review should include it                                                                                                              | Doomer failed server-side (`agent_assessment_required`) on #104, #105, #107 and #108. The owner accepted the gate on their own review: [#108 Q14](https://github.com/decision-crafters/Persona-Studio/pull/108#issuecomment-7399568526)                              |
| #105 | The two race checks compare decision times with a clock read after the change returns, so they can miss a late call; also try one new reservation after the change returns | Review points PR: no clocks. Every call reserved in the race must be written by a transaction older than the change's (`xmin`), and one more call after the change returns must be refused. T026 still to run                                                        |
| #105 | A refused confirmation (a tool changed) refreshes and restarts the section, losing the message and the owner's ticks                                                       | Review points PR: the section is no longer reset by a new list; the message stays, ticks carry over for tools still listed, a new tool isn't ticked, and the confirmation is unticked to confirm what is now shown (`tests/unit/room-preapproval-selection.test.ts`) |
| #105 | Nothing ties the gate to RP-A1's written acceptance                                                                                                                        | Review points PR: `tests/unit/mcp-policy.test.ts` fails if the gate is on while RP-A1's row is unsigned or missing; removal check logged                                                                                                                             |
| #105 | Ownership tests should cover confirm, remove and the round list, not just view and off                                                                                     | Review points PR: all three refuse another owner's room with nothing changed, and my room can't be given their tools; removal check logged                                                                                                                           |

## Planted text (T033, T034; RP8)

An obedient mock model followed text planted in a lookup's result and in another member's
earlier reply (`tests/integration/rooms-preapproval-injection.test.ts`). It got: a card for a
write, and nothing written; one memory, only proposed; nothing for tools or settings it isn't
offered; the room's words sent only to the listed server, at most 200 characters, a longer
request a card; across members, exactly the caps (4 each for two members, 8 in the round). A
member never read another member's lookup result. No tool setting, persona, switch or
accepted memory changed. Nothing needed fixing beyond US1–US3 (T034).

## Real-database race run (T026)

**Passed**, 2026-12-03. The owner ran `pnpm rooms:preapproval-races` from `main` at `9d8629b`
on a disposable, schema-only Neon branch of a project they chose (pooled connection, default
isolation read committed); the script deleted its rows and the branch expires by itself. Counts
only:

| Race                                            | Rounds | Result                                                           |
| ----------------------------------------------- | ------ | ---------------------------------------------------------------- |
| 8 a round, across replies                       | 10     | 0 rounds past 8                                                  |
| 4 a reply                                       | 10     | 0 replies past 4                                                 |
| The same call at once                           | 10     | written once each                                                |
| The switch turned off during reservations       | 10     | every reserved call older than the change; the next call refused |
| The round stopped during reservations           | 10     | every reserved call older than the change; the next call refused |
| Removed-lock check: the round's lock, 8 a round | 1      | caught: 12 calls in a round of 8                                 |
| Removed-lock check: the round's lock, 4 a reply | 1      | caught: 8 calls in a reply of 4                                  |
| Removed-lock check: the room's lock, switch off | 1      | caught: 1 call written after the change                          |

Exit: "PASSED: every cap held, and the round's lock is shown to matter." RP4 is closed in 009's
threat model.

## Accepted risk (FR-019; RP-A1)

**Accepted** by the owner in writing: "I accept RP-A1: in a room with read tools on its confirmed list, planted text can make members send up to 1,600 characters a round (8 calls of 200) to a server on that list." Owner (Tosin Akinosho), 2026-12-03, [#107 Q14 review](https://github.com/decision-crafters/Persona-Studio/pull/107#issuecomment-7396892725). Signed in RP-A1's row in 009's threat model. What FR-006 and FR-007 leave: planted text can still make members send up to
**1,600 characters a round** (8 calls × 200) of what they can see in a covered round to a server
on the room's confirmed list. The owner accepts it in writing, in their review, before the gate
opens; if they don't, the feature isn't shipped.

## Record

| Field    | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Author   | Claude Code (Opus 5.5), an agent, working in the owner's repository                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Reviewer | The owner, by a recorded GitHub comment review, per Q14. The author is an agent, so they're different                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Reviews  | PR1: [#93](https://github.com/decision-crafters/Persona-Studio/pull/93#issuecomment-7385094231). PR2: [#104](https://github.com/decision-crafters/Persona-Studio/pull/104#issuecomment-7387578694). PR3: [#105](https://github.com/decision-crafters/Persona-Studio/pull/105#issuecomment-7389286548). #105 review points: [#107](https://github.com/decision-crafters/Persona-Studio/pull/107#issuecomment-7396892725). Gate PR: [#108](https://github.com/decision-crafters/Persona-Studio/pull/108#issuecomment-7399568526) (reviewed after merge; no Doomer review, it failed server-side) |
| Findings | See **Findings** below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Outcome  | **passed**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Date     | 2026-12-03                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

When the owner's review passes: add its link and any findings with their resolution above,
record the race run and the accepted risk, set Outcome to `passed` with the date, and in the
same PR set `ROOM_READ_PREAPPROVAL_REVIEWED = true`.
