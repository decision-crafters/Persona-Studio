# Research: Persona-to-persona runs (room runs)

Decisions behind [plan.md](./plan.md). The engine is 007's (roadmap C-10). Its spike
(`specs/007-research-runs/spike.md`, 2026-11-17) is the evidence for R1, R2 and R5.

## R1. Engine: 007's shared run engine

- **Decision**: a room run is one durable workflow, `roomRunWorkflow(runId)`, on
  `lib/server/runs/` (Vercel Workflow SDK, Postgres World in production, Local World in dev
  and tests). Implementation starts after 007 PR2 lands the engine foundation.
- **Rationale**: the constitution names durable workflows for multi-persona runs (VII). The
  007 spike showed:
  - a step isn't repeated after a forced restart (check 4);
  - `needsApproval` suspends and resumes exactly once (check 3);
  - the Postgres World works (check 5).

  003 needs exactly these.

- **Alternatives rejected**:
  - **012's tick-driven run** (one chat turn per tick): a run has many turns and pauses for
    days; a tick loop would rebuild replay and approval waits by hand.
  - **A queue-only loop:** rejected in 007 R1 for the same reasons.

## R2. Models and secrets inside the workflow

- **Decision**: workflow arguments carry ids only (run, room, persona, owner). A member's
  model is a **model reference** that resolves `getChatModel()` for that persona inside the
  model step (007 spike check 1b). MCP clients are opened and closed inside the step that
  calls a tool (check 2). A workflow test decodes the event log and checks that no secret is
  present (threat row RN6).
- **Rationale**: the spike found that a provider instance serializes its resolved headers
  (the API key) into the event log (check 1c).
- **Alternatives rejected**: passing provider instances, which leaks keys and drops the
  outbound guard.

## R3. A member's turn without a browser

- **Decision**: one step per member turn: `memberTurn(runId, roundId, personaId)`.
  - It calls 002's persona turn core on the server and consumes the stream to the end.
  - It claims the slot with 002's conditional update, so a replayed step finds the turn
    already done and returns its stored result (RN4).
  - It stores the reply as a normal room message, with the persona as author, its
    citations and usage.

  The first round's non-facilitator turns run concurrently (`Promise.all` over steps), as in
  002's independent rounds. Later rounds are discuss rounds run in member order, each turn
  seeing the earlier ones.

- **Rationale**: it reuses 002's turn rules exactly: grounding, citations, escaped
  `<room_reply>` peers and tools (FR-006). One step per turn gives replay per turn.
- **Alternatives rejected**: one step per round, which would replay a whole round after a
  crash and repeat turns.

## R4. Approvals: pause the whole run, with a deadline

- **Decision**:
  - Member tools that need approval are given to the turn core with the AI SDK's approval
    request, as in chat. When a turn ends with a pending approval, the step returns
    `awaiting_approval` and the call's id.
  - The workflow then sets the run to `awaiting_approval`, with `approval_deadline` = now +
    the deadline (default 24 h, or the schedule's `approval_deadline_hours`). It awaits
    `Promise.race([hook(callId), sleep(deadline)])`.
  - The owner's decision, from the room card or the Runs inbox, goes through 012's decision
    service. That service records it once (the existing claim) and then resumes the hook.
  - After the decision, the same member's turn continues (approve: the call runs once;
    decline: the turn continues without it). On a deadline, the run ends `expired` and the
    pending call is marked expired, as in 012.
- **Rationale**: Q2 (owner, 2026-11-19): nothing continues until the owner decides. A hook
  plus a durable sleep is the engine's built-in wait, and it survives restarts.
- **Alternatives rejected**: polling the database for a decision (busy waits, extra load);
  pausing only one member (owner chose the whole run).

## R5. Typing pauses the run

- **Decision**:
  - While the owner types in a room with a running run, the client sends a debounced
    "typing" ping (at most every 3 s). The ping sets `room_runs.typing_until` = now + 10 s.
  - Before each turn, the workflow reads `typing_until`; if it's in the future, it sleeps
    until then and checks again.
  - Sending a message clears it. The message is stored as an owner message in the room,
    and the next round's plan includes it as the owner's input (FR-011).
- **Rationale**: constitution IV ("pause … while the user is typing") with no process memory
  (VII). A turn already running finishes; no new turn starts.
- **Alternatives rejected**:
  - **A websocket presence channel:** new infrastructure for a single owner.
  - **Stopping the turn in progress:** loses work, and the constitution asks for a pause, not
    a stop.

## R6. How a run ends; the goal-met signal

- **Decision**:
  - A pure `nextStep(state)` decides, before each round and each turn, whether to continue
    or end. It ends on: round limit, wall time, token budget, fewer than two members, or
    every turn in the last round failed. The owner's stop is a flag read by the same check,
    plus cancelling the workflow, which stops a running turn.
  - **Goal met:** only the facilitator's **closing** turn of a round is offered a built-in
    tool, `report_goal_met({ reason })`. Its call is recorded, and the run ends after that
    round as `goal_met`. No other turn gets the tool, and no text in any reply is read as a
    signal (FR-019, RN2).
  - On `goal_met` or a limit, a `draftOutcome` step calls 002's `draftOutcome` with the
    facilitator, or the first member, as drafter. It's keyed by the run, so it drafts once.
  - Stopped, expired and failed runs don't draft (FR-014).
- **Rationale**: 012's goal mode already uses a persona-reported tool as the signal. Offering
  it only in the facilitator's closing slot keeps every other reply from ending the run.
- **Alternatives rejected**:
  - **A model judging "done" from the transcript:** a model deciding run control.
  - **A stop word in text:** steerable by planted text.

## R7. Limits

- **Decision**: defaults of 6 rounds, 30 minutes and 200,000 tokens; bounds of 1–20 rounds,
  5–120 minutes and 20,000–1,000,000 tokens.
  - Tokens are summed from each reply's recorded usage (input plus output), as 002 records
    them.
  - Wall time runs from `started_at`. Time spent paused for an approval or for typing
    doesn't count, so a run that waited a day for approval doesn't end on time when it
    resumes.
  - Each turn keeps chat's own step limit and timeout.
- **Rationale**: bounded cost (VII). Pauses are the owner's choice and shouldn't spend the
  run's time.
- **Alternatives rejected**: counting wall time across pauses (it ends runs the owner chose
  to resume).

## R8. Schedules that target a room

- **Decision**:
  - 012's `persona_schedules` already has `target_kind` (`persona | room`) and a reserved
    `room_id`, with a check constraint. 003 adds the foreign key (`on delete set null`, and a
    schedule left without a target pauses).
  - `scheduled_runs` gains `room_id`, with `persona_id` nullable for room targets.
  - The tick's claim is unchanged (occurrence unique index, SR2). For a room target, it calls
    `startRun(startKind 'schedule', scheduledRunId)` instead of a chat turn. If the room
    already has an active run or round, it records the run as `skipped` with reason
    `room_busy`.
  - The schedule's instructions are the run's goal; its cap and approval deadline apply.
  - The scheduled run's status follows the room run: `running`, `awaiting_approval`, then
    `completed` or `expired` (also `failed` or `cancelled`), so the Runs inbox, the counts and
    the webhook work unchanged.
- **Rationale**: 012 reserved this; the owner chose "on demand and on a schedule".
- **Alternatives rejected**: a separate room-schedule table, which would duplicate cadence,
  caps, inbox and webhook.

## R9. Progress in the room

**Amended 2026-11-21 (PR2a, as 007's R5):** no stream route. The run panel polls the `getRoomRun` action while a run is active, and the room's messages refresh with it.

- **Decision**:
  - The room page shows the run panel: goal, round N of M, time and tokens used, the state
    (running, waiting for approval, paused while you type) and Stop.
  - New replies appear as room messages. The page listens on the engine's progress stream
    (007's stream helper) at `/api/rooms/{roomId}/runs/{runId}/stream`, which emits small
    events such as "turn finished" and "state changed". On each event the page refreshes the
    room data.
  - Without the stream (a proxy, say), it polls every 5 s while a run is active.
- **Rationale**: progress within about 2 s, with no new infrastructure; the room's data
  loader stays the single source of truth.
- **Alternatives rejected**: streaming each member's tokens live to the room (the owner
  isn't present by design; per-turn updates are enough).
