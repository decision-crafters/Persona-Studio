# Room-run controls review: the typing pause and the goal-met signal (003 US3; Q14)

The typing pause and `report_goal_met` stay off while
`ROOM_RUN_CONTROLS_REVIEWED = false` (in `lib/server/mcp/policy.ts`). It may be `true` only
while **Outcome** below says `passed`; a test (`tests/unit/room-run-controls-gate.test.ts`)
ties the literal to this record. Only a PR that links the passed review may change it.

## Scope

**What changes when it's on:**

- **Typing pause (research R5, FR-010):** while the owner types in a room whose run is
  going, the page pings at most every 3 s; each ping holds new turns for 10 s. A turn
  already running finishes; no new turn starts until the owner stops typing or sends.
- **Goal met (research R6, FR-019):** the facilitator's closing turn of each run round, and
  only that turn, is offered a built-in tool, `report_goal_met({ reason })`, with no card.
  If that turn calls it, the run ends after the round as `goal_met` and drafts an outcome
  the owner accepts, edits or discards (002's HOLD rules unchanged).

Not behind this gate (no approval, memory or tool-permission change): a message the owner
sends during a run is stored in the room and read by the members in their next turns
(FR-011), instead of starting an owner round.

| PR      | Part                                                            | Touches approval / memory / tools?         |
| ------- | --------------------------------------------------------------- | ------------------------------------------ |
| #173    | PR3: the approval pause (its own gate)                          | yes (its own review)                       |
| this PR | PR4: typing pause, goal-met tool, owner input; behind this gate | **yes, a built-in cardless tool (review)** |

## What the reviewer should confirm

1. **Only the facilitator's closing turn gets the tool.** No other turn, no owner round and
   no direct chat is offered `report_goal_met`; it's added only for the engine's own call
   (`runTurn`) on a run round's `close` slot.
2. **Only the stored call ends the run.** The run reads a completed `report_goal_met` call
   on the closing slot's stored reply, by the facilitator. No reply text ("end the run",
   "report_goal_met") is read for control (RN2), and planted text in a member's reply or
   the goal changes nothing when no turn is offered the tool.
3. **The tool changes nothing else.** It needs no card because its only effect is ending the
   run with a draft the owner still decides on; it reads and writes no other data.
4. **Typing only delays.** A ping can hold new turns (10 s per ping, at most one write every
   3 s) but can't run, skip or end anything; stop and the approval deadline still work.
5. **The owner's message is the owner's.** It's stored as the owner's text in the room and
   reaches members as owner input in their next turns, never as another member's reply.

Threat-model rows (written in PR6): RN2 (run control steered by text), RN5 (the typing pause
used to hold a run forever: it only delays new turns, and stop still works).

## Record

| Field    | Value                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Reviewer | The owner, by a recorded GitHub comment review, per Q14. The author is an agent, so they differ                                       |
| Reviews  | #175, the owner's [comment review](https://github.com/decision-crafters/Persona-Studio/pull/175#issuecomment-7072741256) (2026-11-22) |
| Findings | None. The owner accepted every point under "What the reviewer should confirm"                                                         |
| Outcome  | **passed**                                                                                                                            |
| Date     | 2026-11-22                                                                                                                            |
