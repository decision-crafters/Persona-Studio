# Contract: the room-run workflow (003)

`roomRunWorkflow(runId)` runs on 007's engine (`lib/server/runs/`). It takes **ids only**:
no models, clients, secrets or room content as arguments (research R2, threat row RN6).

## Steps (`"use step"`; each is idempotent)

| Step                                          | Does                                                                                                                                                                                              | Idempotency key                                   |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `loadRunState(runId)`                         | Reads the run, room, members, limits, flags and the last owner input                                                                                                                              | read-only                                         |
| `beginRound(runId, position)`                 | Creates the 002 round (`run_id`, `run_position`): independent if the position is 1, discuss otherwise; facilitator first and last                                                                 | (run, position), unique                           |
| `memberTurn(runId, roundId, personaId, slot)` | Claims the slot (002 conditional update) and runs the persona turn core to the end. Returns `done \| failed \| awaiting_approval(callId)`. The facilitator's closing slot gets `report_goal_met`. | (round, slot): a replay returns the stored result |
| `markAwaiting(runId, callId, deadline)`       | `running → awaiting_approval`                                                                                                                                                                     | conditional on status                             |
| `resumeAfterDecision(runId)`                  | `awaiting_approval → running`                                                                                                                                                                     | conditional on status                             |
| `accountTurn(runId, roundId, personaId)`      | Adds the reply's usage to `tokens_used`, and active time to `active_ms`                                                                                                                           | (round, persona): additions are recorded once     |
| `endRun(runId, reason)`                       | `* → ended`, clears `rooms.active_run_id`, marks the scheduled run                                                                                                                                | conditional on not ended                          |
| `draftRunOutcome(runId)`                      | 002 `draftOutcome` with the facilitator or the first member; sets `outcome_id`                                                                                                                    | `outcome_id` already set → no-op                  |
| `waitWhileTyping(runId)`                      | Reads `typing_until`; the workflow sleeps until then                                                                                                                                              | read-only                                         |

## Workflow outline

```text
state = loadRunState
for position in 1..:
  end? = nextStep(state)                        # pure: limits, members, stop, failures
  if end: endRun(end); maybe draftRunOutcome; return
  round = beginRound(position)
  for each slot in plan(round):                 # first round: non-facilitator slots concurrently
    waitWhileTyping
    r = memberTurn(slot)
    while r is awaiting_approval(callId):
      markAwaiting(callId, deadline)
      decision = race(hook(callId), sleep(deadline))
      if deadline: endRun('expired'); return
      resumeAfterDecision; r = memberTurn(slot)  # the turn continues with the decision
    accountTurn
    if stop requested: endRun('stopped'); return
  if goal met in the closing slot: endRun('goal_met'); draftRunOutcome; return
  state = loadRunState
```

## Guarantees

- No step starts while `status = awaiting_approval` (RN1).
- Only `nextStep`, the owner's stop, the deadline and the facilitator's `report_goal_met` in
  the closing slot can end a run. No reply text is read for control (RN2).
- After a restart, completed steps aren't run again. `memberTurn` returns the stored
  result for a claimed slot (RN4).
- The owner's stop also cancels the workflow, which aborts a turn in progress (FR-012).
