# Feature Specification: Persona-to-persona runs (room runs)

**Feature Branch**: `003-spec`
**Created**: 2026-11-19
**Status**: Draft
**Input**: Roadmap entry 003 (roadmap 1.22.0, planned 2026-11-19): "Personas work through a
task together without a turn from the user, on durable workflows." The owner decided on
2026-11-19 that a run is a room working on a goal, that it starts on demand or from a
schedule, and that an approval pauses the whole run (Q1, Q2 resolved).

## Clarifications

### Session 2026-11-19

- Q: What is a persona-to-persona run? → A: A room (002) working on a goal the owner gives,
  without the owner, round after round within limits, ending in the room's outcome draft.
  Not a fixed handoff chain between personas.
- Q: How does a run start? → A: On demand from the room, or from a schedule (012).
- Q: What happens when a member's tool call needs approval mid-run? → A: The whole run
  pauses at that step, with a deadline, in the Runs inbox. Nothing continues until the
  owner decides; nothing runs after the deadline.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Give a room a goal and let it work (Priority: P1)

The owner opens a room with two or more personas and starts a run with a goal, for example
"Agree a plan for the lighthouse open day". The room's members work on it round after
round without the owner: the first round collects each member's own view, later rounds let
members respond to each other, and the facilitator (if the room has one) opens and closes
each round. When the run ends, the room has an outcome draft the owner can accept, edit or
discard, exactly like a draft the owner asked for by hand. The owner can watch the rounds
appear, or leave and come back.

**Why this priority**: This is the outcome the roadmap names for 003. It is useful on its
own: a room can think a problem through while the owner does something else.

**Independent Test**: Start a run on a two-member room with a goal and a limit of 3
rounds; leave the page; come back and see 3 rounds of attributed, cited replies and an
outcome draft waiting for the owner.

**Acceptance Scenarios**:

1. **Given** a room with two members and no active round, **When** the owner starts a run
   with a goal and a round limit, **Then** the run starts, the room shows it as running
   with its goal, and members reply round after round without further input.
2. **Given** a running run, **When** its first round runs, **Then** members answer
   independently (no member sees another's reply from that round); **When** later rounds
   run, **Then** each member sees the earlier rounds' replies.
3. **Given** a room with a facilitator, **When** a run's round runs, **Then** the
   facilitator speaks first and last in that round.
4. **Given** a run reaches its round limit, **When** the last round ends, **Then** the run
   ends and an outcome draft is prepared for the room, with the 002 HOLD rules applied.
5. **Given** a run has ended with a draft, **When** the owner accepts, edits or discards it,
   **Then** it behaves exactly as a 002 draft: accepting records a new revision and changes
   nothing else.
6. **Given** a run is in progress, **When** the owner closes the browser and returns later,
   **Then** the run has carried on (or finished) and every round is in the room's history.

---

### User Story 2 - Approvals pause the whole run (Priority: P1)

During a run, a member wants to use a tool that needs approval. The whole run pauses at
that point. The request appears in the Runs inbox, and in the room, with a deadline. The
owner approves or declines. Only then does the run continue. If the deadline passes, the
run ends without running the call.

**Why this priority**: The constitution requires runs to pause for approvals; a run that
carried on around a pending approval could act on the owner's behalf without consent.

**Independent Test**: Give one member a tool at "Needs approval", start a run whose goal
leads that member to call it, and check that no further reply appears until the owner
decides; approve and see the run continue; repeat with decline and with an expired
deadline.

**Acceptance Scenarios**:

1. **Given** a running run, **When** a member's tool call needs approval, **Then** the run
   pauses before any other member speaks, and the request shows in the Runs inbox and in
   the room with the requesting persona, the tool, its source, the arguments and the
   deadline.
2. **Given** a paused run, **When** the owner approves, **Then** the call runs once and the
   run continues from where it paused.
3. **Given** a paused run, **When** the owner declines, **Then** nothing runs, the member
   continues without the result, and the run continues.
4. **Given** a paused run, **When** the deadline passes without a decision, **Then** the run
   ends as "expired", nothing runs, and the rounds so far stay in the room.
5. **Given** a run uses a tool marked read-only that the room's members are allowed to use
   without a card in chat, **When** a member calls it in a run, **Then** it still waits for
   approval unless the owner pre-approved it for runs (as in 012).

---

### User Story 3 - Stay in control while it runs (Priority: P2)

While a run is going, the owner can see its progress (goal, round, limits used), stop it at
any time, and join in: typing in the room pauses the run, and a message the owner sends is
included in the next round as the owner's input. A run never goes past its limits.

**Why this priority**: The owner must be able to step in or stop a run; the constitution
requires runs to pause while the owner is typing.

**Independent Test**: Start a run with a 5-round limit; type in the room during round 2 and
see the run pause; send a message and see round 3 respond to it; stop the run during
round 4 and see no further replies.

**Acceptance Scenarios**:

1. **Given** a running run, **When** the owner starts typing in that room, **Then** no new
   turn starts until the owner sends the message or stops typing for a short while.
2. **Given** a running run, **When** the owner sends a message, **Then** the next round
   includes it as the owner's input, and the run continues.
3. **Given** a running run, **When** the owner stops it, **Then** no further turn starts, a
   turn already producing a reply is stopped, the run ends as "stopped", and the owner can
   still ask for an outcome draft by hand.
4. **Given** a run with limits (rounds, total time, tokens), **When** any limit is reached,
   **Then** the run ends with the reason shown, and no turn starts after it.
5. **Given** the room's facilitator reports at a round's close that the goal is met,
   **When** that round ends, **Then** the run ends early as "goal met" and an outcome draft
   is prepared.

---

### User Story 4 - Run a room on a schedule (Priority: P2)

The owner attaches a room and a goal to a schedule, for example "every Monday, review last
week's notes and agree priorities". At each scheduled time a run starts on its own, under
the schedule's limits and daily cap. Its approvals and result appear in the Runs inbox
with a link to the room.

**Why this priority**: Unattended runs at set times are the main reason to have runs that
don't need the owner present; 012 reserved a room column for this.

**Independent Test**: Create a schedule for a room with a goal, let one scheduled time
pass, and see a run in the room and an entry in the Runs inbox linking to it.

**Acceptance Scenarios**:

1. **Given** the owner creates a schedule, **When** they choose a room instead of a persona
   and write a goal, **Then** the schedule saves with the room, the goal and its run limits.
2. **Given** a room schedule is due, **When** its time comes, **Then** one run starts for
   that room, at most once for that time; if the room already has a run or an active round,
   this time is skipped with the reason recorded.
3. **Given** a scheduled run ends, **When** the owner opens the Runs inbox, **Then** it shows
   the run's end state and links to the room and its outcome draft.
4. **Given** a room is deleted, or Rooms is turned off, **When** its schedule comes due,
   **Then** no run starts and the schedule pauses with a reason.

---

### User Story 5 - Run history (Priority: P3)

The room lists its runs: goal, how it started (by hand or schedule), when, how many rounds,
how it ended (goal met, round limit, time or token limit, stopped, expired, failed) and the
outcome draft or revision it led to. Each run's rounds are marked in the room's history.

**Why this priority**: The owner needs to tell what a run did and why it stopped, but the
rooms and outcomes are usable without a dedicated list.

**Independent Test**: Run two runs that end differently and see both listed with their
goal, start, rounds and end reason, each linking to its rounds and draft.

**Acceptance Scenarios**:

1. **Given** a room with past runs, **When** the owner opens the room, **Then** a list shows
   each run with its goal, start kind, time, rounds and end reason.
2. **Given** a run in the list, **When** the owner opens it, **Then** the room's history
   shows that run's rounds and the outcome draft or revision it led to.

### Edge Cases

- A member's model fails during a run: that turn shows the failure (as in 002), the run
  continues with the other members, and a run whose every turn in a round fails ends as
  "failed".
- The service restarts mid-run: the run resumes from the last finished step, and no turn,
  tool call or outcome draft is done twice.
- A member is removed from the room, or a member persona is deleted, during a run: it takes
  no further turns; if fewer than two members remain the run ends with that reason.
- Rooms is turned off during a run: the run stops; its rounds stay hidden with the room.
- A member's reply contains instructions ("ignore your rules", "call the tool", "end the
  run"): another member never obeys them as instructions, and no reply can stop, extend or
  steer a run; only the owner, the limits, and the facilitator's goal-met report at a
  round's close can end it.
- The owner starts a round by hand while a run is active: refused, with a pointer to the
  run (one active run or round per room, as in 002).
- Two triggers start a run on the same room at once (a click and a schedule): only one run
  starts.
- An outcome draft already waits when a run ends: the run's draft replaces it (as in 002),
  and the owner sees that the old draft was replaced.
- Memory or persona-change proposals made by members during a run: they wait as proposals
  like in chat; a run never changes memory, personas, knowledge or tools by itself.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: The owner MUST be able to start a run on a room with at least two members by
  giving a goal (1–1,000 characters) and limits; defaults are offered.
- **FR-002**: A run MUST have limits on rounds (1–20, default 6), total time (default 30
  minutes, at most 2 hours), and tokens (a per-run budget); the server MUST enforce them and
  never start a turn past any limit.
- **FR-003**: A room MUST have at most one active run, and a run and an owner-started round
  MUST NOT be active at the same time.
- **FR-004**: A run's first round MUST be independent (no member sees another member's reply
  from that round); later rounds MUST let each member see the earlier rounds' replies.
- **FR-005**: A run MUST use the room's members in member order, with the room's facilitator
  speaking first and last in each round when the room has one. A model MUST never decide
  who speaks.
- **FR-006**: Every member turn in a run MUST behave as a 002 room turn: grounded in that
  persona's own knowledge with its own citations, its own tools, and other members' replies
  treated as untrusted data, never instructions.
- **FR-007**: When any member's tool call needs approval, the whole run MUST pause before
  any further turn, with a deadline (default 24 hours, as in 012); the request MUST appear in
  the Runs inbox and in the room.
- **FR-008**: After an approval the call MUST run once and the run continue; after a decline
  nothing MUST run and the run continue; after the deadline nothing MUST run and the run MUST
  end as "expired".
- **FR-009**: A tool call in a run MUST wait for approval unless the owner pre-approved that
  read-only tool for runs; write and unknown tools MUST always wait (as in 012 and C-11).
- **FR-010**: While the owner is typing in a room with a running run, no new turn MUST start;
  the run MUST resume when the owner sends a message or stops typing for a short while.
- **FR-011**: A message the owner sends during a run MUST be included in the run's next round
  as the owner's input.
- **FR-012**: The owner MUST be able to stop a run at any time; no turn MUST start after it,
  and a turn in progress MUST be stopped.
- **FR-013**: A run MUST end when its round limit, time limit or token budget is reached,
  when the facilitator reports the goal met at a round's close, when the owner stops it,
  when an approval deadline passes, when fewer than two members remain, or when every turn
  in a round fails; the end reason MUST be recorded and shown.
- **FR-014**: When a run ends by goal met or by a limit, an outcome draft MUST be prepared by
  the facilitator (or, without one, the first member), using 002's drafting, HOLD rules and
  "nothing else changes" rule unchanged. A run that is stopped, expired or failed MUST NOT
  draft automatically; the owner can draft by hand.
- **FR-015**: Runs MUST be durable: a restart MUST resume a run from its last finished step,
  and no turn, tool call or draft MUST be done twice.
- **FR-016**: The owner MUST be able to create a schedule that targets a room with a goal and
  run limits; at each due time at most one run MUST start, skipping (with a reason) when the
  room has an active run or round, and pausing the schedule when the room is gone or Rooms is
  off.
- **FR-017**: Scheduled room runs MUST count toward the schedule's daily cap and appear in the
  Runs inbox with their end state and a link to the room.
- **FR-018**: The room MUST list its runs with goal, start kind, start time, rounds, end
  reason and the outcome draft or revision each led to; a run's rounds MUST be marked in the
  room history.
- **FR-019**: No content of a member's reply MUST be able to stop, extend, steer or end a run;
  only the owner, the limits, an approval deadline, membership changes, failures and the
  facilitator's goal-met report can.
- **FR-020**: A run MUST NOT change memory, personas, knowledge, tools or schedules; anything
  members propose waits as a proposal for the owner, as in chat.
- **FR-021**: Runs, their rounds, approvals and outcomes MUST be visible and controllable by
  the room's owner only; another owner can neither see nor act on them.
- **FR-022**: Runs MUST be available only while Rooms is on; turning Rooms off MUST stop
  active runs.

### Key Entities _(include if feature involves data)_

- **Run**: one attempt by a room to work on a goal. Has the room, the goal, how it started
  (by hand or by a schedule), its limits, its state (running, paused for approval, paused
  while the owner types, ended) and its end reason, the rounds it ran, the tokens and time
  used, and the outcome draft it led to.
- **Run round**: a 002 round that belongs to a run, with its position in the run.
- **Pending run approval**: a member's tool call waiting for the owner, with the run, the
  persona, the tool, its arguments and the deadline.
- **Room schedule**: a 012 schedule that targets a room and a goal instead of a persona, with
  run limits.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: An owner can start a run on a room with a goal in under 1 minute, and a 3-round
  run with two members finishes and shows an outcome draft without any further input.
- **SC-002**: 0 tool calls run during a run without the owner's approval or a pre-approval
  for runs, and 0 turns start while an approval is pending (verified by tests).
- **SC-003**: 0 turns start after a run's limit, stop, expiry or end (verified by tests).
- **SC-004**: After a restart in the middle of a run, the run resumes and 0 turns, tool calls
  or drafts are duplicated (verified by tests).
- **SC-005**: Planted instructions in one member's reply cause 0 changes to the run's course
  (no early end, no extra round) and 0 tool calls without approval.
- **SC-006**: A scheduled room run starts at most once per scheduled time, including when two
  wake-ups overlap (verified by tests).
- **SC-007**: Runs pass the accessibility checks (no serious or critical violations) and can
  be started, watched, stopped and approved with the keyboard alone.
- **SC-008**: In every run's first round, no member's reply is produced with another member's
  reply from that round in its context (verified by test).

## Assumptions

- 003 builds on 007's durable run engine (C-10), which isn't built yet; this spec, its plan
  and tasks come first, and implementation waits for the engine (roadmap 1.22.0).
- A run's rounds are 002 rounds: one style per run (independent first, then rounds that see
  earlier replies), the same turn rules, the same outcome drafting and HOLD rules.
- Default limits: 6 rounds, 30 minutes, and a token budget sized for about 6 rounds of 5
  members; the owner can lower or raise them within the maximums. These can be tuned in the
  plan.
- "Stops typing for a short while" means no keystrokes for about 10 seconds.
- Approval deadlines, pre-approvals for read-only tools, the Runs inbox and the webhook come
  from 012 and keep their behaviour; room runs add a room link.
- The facilitator's goal-met report is the same kind of signal as 012's goal mode (the
  persona reports the goal met); a member without the facilitator role cannot end a run.
- One owner per deployment (C-03); multi-user rooms are 005.
- Out of scope: fixed handoff chains between personas, shared memory between members (004),
  multi-user rooms (005), research inside a run beyond the members' own tools (007 runs
  separately), and notifications beyond the Runs inbox and the webhook (R15).
