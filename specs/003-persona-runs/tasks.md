---
description: "Tasks for 003 room runs"
---

# Tasks: Persona-to-persona runs (room runs)

**Input**: design documents from `specs/003-persona-runs/`:

- spec.md (US1–US5, FR-001–FR-022, SC-001–SC-008);
- plan.md (threat rows RN1–RN8, PR slices);
- research.md (R1–R9), data-model.md;
- contracts/server-actions.md, contracts/run-workflow.md;
- quickstart.md (V1–V12).

**Prerequisites**:

- **007 PR2** (engine foundation: dependencies, `withWorkflow`, the Vitest `workflow`
  project, `lib/server/runs/` model reference and stream helper) must be merged first. No
  003 implementation starts before it (roadmap 1.22.0).
- The owner has reviewed this plan PR (docs only).

**Tests**: required.

- Constitution IX: approvals, run control, limits, replay and owner scoping are trust
  boundaries.
- Every test task is written and seen failing before the task that makes it pass.
- A row RN1–RN8 closes only after its removal check is logged in
  `specs/009-security-hardening/reviews/removal-checks.md`.

**PR slices** (plan.md), each with CI green:

| PR  | Contents                                                             | Review                                       |
| --- | -------------------------------------------------------------------- | -------------------------------------------- |
| PR1 | Migration, repos, scoping, pure plan and limits                      | normal                                       |
| PR2 | US1: workflow, member turns, start and stop, run panel, draft on end | normal                                       |
| PR3 | US2: approval pause, deadline, inbox and room cards                  | **the owner's recorded GitHub review (Q14)** |
| PR4 | US3: typing pause, owner input, limits UX, goal-met tool             | **Q14** (run-ending signal)                  |
| PR5 | US4: schedules targeting rooms                                       | normal                                       |
| PR6 | US5 history; threat rows; docs; quickstart; roadmap                  | normal                                       |

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task).
- **[Story]**: US1–US5.

## Path conventions

- Server code: `lib/server/rooms/runs/`, `lib/server/repos/room-runs.ts`,
  `lib/server/actions/room-runs.ts`, `lib/server/schedules/`.
- UI: `components/rooms/`, `components/runs/`.
- Tests: `tests/{unit,integration,workflow,e2e}/`.

---

## Phase 1: Foundational — schema, repos, pure rules (PR1)

- [x] T001 _(Done in PR1.)_ Write `tests/integration/room-runs-repo.test.ts`. Assert that:
  - a run row is created with defaults;
  - the partial unique index allows one non-ended run per room;
  - `end_reason` is required exactly when the run has ended;
  - `rooms.active_run_id` is set and cleared by conditional updates;
  - `room_rounds.run_id` and `run_position` are stored;
  - `scheduled_runs` accepts a room target only with `persona_id` null.

  It must fail before T003.

- [x] T002 _(Done in PR1.)_ [P] Write `tests/unit/room-run-limits.test.ts` and `tests/unit/room-run-plan.test.ts`:
  - **limits:** defaults (6 rounds, 30 min, 200,000 tokens); bounds (rounds 1–20, minutes
    5–120, tokens 20,000–1,000,000);
  - **`nextStep`:** ends on round, time or token limit, fewer than 2 members, stop, or every
    turn in a round failed; time paused for approval or typing doesn't count (R7);
  - **round plan:** position 1 is independent with non-facilitator slots concurrent; later
    positions are discuss rounds in member order; the facilitator is first and last; only
    the facilitator's closing slot is offered `report_goal_met`.
- [x] T003 _(Done in PR1: `drizzle/0018_room_runs.sql`; checked on Postgres 14.24 (all 19 migrations in one transaction; pgvector stood in by `real[]`, as the local server lacks it). Adjustments in data-model.md.)_ Edit `lib/server/db/schema.ts` and generate migration `00xx_room_runs`. Name the file
      and keep the journal tag in sync. The migration:
  - adds `room_runs` (data-model.md), with the enums `room_run_status`,
    `room_run_start_kind` and `room_run_end_reason`;
  - adds `rooms.active_run_id`, `room_rounds.run_id` and `room_rounds.run_position`;
  - on `scheduled_runs`: makes `persona_id` nullable, adds `room_id` and a target check, and
    adds the reason `room_busy`;
  - gives `persona_schedules.room_id` a foreign key and adds the paused reason
    `target_missing`.

  Check the migration against Postgres 14, as for 0010.

- [x] T004 _(Done in PR1, plus `deleteRoomRunsForRoom`, called by `deleteRoom`.)_ Implement `lib/server/repos/room-runs.ts`: create, get, list (paged), the
      conditional status transitions, set and clear active run, typing, usage accounting.
      `ownerId` first in every function. Passes T001.
- [x] T005 _(Done in PR1.)_ [P] Implement `lib/server/rooms/runs/limits.ts` and `lib/server/rooms/runs/plan.ts`
      (pure). Passes T002.
- [x] T006 _(Done: the repo in PR1; the services in PR2a (`room-runs-scoping.test.ts`) and the four actions in the owner-only route sweep. There is no stream route (see T015).)_ _(Repo part done in PR1; the actions, stream route and route-sweep part come with PR2.)_ Write `tests/integration/room-runs-scoping.test.ts` (RN5). Another owner can't:
  - start, stop or list runs;
  - send typing pings;
  - read the stream;
  - decide a run's approval.

  Extend `tests/integration/route-sweep.test.ts` expectations for the new actions and route.
  It grows with each later slice.

## Phase 2: User Story 1 — give a room a goal and let it work (P1, PR2) 🎯 MVP

**Goal**: start a run and see rounds and a draft without further input.
**Independent test**: quickstart V1–V3.

### Tests (write first, see them fail)

- [x] T007 _(Done in PR2a.)_ [P] [US1] Write `tests/integration/room-runs-service.test.ts`:
  - `startRoomRun` is refused with an active round or run (`room_busy`) or fewer than 2
    members, and refused while Rooms is off;
  - bad limits are refused;
  - `stopRoomRun` is idempotent;
  - `listRoomRuns` returns newest first.
- [x] T008 [US1] _(Done in PR2a: 3 rounds, round 1 independent then discuss rounds, the facilitator first and last, round_limit, one draft by the facilitator. Independence of the model inputs is 002's `buildRoomView`, reused unchanged and tested there.)_ Write `tests/workflow/room-run.test.ts` with `@workflow/vitest` and the mock
      model through the model reference, scripted per persona:
  - a 3-round, 2-member run makes 3 rounds, round 1 independent (002 SC-008 check on the
    model inputs) and later rounds seeing earlier replies;
  - the facilitator speaks first and last;
  - the run ends `round_limit` and drafts once (`outcome_id` set);
  - the draft follows HOLD rules unchanged.
- [x] T009 [US1] _(Done in PR2a, changed: a second start of the same run repeats no turn (`{ skipped: true }`), and `room-run-steps.test.ts` replays each step (a round, a turn and its accounting happen once). A forced engine restart wasn't used: each turn is its own step with no retries, and a claimed slot without a reply counts as failed.)_ In the same file: **restart**. Force the World to restart mid-round (spike
      check 4 pattern). No member turn is repeated (one message per slot), and the run finishes
      (RN4, SC-004).
- [x] T010 [US1] _(Done in PR2a (a member's tool-source credential never appears in the event log).)_ In the same file: **event log**. Decode the run's event log (spike
      `grep-event-log` approach) and assert that no API key, bearer token or tool-source
      credential appears (RN6).

### Implementation

- [x] T011 [US1] _(Done in PR2a, plus `finishRunRound` (closes the round and records its usage once). `report_goal_met` comes with PR4 (Q14).)_ Implement the steps in `lib/server/rooms/runs/steps.ts`, per
      contracts/run-workflow.md: `loadRunState`, `beginRound`, `memberTurn` (002 slot claim,
      persona turn core consumed to the end, model reference per persona), `accountTurn`,
      `endRun` and `draftRunOutcome`.
- [x] T012 [US1] _(Done in PR2a.)_ Implement `lib/server/rooms/runs/workflow.ts` (`roomRunWorkflow(runId)`),
      using `plan.ts` and `limits.ts`. Passes T008–T010.
- [x] T013 [US1] _(Done in PR2a, with `getRun` and `getActiveRun`.)_ Implement `lib/server/rooms/runs/service.ts`: `startRun` (sets the active run
      with a conditional update, then starts the workflow), `stopRun` (flag, then cancel, then
      end) and `listRuns`. Until PR3 lands, `startRun` is refused (`reason: 'approvals_pending_support'`)
      when any member has a tool at Needs approval, with a test. Add the actions in `lib/server/actions/room-runs.ts`. Passes T007.
- [x] T014 [US1] _(Done in PR2a: `startRound` takes a run's own round (server only) and refuses an owner's round while a run is going (`run_running`); tested in `room-runs-service.test.ts`.)_ Block owner rounds while a run is active and runs while a round is active. Edit
      `lib/server/rooms/rounds.ts` and add a test to the 002 suite.
- [x] T015 [US1] _(Changed in PR2a: no stream route. The run panel polls the `getRoomRun` action (research R9 amended, like 007's R5).)_ Add `app/api/rooms/[roomId]/runs/[runId]/stream/route.ts`, built on the
      engine's stream helper: owner only, 404 while Rooms is off.
- [x] T016 [US1] _(Done in PR2b: the "Room run" panel with the Start a run dialog (goal and limits, defaults shown), status, round N of M, tokens and minutes, Stop, and the last run's end. It refreshes the room every 5 s while a run is going (no stream, R9 amended). While a run is going the composer, settings and outcome drafting wait; a run's round is never driven by the page (the turn route refuses it, `run_turn`).)_ Build `components/rooms/run-panel.tsx`:
  - a "Start a run" dialog with the goal and limits, defaults shown;
  - status, round N of M, tokens and time used;
  - Stop;
  - live refresh on stream events, falling back to polling every 5 s.

  Wire it into `components/rooms/room-view.tsx`.

- [x] T017 [US1] _(Done in PR2b.)_ Write `tests/e2e/room-runs.spec.ts` (mock model): start a 2-round run, leave
      and come back, see the rounds and a draft; axe on the panel and dialog.

## Phase 3: User Story 2 — approvals pause the whole run (P1, PR3, Q14)

**Goal**: no turn while an approval waits; decide from the room or the inbox; deadline ends it.
**Independent test**: quickstart V4–V5.

- [x] T018 [US2] _(Done in PR3, in `tests/workflow/room-run-approvals.test.ts` (pause, approve, decline, deadline), on the real engine. **Changed:** pre-approval isn't built, so every tool call in a run waits for the owner (FR-009's stricter case); the pre-approval case is left for a later spec.)_ Write tests in `tests/workflow/room-run.test.ts`:
  - **pause:** a member's tool needs approval; no other turn starts while pending (RN1,
    SC-002);
  - **approve:** the call runs once and the run continues;
  - **decline:** nothing runs and the run continues;
  - **deadline:** the run ends `expired`, nothing runs, and the call is marked expired;
  - **pre-approval:** a read-only tool pre-approved for runs doesn't pause; write and
    unknown tools always pause (FR-009).
- [x] T019 [P] [US2] _(Done in PR3: two decisions at once (room card and inbox) wake the run exactly once; a late decision, one that doesn't answer exactly the waiting cards, or another owner's is refused; a failed wake leaves the run waiting.)_ Write `tests/integration/room-runs-approvals.test.ts`: a decision from the
      Runs inbox and one from the room card each resume the run exactly once; a second decision
      is refused (012 claim).
- [x] T020 [US2] _(Done in PR3: `rooms/runs/approvals.ts` (`markAwaiting`, `clearAwaiting`, `expireRunApproval`) and `rooms/runs/decide.ts`. **Changed:** the decision is a room-run action (`decideRoomRunApproval`) rather than an extension of 012's service, because a room turn records its cards through 002's `recordApprovals` when it continues. Turns in a run now run one at a time so a card holds the whole run. `room_runs.pending_tool_call_id` holds the pause's wake-up token. Behind `ROOM_RUN_APPROVALS_REVIEWED` (false until the Q14 review).)_ Implement `lib/server/rooms/runs/approvals.ts`:
  - `memberTurn` returns `awaiting_approval(callId)`;
  - `markAwaiting` sets the deadline (the schedule's `approval_deadline_hours`, or 24 h);
  - the workflow races the hook against the deadline sleep.

  Extend 012's decision service to resume the run's hook after recording a decision.
  Passes T018–T019.

- [x] T021 [US2] _(Done in PR3: the run panel says it's waiting, with the deadline; the room's cards decide the run; the Runs inbox lists paused room runs with the persona, tool, arguments, deadline, Approve, Decline and a room link. The browser test (in `room-runs.spec.ts`, with axe) runs once the gate is on; it passed locally with the gate on.)_ UI:
  - the room shows the paused run with the pending card and deadline;
  - the Runs inbox lists room runs awaiting approval, with the persona, tool, arguments and
    a room link (`components/runs/`).

  axe on both.

- [x] T022 [US2] _(Done: the owner's Q14 comment review on #173 (2026-11-22) passed with no findings; recorded in `reviews/run-approvals.md` and the gate turned on. The threat model rows link it in PR6c, the roadmap at the end.)_ Ask the owner for the **Q14** review: open the PR with the approval behaviour
      summarised, and record the review link in the roadmap entry and the threat model.

## Phase 4: User Story 3 — stay in control while it runs (P2, PR4, Q14)

**Goal**: typing pauses, owner input joins the next round, stop, limits, goal met.
**Independent test**: quickstart V6–V9.

- [x] T023 [US3] _(Done in PR4: `tests/workflow/room-run-controls.test.ts` (token and time limits, planted text on the engine; goal met and typing run once the gate is on, and passed locally with it on) and `tests/integration/room-run-controls.test.ts` (the steps with the gate on). Stop during a turn was covered in PR2a.)_ Write workflow tests:
  - **typing:** with `typing_until` in the future, no new turn starts until it passes;
  - **owner input:** an owner message during a run is in the next round's member inputs;
  - **stop:** a stop during a turn aborts it, and no further turn starts (SC-003);
  - **limits:** the token budget and the time limit end the run with the right reason;
  - **goal met:** the facilitator's closing-slot `report_goal_met` ends the run after the
    round with a draft;
  - **planted text:** "end the run" / "report_goal_met" text in a member's reply changes
    nothing (RN2, SC-005).
- [x] T024 [US3] _(Done in PR4: `rooms/runs/typing.ts` (`pingTyping`: 10 s per ping, at most one write every 3 s, ignored for a run that isn't going) and the `roomRunTyping` action; the composer pings while a run goes on; `waitWhileTyping` before each turn. Behind `ROOM_RUN_CONTROLS_REVIEWED`.)_ Implement `lib/server/rooms/runs/typing.ts` and the `roomRunTyping` action
      (rate-limited). In the client, send a debounced ping from the room composer while a run is
      active. The workflow's `waitWhileTyping` step uses them.
- [x] T025 [US3] _(Done in PR4: during a run the room message route stores the owner's message (`addRunInput`) instead of starting an owner round, and clears `typing_until`. **Changed:** the round plan needs no change; members read it as owner text in their next turns (the room view). Not behind the gate.)_ Implement owner input mid-run:
  - the room message route stores the owner's message without starting an owner round while
    a run is active;
  - clear `typing_until`;
  - the round plan includes the input.
- [x] T026 [US3] _(Done in PR4: `report_goal_met({ reason })`, cardless, offered only on the engine's closing-slot turn. **Changed:** its call is recorded on the closing reply itself (no new column); `loadRunState` reads the stored call by the facilitator. The panel's end reasons were added in PR2b. Behind `ROOM_RUN_CONTROLS_REVIEWED`.)_ Implement the built-in `report_goal_met({ reason })` tool, offered only in the
      facilitator's closing slot, and record its call on the round. The run panel shows end
      reasons.
- [x] T027 [US3] _(Done: the owner's Q14 comment review on #175 (2026-11-22) passed with no findings; recorded in `reviews/run-controls.md` and the gate turned on.)_ Ask the owner for the **Q14** review of the goal-met signal and the typing
      pause, and record the link.

## Phase 5: User Story 4 — run a room on a schedule (P2, PR5)

**Goal**: schedules target rooms; one run per time; the inbox shows it.
**Independent test**: quickstart V10.

- [x] T028 [US4] _(Done in PR5a: `tests/integration/room-runs-schedule.test.ts`.)_ Write `tests/integration/room-runs-schedule.test.ts`:
  - creating a room schedule with a goal and limits;
  - one run per occurrence when two ticks overlap (RN7, SC-006);
  - `skipped` with `room_busy` while a run or round is active;
  - the schedule pauses with `target_missing` when the room is deleted, and doesn't start
    while Rooms is off;
  - the scheduled run's status follows the room run;
  - the daily cap counts room runs.
- [x] T029 [US4] _(Server done in PR5a; the form in PR5b: the room page has the schedules panel, with Goal (1–1,000), run limits and no goal mode or pre-approvals; editing can change the limits. room targets in `schedules/service.ts` (goal = instructions, 1–1,000; recurring only; `room_run_limits`, migration 0019), the tick (pause `target_missing` / `rooms_off`, skip `room_busy`), `run.ts`'s room path, and `rooms/runs/schedule-sync.ts` keeping the scheduled run in step. **Changed:** three run reasons added (`stopped`, `rooms_off`, `too_few_members`) because a cancelled run needs one.)_ Extend `lib/server/schedules/service.ts` and the schedule form
      (`components/schedules-panel.tsx`) with the room target, and `tick.ts` and `run.ts` with
      the room path calling `startRun(startKind 'schedule')`. Keep the scheduled run's status
      in sync from `endRun` and `markAwaiting`. Passes T028.
- [x] T030 [US4] _(Done in PR5a: room runs deliver named by their room with a room link; the inbox links to the room. 012's delivery test has a room case.)_ Webhooks and the inbox: room runs deliver as persona runs do, with a room
      link instead of a chat link. Extend the 012 delivery test.

## Phase 6: User Story 5 — run history (P3, PR6)

- [x] T031 [US5] _(Done in PR6a: `tests/integration/room-runs-history.test.ts` (two runs ending differently, newest first, paging, round marks scoped to the owner) and the history checks in `room-runs.spec.ts`.)_ Write the history assertions: goal, start kind, time, rounds and end reason;
      each run links to its rounds and draft. Integration and e2e.
- [x] T032 [US5] _(Done in PR6a: "Past runs" in the run panel (goal, started by you or on a schedule, time, rounds, end reason; "See its rounds" and "See its outcome" links; "Show older runs"). Each run round's first message in the room history is labelled "Room run: <goal> · round N of M" with an anchor; outcome drafts and revisions have anchors.)_ Build the run history list in the run panel, and mark a run's rounds in the
      room history.

## Phase 7: Polish and cross-cutting (PR6)

- [x] T033 _(Done in PR6b, in `tests/integration/room-run-edges.test.ts` ("a whole run changes nothing outside the room") rather than a separate snapshot file: personas, knowledge, tool sources, tools, schedules and accepted memories are unchanged, and the members' memory proposals stay proposed.)_ Write `tests/integration/room-runs-snapshot.test.ts` (RN8, FR-020): a full run with
      members proposing memory changes leaves memories, personas, knowledge, tools and schedules
      unchanged, and the proposals stay proposals.
- [x] T034 _(Done in PR6b, in `tests/integration/room-run-edges.test.ts`. **Fixed:** turning Rooms off didn't end a run (FR-022); `nextStep` now ends it as `rooms_off` (a `roomsOn` field in the run state). The mock model fails a turn for a persona named with `MOCK_FAIL_TURN` (tests only).)_ Write edge-case tests:
  - a member's model failing during a run;
  - every turn in a round failing (`failed`);
  - a member deleted mid-run (`too_few_members`);
  - Rooms turned off mid-run (`rooms_off`);
  - a draft that replaces an open draft.
- [x] T035 _(Done in PR6c: the Room runs (003) section in `specs/009-security-hardening/threat-model.md`, linking the owner's Q14 reviews; the row pin is 116.)_ Add rows RN1–RN8 to `specs/009-security-hardening/threat-model.md` and raise the
      row-count pin by 8.
- [x] T036 _(Done in PR6c: logged in `specs/009-security-hardening/reviews/removal-checks.md`; every file restored byte for byte (SHA-256). RN4's first choice of control was reached too late in the test and was replaced by the round accounting's condition.)_ Run a removal check for each of RN1–RN8 and log it.
- [x] T037 _(Done in PR6c: README Rooms section (room runs and room schedules) and `docs/deploy.md` (the engine section covers room runs; no new setting).)_ [P] Write the docs: README Rooms section (runs), and `docs/deploy.md` for any engine
      settings that 007 introduces.
- [x] T038 _(Done in PR6c, recorded in `quickstart.md` from the automated checks: V1–V5 and V7–V10 covered; V6, V11 and V12 each have a manual part left for a live check.)_ Run quickstart V1–V12 and record the results in `quickstart.md`.
- [x] T039 _(Done 2026-11-22: roadmap 1.27.0 records 003 implemented, with Q23 added. The debrief and verify-readiness follow.)_ Update the roadmap via `/speckit.roadmap.write` (003 → in-progress at PR1, →
      implemented at the end). Then run `/speckit.roadmap.debrief` and
      `/speckit.spec-status.verify-readiness 003`.

---

## Dependencies and execution order

- **007 PR2 → everything.**
- PR1 (T001–T006) → PR2 (US1) → PR3 (US2) → PR4 (US3). PR5 (US4) needs PR3, because
  scheduled runs pause for approvals. PR6 comes last.
- Within a phase: tests → implementation → UI → e2e.

## Parallel opportunities

- T002 with T001; T005 with T004.
- T007 with T008–T010 (different files).
- T019 with T018.
- T037 any time after PR4.

## Implementation strategy

- **MVP:** PR1 and PR2 (US1): a room can work on a goal and end in a draft.
- PR3 makes runs safe for tools; until it lands, the run start is refused when any member
  has a tool that needs approval.
- PR4–PR6 complete control, scheduling and history.
