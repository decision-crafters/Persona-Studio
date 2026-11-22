# Room-run approval pause review (003 US2, research R4; Q14)

A room whose members have tools turned on can't start a run while
`ROOM_RUN_APPROVALS_REVIEWED = false` (in `lib/server/mcp/policy.ts`). It may be `true` only
while **Outcome** below says `passed`; a test (`tests/unit/room-run-approvals-gate.test.ts`)
ties the literal to this record. Only a PR that links the passed review may change it.

## Scope

**What changes when it's on:** a room run may include members with tools. When a member's
turn asks to call a tool, **the whole run pauses** (Q2): no other turn starts until the owner
decides, from the card in the room or the room run in the Runs inbox, before a deadline (24 h,
or the schedule's approval deadline). Approve: the call runs once and the same turn carries
on. Decline: nothing runs and the turn carries on without it. Past the deadline: nothing runs,
the call is marked "Expired, not run", and the run ends `expired`.

| PR      | Part                                                                                             | Touches approval / memory / tools?     |
| ------- | ------------------------------------------------------------------------------------------------ | -------------------------------------- |
| #169    | PR2a: the run engine; a room with tools turned on can't run                                      | no                                     |
| this PR | PR3: the pause, the decision, the deadline, the room panel and the inbox entry; behind this gate | **yes, tool approvals (needs review)** |

## What the reviewer should confirm

1. **Every tool call in a run waits for the owner.** Nothing is pre-approved for runs (FR-009's
   pre-approval of read-only tools isn't built), and write and unknown tools always wait.
2. **The whole run pauses.** A run takes its turns one at a time, so while a card waits, no
   other turn is running or starts (RN1, SC-002).
3. **Exactly once.** A decision moves the run from waiting to running with one conditional
   update; a second decision, a late one or one for another run is refused (`conflict`).
   The call runs once on approve, never on decline (002's `recordApprovals` checks every
   pending card in the reply is answered, as in chat).
4. **The deadline ends it.** Nothing runs after the deadline; the pending call is declined and
   shown "Expired, not run", and the run ends `expired` with no outcome draft.
5. **Only the owner decides, only through the server.** The decision is an owner-only action
   that checks the run, its status and the pending card ids before it wakes the run; the
   engine's wake-up token isn't trusted on its own.
6. **The turn after a decision is the same member's,** with the same view of the room; no
   other member sees the card or its arguments differently from a normal room round.

Threat-model rows (written in PR6): RN1 (a turn while an approval waits), RN3 (a decision
applied twice or to another run).

## Record

| Field    | Value                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Reviewer | The owner, by a recorded GitHub comment review, per Q14. The author is an agent, so they differ                                       |
| Reviews  | #173, the owner's [comment review](https://github.com/decision-crafters/Persona-Studio/pull/173#issuecomment-7072741042) (2026-11-22) |
| Findings | None. The owner accepted every point under "What the reviewer should confirm"                                                         |
| Outcome  | **passed**                                                                                                                            |
| Date     | 2026-11-22                                                                                                                            |
