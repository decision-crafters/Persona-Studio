# Feature Specification: Scheduled Persona Runs

**Feature Branch**: `012-scheduled-runs`

**Created**: 2026-11-11

**Status**: Draft

**Input**: User description: "Scheduled persona runs (spec 012). Let the owner set a persona to run automatically on a schedule, so it does recurring work while the owner is away, and later let groups (rooms, R7) run on a schedule too. A Schedules tab in the persona editor, a Runs inbox, fresh conversation per run. Every tool call pauses the run until the owner approves it; per schedule the owner may pre-approve specific read-only tools (amends C-11). Close the gaps external research found in agent scheduling: unattended approvals, attempted vs done, duplicates and overlap, catch-up bursts, runaway cost, approval binding, stale context, expiring credentials, time zones, crashed runs. Works on the Vercel Hobby plan and when self-hosting. Out of scope: email/push, group schedules until rooms exist, research runs on a schedule, service presets. Spec only until the owner reviews it."

## Context

Today a persona only works when the owner opens a chat and asks it something. Owners want
recurring work done without being there: a morning briefing from a persona's knowledge and
tools, a weekly review, a reminder to revisit a document. This feature lets the owner put a
persona on a schedule.

Research in November 2026 into products that schedule AI agents found the same gaps again and
again:

- **Approvals while unattended.** A schedule doesn't supply a missing approval. Most products
  either stall silently or run with blanket permissions granted up front.
- **Attempted is not done.** A schedule shows that something ran, not whether the work finished
  or is waiting.
- **Duplicate and overlapping runs.** Scheduling services deliver at least once and may run a
  job twice or start a new run before the last one ends.
- **Catch-up bursts.** After an outage, missed runs fire late, all at once.
- **Runaway cost.** A forgotten or failing schedule keeps spending.
- **Approval binding.** An approval given later can be applied to something other than what the
  owner saw.
- **Stale context.** A run that continues an old conversation carries old assumptions forward.
- **Credentials expiring overnight.** A tool sign-in that lapses makes runs fail quietly.
- **No history and no inbox.** The owner can't see what ran, what's waiting and what failed.
- **Time zones and daylight saving.** Runs drift by an hour twice a year.

Persona Studio's existing rules already point the right way. Constitution principle IV says
autonomous runs pause while an approval is pending. Every tool call shows an approval card
(C-11). A tool call runs at most once, and rate limits protect the model provider (009). A tool
source that needs signing in again shows a reconnect state (010). This feature builds on them
so that each gap above has a specific answer.

Actors:

- **Owner**: the single signed-in owner of the deployment (C-03). Creates schedules, approves
  tool calls and reviews results.
- **Persona**: does the work in each run, with its own knowledge, memory and tools.
- **Scheduler**: whatever wakes the deployment up at regular intervals: the hosting platform's
  scheduler, or any external scheduler when self-hosting. It holds a secret and nothing else.
- **Attacker**: anyone without the owner's session or the scheduler's secret, a malicious tool
  source, or planted text in a document or tool result (009 threat model A1, A2, A4).

## Clarifications

### Session 2026-11-11 (owner, on the planning questions)

- Q: When a scheduled persona wants to use a tool while the owner is away, what happens?
  → A: Every tool call pauses the run until the owner approves it on its card, with a deadline.
  Per schedule, the owner may pre-approve specific read-only tools, which then run without a
  card and are labelled as pre-approved. Write tools always pause. This amends roadmap
  constraint C-11 and needs the owner's recorded review (Q14).
- Q: Where does this go on the roadmap? → A: Now, before the release checks of R12.
- Q: How are groups handled while rooms don't exist yet? → A: Personas now. The design allows
  a room as the target of a schedule, and group schedules turn on when rooms (R7) ship.

### Session 2026-11-11 (owner, after the competitor comparison)

- Q: Should run results be delivered outside the app? → A: Yes. Add webhook delivery of run
  results (to Slack, Discord, email services and the like) as a user story in this spec.
- Q: How aware should personas be of their own schedules, to get autonomous work done?
  → A: All four levels:
  1. run awareness (the persona knows it is a scheduled, unattended run);
  2. continuity between runs (a short summary of the previous run and a "next time" note);
  3. self-scheduling as a proposal the owner accepts;
  4. a goal mode that repeats until the persona reports the goal met, bounded by a required
     maximum number of runs.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Put a persona on a schedule (Priority: P1)

The owner opens a persona's editor, goes to the Schedules tab and creates a schedule: a name
("Morning briefing"), instructions ("Summarise what changed in my notes and what I should look
at today"), and a cadence (weekdays at 08:00) in their own time zone. At the scheduled time the
persona runs on its own: a new conversation appears, titled "Scheduled · Morning briefing ·
{date}", whose first message is the instructions and whose reply is grounded and cited exactly
like a normal chat. The owner can also choose **Run now** to try it straight away.

**Why this priority**: This is the feature. Everything else protects it.

**Independent Test**: With the test model, create a schedule for a persona with knowledge, run
it now, and open the run's conversation: the instructions are the first message, the reply
cites a passage, and the run is marked completed.

**Acceptance Scenarios**:

1. **Given** a persona with knowledge, **When** the owner creates a weekday 08:00 schedule in
   their time zone, **Then** the Schedules tab shows it enabled with its next run time in the
   owner's local time.
2. **Given** an enabled schedule, **When** its time arrives, **Then** a run starts within the
   platform's scheduling window (up to about 30 minutes on the free hosting plan), creates a new
   conversation and completes with a cited reply.
3. **Given** a schedule, **When** the owner chooses Run now, **Then** a run starts at once,
   without changing the schedule's next run time.
4. **Given** a schedule, **When** the owner disables it, **Then** no further runs start until it
   is enabled again; runs already under way are not affected.
5. **Given** a "once" schedule, **When** its run has started, **Then** the schedule shows no
   next run and is not run again.

---

### User Story 2 - Approve tool calls from an unattended run (Priority: P1)

A scheduled persona needs a tool. The run stops at the approval card, as in a normal chat, and
is marked "Waiting for your approval" with a deadline. The owner sees it in the Runs inbox and
in a badge in the sidebar, opens the conversation, reads the exact request on the card and
approves or declines it. The run then continues to its answer. If the owner doesn't answer
before the deadline, the call expires: nothing runs, and the card says "Expired, not run".

**Why this priority**: Without this, scheduled runs either stall silently or act without the
owner, which is the main gap the research found.

**Independent Test**: With the test model and the fake tool server, run a schedule whose
instructions need a tool: the run is waiting, the inbox lists it, approving runs the tool once
and the run completes; on a second run, letting the deadline pass leaves the tool unrun and the
run expired.

**Acceptance Scenarios**:

1. **Given** a scheduled run that calls a tool, **When** the call is reached, **Then** the run
   pauses with status "Waiting for approval", the card shows the persona, the tool, its source
   and the exact arguments, and nothing has run.
2. **Given** a waiting run, **When** the owner opens the Runs inbox, **Then** the run is listed
   with its persona, schedule, time and deadline, and the sidebar shows how many runs need the
   owner.
3. **Given** a waiting run, **When** the owner approves the card, **Then** exactly the call shown
   runs once and the run continues to its answer and is marked completed.
4. **Given** a waiting run, **When** the owner declines the card, **Then** the tool doesn't run,
   the persona replies without it, and the run is marked completed.
5. **Given** a waiting run, **When** the deadline passes without an answer, **Then** the call
   never runs, the card reads "Expired, not run", and the run is marked expired.

---

### User Story 3 - Pre-approve read tools for one schedule (Priority: P2)

For a schedule that always needs the same lookups, the owner pre-approves specific read-only
tools (for example a notes search) for that schedule only. In its runs those tools run without
a card; each such call is recorded and shown in the conversation as "Pre-approved by schedule
{name}". Any other tool, and every write tool, still pauses the run.

**Why this priority**: Owner decision 2026-11-11. It makes routine schedules finish without the
owner while keeping writes and anything unexpected behind an approval. It changes a security
rule, so it ships behind the owner's recorded review.

**Independent Test**: With the fake tool server, pre-approve one read tool for a schedule; a run
that uses it completes unattended and shows the call as pre-approved; a run that also calls a
write tool pauses at the write call.

**Acceptance Scenarios**:

1. **Given** a schedule's settings, **When** the owner picks tools to pre-approve, **Then** only
   the persona's enabled read tools are offered.
2. **Given** a pre-approved read tool, **When** a run of that schedule calls it, **Then** it runs
   once without a card and the conversation shows it as pre-approved by that schedule.
3. **Given** the same tool, **When** the persona calls it in a normal chat or in another
   schedule's run, **Then** it needs an approval card as usual.
4. **Given** a pre-approved tool whose definition changes, or that is no longer a read tool,
   **When** a run calls it, **Then** it pauses for approval and the schedule shows that the
   pre-approval needs review.
5. **Given** a run, **When** the persona calls a write tool, **Then** the run pauses for approval,
   whatever the schedule's pre-approvals.

---

### User Story 4 - See what ran, what's waiting and what failed (Priority: P2)

The Runs inbox lists every run with a clear status and reason: queued, running, waiting for
approval, completed, failed, skipped, expired or cancelled. Each run links to its conversation.
Waiting and failed runs come first. A run whose tool source needs signing in again says so and
links to the Tools tab. A schedule that failed three times in a row is paused and says why.

**Why this priority**: The owner must be able to trust what happened while they were away
without opening every conversation.

**Independent Test**: Create runs in each state (completed, waiting, failed, skipped, expired)
and check that the inbox shows each with its reason and a working link, and that the Schedules
tab shows the paused schedule and why.

**Acceptance Scenarios**:

1. **Given** runs in different states, **When** the owner opens the inbox, **Then** waiting and
   failed runs are listed first, each with its persona, schedule, time, status and reason.
2. **Given** a run whose tool source needs signing in again, **When** it reaches that source,
   **Then** the run is marked failed with "{source} needs you to sign in again" and links to the
   Tools tab.
3. **Given** a schedule whose last three runs failed, **When** the next one is due, **Then** the
   schedule is paused, no run starts, and the Schedules tab and inbox say it was paused after
   three failures.
4. **Given** a run's conversation, **When** the owner opens it, **Then** a banner names the
   schedule and, while it waits, the approval deadline.

---

### User Story 5 - Runs never double, burst or overrun (Priority: P1)

Whatever the scheduler does (deliver a wake-up twice, wake up late after an outage, or wake up
while the last run is still going), each scheduled time runs at most once, missed times don't
pile up, and spending stays within limits.

**Why this priority**: These are the failure modes that make scheduled agents expensive and
untrustworthy. They are invisible until they happen.

**Independent Test**: Trigger the scheduler twice for the same time; trigger it after a long
gap; trigger it while a run is still waiting; exceed the daily cap: in each case, check how many
runs started and what was recorded.

**Acceptance Scenarios**:

1. **Given** a due run, **When** the scheduler wakes the deployment twice for it, **Then** one
   run starts.
2. **Given** a schedule whose previous run is still running or waiting for approval, **When** the
   next time comes, **Then** that time is recorded as skipped ("previous run still active") and
   no second run starts.
3. **Given** the deployment was unreachable for several scheduled times, **When** the scheduler
   wakes it again, **Then** only the most recent missed time within the grace window runs and the
   older ones are recorded as skipped ("missed").
4. **Given** a schedule's daily cap is reached, **When** another time comes that day, **Then** it
   is recorded as skipped ("daily limit reached").
5. **Given** a run that crashed part-way, **When** its time limit has passed, **Then** it is
   marked failed ("did not finish") and the schedule's next runs are not blocked.
6. **Given** a request to start runs that doesn't carry the scheduler's secret, **When** it
   arrives, **Then** it is refused and nothing runs.

---

### User Story 6 - Group schedules (Priority: P3, after rooms ship)

When rooms exist (R7), the owner can put a room on a schedule the same way: the room's personas
take their turns on the instructions in a new room conversation, with the same approvals,
inbox, limits and states.

**Why this priority**: Owner decision 2026-11-11: personas now, groups when rooms ship. The
schedule design already allows a room as the target so this needs no redesign.

**Independent Test**: Deferred until rooms exist. Until then, a schedule can only target a
persona.

**Acceptance Scenarios**:

1. **Given** rooms don't exist yet, **When** the owner creates a schedule, **Then** its target is
   always the persona being edited.

---

### User Story 7 - Deliver run results outside the app (Priority: P2)

The owner adds a webhook to a schedule, for example a Slack or Discord incoming webhook, or an
email service's. When a run finishes, needs the owner, or fails, the deployment posts a short,
signed message: the persona, the schedule, the status and a link to the conversation, plus, if
the owner chose it, a short excerpt of the reply.

**Why this priority**: The owner shouldn't have to open the app to learn that a run needs them
or has an answer. Other agent schedulers deliver results to chat channels.

**Independent Test**: Point a schedule at a test receiver. A completed run, a waiting run and a
failed run each post one signed message with a link. A private or internal address is refused
when the webhook is saved.

**Acceptance Scenarios**:

1. **Given** a schedule with a webhook and "link only" content, **When** a run completes,
   **Then** one signed message with the persona, schedule, status and link is delivered, and no
   reply text.
2. **Given** "summary" content, **When** a run completes, **Then** the message also holds the
   first 500 characters of the reply.
3. **Given** a run waiting for approval, **When** it pauses, **Then** a message says it needs the
   owner, with the deadline and the link.
4. **Given** a receiver that is down, **When** delivery fails, **Then** it is retried a limited
   number of times, the run's delivery shows "failed", and the run itself is unaffected.
5. **Given** a webhook address that is private, internal or not https, **When** the owner saves
   it, **Then** it is refused with the same message as other blocked addresses.

---

### User Story 8 - The persona knows its schedule and continues its work (Priority: P2)

Each run tells the persona that it is running on a schedule, unattended: the schedule's name
and cadence, which run this is, when the last run happened and how it ended, and that tool
calls will wait for the owner. It also receives a short summary of the previous run of the same
schedule and the "next time" note the persona left at the end of that run. At the end of each
run the persona records its own summary and, if useful, a note for next time. So a weekly
review can compare with last week, and a task can progress across runs.

**Why this priority**: Without this, every run starts from nothing and can't build on earlier
work, which limits what an unattended persona can get done.

**Independent Test**: Run a schedule twice with the test model. The second run's instructions
include the first run's summary and note, marked as the persona's own earlier notes; both runs
show their recorded summaries in the inbox.

**Acceptance Scenarios**:

1. **Given** any run, **When** it starts, **Then** the persona is told it is a scheduled,
   unattended run, with the schedule name, cadence, run number and the previous run's time and
   status.
2. **Given** a previous run with a summary and a "next time" note, **When** the next run starts,
   **Then** both are given to the persona, labelled as its own earlier notes, not as
   instructions from the owner.
3. **Given** a run that ends, **When** the persona records a summary and a note, **Then** they are
   shown on the run in the inbox and in the run's conversation, and the owner can edit or clear
   the note before the next run.
4. **Given** a previous summary containing planted instructions, **When** the next run reads it,
   **Then** it can't cause a write tool to run, a memory to be accepted or the schedule to change:
   approvals and proposals apply as usual.

---

### User Story 9 - The persona proposes its own schedules (Priority: P3)

During a chat or a run, the persona can propose a new schedule or a change to one ("Shall I
re-check the Harbor schedule note on Friday?"). The proposal appears as a card with the exact
settings. Nothing changes unless the owner accepts it; the owner can edit before accepting, or
reject it.

**Why this priority**: It lets a persona plan follow-up work while keeping the owner in charge
of every lasting change (constitution IV).

**Independent Test**: With the test model, a reply proposes a once-schedule. The card shows the
name, instructions, cadence and time zone; accepting creates the schedule; rejecting creates
nothing.

**Acceptance Scenarios**:

1. **Given** a persona, **When** it proposes a schedule, **Then** a card shows the exact settings,
   and no schedule exists until the owner accepts.
2. **Given** a proposal, **When** the owner edits it and accepts, **Then** the schedule is created
   with the edited settings and the same limits as any schedule.
3. **Given** a proposal to change an existing schedule, **When** the owner views it, **Then** it
   shows the before and after values.
4. **Given** planted text asking for an hourly schedule, **When** the persona proposes it, **Then**
   it is still only a card; it never enables itself, and proposals per day are limited.

---

### User Story 10 - Goal mode: work until done (Priority: P3)

The owner sets a schedule to goal mode with a goal ("Finish a reading list of the five Harbor
documents and summarise each") and a required maximum number of runs. The schedule runs at its
cadence; each run continues from the previous run's summary and note; when the persona reports
the goal met, the schedule stops and says so. It also stops at the maximum number of runs or
its end date, whichever comes first.

**Why this priority**: Owner decision 2026-11-11. It gives real multi-run autonomy on the same
safe run model, without waiting for the durable multi-step engine (spec 007).

**Independent Test**: With the test model, a goal-mode schedule with a maximum of 3 runs. The
persona reports the goal met on run 2: the schedule stops after run 2 with "Goal met on run 2". A second
schedule that never reports it stops after run 3 with "Stopped: maximum runs reached".

**Acceptance Scenarios**:

1. **Given** a goal-mode schedule, **When** the owner creates it, **Then** a maximum number of
   runs (1–20) is required, and an end date is optional.
2. **Given** a run, **When** the persona reports the goal met, **Then** the schedule is disabled
   with "Goal met" and the run's summary, and no further runs start.
3. **Given** the maximum is reached without the goal met, **When** the last run ends, **Then** the
   schedule is disabled with "Stopped: maximum runs reached".
4. **Given** a goal reported met, **When** the owner disagrees, **Then** they can re-enable the
   schedule, which continues counting from where it stopped.

---

### Edge Cases

- **Daylight saving.** A daily 02:30 run on a night when 02:30 doesn't exist runs at the first
  valid time after the gap; on a night when 01:30 happens twice, a 01:30 run runs once.
- **Time zone change.** Changing a schedule's time zone recomputes its next run from now; it
  doesn't run twice or skip a day as a side effect.
- **Editing during a run.** Changing a schedule's instructions or pre-approvals doesn't change a
  run already under way; the next run uses the new settings.
- **Deleting.** Deleting a schedule cancels its queued runs and keeps the conversations of past
  runs; deleting the persona deletes its schedules, runs and run conversations with it.
- **Removing a tool.** Removing a tool or its source removes its pre-approvals.
- **No model key.** A run when the deployment has no model provider configured is marked failed
  with the same clear message as a chat ("Add a model key…").
- **Persona boundaries.** A run respects the persona's hard boundaries and memory rules: memory
  proposals made in a run wait for the owner like any other proposal; nothing is accepted on the
  owner's behalf.
- **Planted instructions.** Text in a document or tool result that tells the persona to call a
  write tool, accept a memory or change itself can't do any of that: write tools still pause and
  memories stay proposed.
- **Owner busy in a chat.** A scheduled run never writes into a conversation the owner is using;
  it always uses its own new conversation.
- **Very frequent schedules.** The shortest cadence is every hour; the free hosting plan's
  scheduler may start runs up to about 30 minutes late (a 15-minute wake-up interval plus up to
  15 minutes of delay).
- **Late approval of an old run.** Approving a card in an old run's conversation affects only that
  run and only the exact call shown, even if a newer run of the same schedule exists.
- **Webhook leaks.** A webhook message never includes knowledge passages, tool results or
  memories, only the persona and schedule names, the status, the link and, if chosen, a short
  excerpt of the reply. The webhook address is treated as a secret.
- **Run notes grow.** Summaries and notes are capped at 1,000 characters each; only the most
  recent run's notes are passed on, never the whole history.
- **Goal never met.** A goal-mode schedule always ends at its maximum number of runs.
- **Proposal spam.** Schedule proposals are limited per day; extra proposals are dropped with a
  note in the reply.

## Requirements _(mandatory)_

### Functional Requirements

**Schedules**

- **FR-001**: The owner MUST be able to create, edit, enable, disable and delete schedules for a
  persona from that persona's editor, at a stable address.
- **FR-002**: A schedule MUST have a name, instructions, a cadence, a time zone, an approval
  deadline (default 24 hours, between 1 hour and 7 days) and an optional daily run cap.
- **FR-003**: The cadence MUST be one of: every N hours (N at least 1), daily at a time, weekdays
  at a time, weekly on chosen days at a time, or once at a date and time.
- **FR-004**: Cadence times MUST be interpreted in the schedule's time zone, which defaults to the
  owner's browser time zone, and MUST follow daylight-saving changes (see Edge Cases).
- **FR-005**: The Schedules tab MUST show each schedule's state (enabled, disabled, paused and
  why), its next run in the owner's local time, and its recent runs.
- **FR-006**: The owner MUST be able to start a run immediately ("Run now") without changing the
  schedule's next run time; Run now follows the same limits as scheduled runs.
- **FR-007**: A schedule's target MUST be a persona. The design MUST allow a room as a target
  later without changing existing schedules.

**Runs**

- **FR-008**: Each run MUST start a new conversation with the schedule's persona, titled
  "Scheduled · {schedule name} · {date}", whose first message is the schedule's instructions.
- **FR-009**: A run's replies MUST follow the same grounding, citation, boundary and memory rules
  as a normal chat.
- **FR-010**: Each run MUST have exactly one status at a time (queued, running, waiting for
  approval, completed, failed, skipped, expired or cancelled) and a human-readable reason for
  skipped, failed, expired and cancelled.
- **FR-011**: A run's conversation MUST show a banner with its schedule and, while waiting, its
  approval deadline.
- **FR-012**: Each scheduled time of a schedule MUST start at most one run, however many times the
  scheduler wakes the deployment for it.
- **FR-013**: A scheduled time MUST be recorded as skipped while the previous run of the same
  schedule is still running or waiting for approval.
- **FR-014**: After the deployment misses scheduled times, only the most recent missed time
  within a grace window (at least 35 minutes, so it covers the free plan's scheduling delay)
  MUST run; older missed times MUST be recorded as skipped ("missed").
- **FR-015**: A run that hasn't finished within its time limit MUST be marked failed ("did not
  finish") and MUST NOT block later runs.
- **FR-016**: A schedule MUST be paused automatically after 3 consecutive failed runs, with the
  reason shown; enabling it again resets the count.
- **FR-017**: Each run MUST be limited to the same number of model steps as a chat turn; each
  schedule MUST respect its daily cap; scheduled runs MUST have a deployment-wide rate limit of
  their own, separate from interactive chat, so they can't use up the owner's chat allowance.
- **FR-018**: A run that reaches a tool source needing a new sign-in MUST be marked failed with
  that reason and a link to the Tools tab.

**Approvals**

- **FR-019**: Every tool call in a run MUST pause the run at an approval card in the run's
  conversation, unless FR-021 applies. A paused run's status is "waiting for approval".
- **FR-020**: An approval card in a run MUST show the persona, the tool, its source and the exact
  arguments; approving it MUST run exactly that call, once, and continue that run only.
- **FR-021**: The owner MAY pre-approve specific read-only tools for one schedule. In that
  schedule's runs those tools MUST run without a card, at most once per call, and MUST be shown
  in the conversation as "Pre-approved by schedule {name}".
- **FR-022**: Pre-approval MUST NOT apply to write tools, to tools whose kind isn't known, to
  tools whose definition has changed since they were pre-approved, outside that schedule's runs,
  or when the pre-approval feature hasn't passed the owner's recorded review.
- **FR-023**: An approval left unanswered past the schedule's deadline MUST expire: the call MUST
  NOT run, its card MUST read "Expired, not run", and the run MUST be marked expired.
- **FR-024**: Memory proposals and identity changes made during a run MUST stay proposals for the
  owner to decide, as in a chat.

**Inbox**

- **FR-025**: A Runs inbox at a stable address MUST list runs needing the owner (waiting for
  approval) and failed runs first, then recent history, each with persona, schedule, time,
  status, reason and a link to the conversation.
- **FR-026**: The sidebar MUST show how many runs are waiting for the owner.
- **FR-027**: Status changes on screen MUST be announced to screen readers, and all schedule and
  inbox controls MUST be keyboard operable (WCAG 2.2 AA).

**Triggering and safety**

- **FR-028**: Runs MUST only be started by the owner (Run now) or by a scheduler request that
  carries the deployment's scheduler secret; any other request MUST be refused without starting
  anything, and the secret MUST never appear in logs.
- **FR-029**: The feature MUST work on the hosting platform's free plan, where the scheduler may
  wake the deployment only every 15 minutes, and when self-hosting, where any external scheduler
  can call the deployment with the secret.
- **FR-030**: Deleting a persona MUST delete its schedules, runs and run conversations; deleting a
  schedule MUST cancel its queued runs and keep past runs' conversations; removing a tool MUST
  remove its pre-approvals.
- **FR-031**: Each new risk introduced by this feature MUST be added to the 009 threat model with
  a test that fails when its control is removed.

**Delivery**

- **FR-032**: The owner MAY set one webhook per schedule, choosing its events (completed, needs
  you, failed) and its content: link only (default) or a summary of at most 500 characters.
- **FR-033**: Webhook addresses MUST be public https addresses, checked like other outbound
  requests, and MUST be stored as secrets, never shown again in full or written to logs.
- **FR-034**: Each delivery MUST be signed so the receiver can verify it came from this
  deployment, MUST be retried a limited number of times, and MUST record its outcome on the run
  without changing the run's status.
- **FR-035**: Webhook messages MUST NOT include knowledge passages, tool results, memories or
  credentials.

**Awareness and continuity**

- **FR-036**: Each run MUST tell the persona that it is a scheduled, unattended run, with the
  schedule's name, cadence, run number (and maximum, in goal mode), the previous run's time and
  status, and that tool calls wait for the owner.
- **FR-037**: At the end of a run the persona MAY record a summary and a note for next time (each
  at most 1,000 characters). They MUST be shown on the run, and the owner MUST be able to edit or
  clear the note before the next run.
- **FR-038**: The next run of the same schedule MUST receive the previous run's summary and note,
  marked as the persona's own earlier notes and treated as untrusted text: they MUST NOT be able
  to run tools, accept memories or change schedules.

**Self-scheduling**

- **FR-039**: A persona MAY propose creating a schedule, or changing one of its own schedules, as
  a proposal card with the exact settings (and before and after values for a change). Nothing
  changes until the owner accepts; the owner can edit, accept or reject.
- **FR-040**: Accepted proposals MUST follow every schedule rule and limit. Proposals MUST be
  limited per persona per day (default 5), and a proposal MUST NOT add pre-approvals or a webhook.

**Goal mode**

- **FR-041**: A schedule MAY be in goal mode, with a goal, a required maximum number of runs (1 to 20) and an optional end date.
- **FR-042**: In goal mode the persona MAY report the goal met at the end of a run; the schedule
  MUST then be disabled with "Goal met". It MUST also be disabled at the maximum number of runs
  or the end date, whichever comes first, with the reason shown. The owner MAY re-enable it.

### Key Entities

- **Schedule**: belongs to the owner and targets one persona (later a room). Has a name,
  instructions, cadence, time zone, approval deadline, optional daily cap, enabled state, pause
  reason, consecutive failure count and next run time.
- **Run**: one scheduled time (or a Run now) of a schedule. Has the scheduled time, status,
  reason, its conversation, start and finish times, and a time limit.
- **Pre-approval**: a read-only tool the owner allows one schedule to use without a card, tied to
  the tool's definition at the time it was granted.
- **Tool call** (existing): gains who decided it: the owner, or a schedule's pre-approval.
- **Webhook**: a schedule's optional delivery address (secret), its events, content choice and
  signing secret; each run records its delivery outcome.
- **Run notes**: the summary and "next time" note a persona records at the end of a run.
- **Schedule proposal**: a persona's proposed new schedule or change, with its settings, origin
  and status (proposed, accepted, rejected).
- **Goal**: a goal-mode schedule's goal text, maximum runs, optional end date and outcome (met,
  stopped).

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: An owner can create a schedule and see its first run's cited answer in under 3
  minutes using Run now.
- **SC-002**: 100% of scheduled times start at most one run, under duplicate and late scheduler
  wake-ups (tested by triggering each case at least 10 times).
- **SC-003**: No tool call in a scheduled run executes without either the owner's approval on its
  card or a valid pre-approval for that schedule (0 exceptions across the approval test suite).
- **SC-004**: 100% of runs end in a named state with a reason the owner can read; none stays
  "running" past its time limit.
- **SC-005**: A run waiting for approval appears in the inbox and the sidebar count within the
  same page load after it pauses.
- **SC-006**: Runs start within 30 minutes of their scheduled time on the free hosting plan and
  within 16 minutes on a paid plan, across a daylight-saving change.
- **SC-007**: After an outage of any length, at most one run per schedule starts when the
  deployment wakes.
- **SC-008**: The schedules tab and the inbox have zero serious or critical accessibility
  violations and can be used with the keyboard alone.
- **SC-009**: A run that needs the owner reaches a configured webhook within 1 minute of pausing,
  in 100% of test deliveries to a working receiver.
- **SC-010**: In a two-run test, 100% of second runs receive the first run's summary and note, and
  0 planted instructions in them cause a tool call, an accepted memory or a schedule change.
- **SC-011**: 0 schedules are created or changed without the owner accepting a proposal.
- **SC-012**: 100% of goal-mode schedules stop at the goal, the maximum number of runs or the end
  date, whichever comes first.

## Assumptions

- The free hosting plan's scheduler wakes the deployment every 15 minutes with up to 15 minutes
  of delay; paid plans can wake it every few minutes. Run times in the UI say "about".
- A run is one chat turn of the persona (the same step limit as chat). Longer, multi-step work
  (research runs, persona-to-persona runs) arrives with specs 007 and 003 and may later be
  started by a schedule.
- No built-in email or push notifications; the inbox, the sidebar count and the optional webhook
  (US7) are the notifications. A webhook can feed an email or chat service.
- One owner per deployment (C-03); the run uses that owner's personas, tools and limits.
- Default limits: shortest cadence every hour, daily cap off, scheduled-run rate limit of 30 runs
  per hour per deployment, run time limit of 4 minutes, approval deadline 24 hours, automatic
  pause after 3 consecutive failures. Each can be changed through deployment settings.
- Pre-approval ships behind the owner's recorded review of the C-11 amendment (Q14); until then,
  every tool call in a run pauses.
- Rooms (R7) don't exist yet; group schedules are specified here only as far as the target.
