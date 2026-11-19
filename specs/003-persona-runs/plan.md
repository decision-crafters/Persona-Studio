# Implementation Plan: Persona-to-persona runs (room runs)

**Branch**: `003-plan` | **Date**: 2026-11-19 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `specs/003-persona-runs/spec.md`

## Summary

A **room run** lets a room (002) work on a goal without the owner. The run executes
**rounds**: the first is independent, and later ones are discuss rounds where members see the
earlier rounds. The room's facilitator, if it has one, opens and closes each round. A run
ends on a limit, on a facilitator's goal-met report, when the owner stops it, or when an
approval deadline passes. When it ends on goal met or a limit, it drafts a 002 outcome.

Any tool call that needs approval pauses the **whole run**, with a deadline, in the 012 Runs
inbox and in the room. Typing in the room pauses the run. A schedule (012) can target a room.

Technical approach: a run is a durable workflow on **007's shared run engine**
(`lib/server/runs/`, Vercel Workflow SDK on the Postgres World; roadmap C-10). Spike results
apply (`specs/007-research-runs/spike.md`):

- models are passed as a serializable **model reference**, never a provider instance, so no
  key reaches the event log;
- there is one aligned copy of `ai`.

Each member turn is one **step** that calls 002's persona turn core on the server. Tools that
need approval suspend the workflow on a **hook** raced against a durable **sleep** to the
deadline. Room state stays in the 002 tables. A new `room_runs` table holds the run, and
`room_rounds` gains the run it belongs to.

**Implementation waits for 007's engine** (007 PR2: dependencies, `withWorkflow`, the
Vitest `workflow` project and `lib/server/runs/` basics). This plan and its tasks come first,
as the owner decided (roadmap 1.22.0).

## Technical Context

**Language/Version**: TypeScript 5.7 (strict), Node.js 24.

**Primary Dependencies**:

- **From 007:** `workflow`, `@ai-sdk/workflow` and `@workflow/world-postgres`, owner-approved
  at 007 T001 and T003. 003 adds nothing of its own.
- **Already in the repo:** AI SDK 7, `@ai-sdk/mcp`, `drizzle-orm`.

**Storage**: Neon Postgres or PGlite. The migration `00xx_room_runs` adds:

- a new `room_runs` table;
- `rooms.active_run_id`;
- `room_rounds.run_id` and `room_rounds.run_position`;
- on `scheduled_runs`: `room_id` added, and `persona_id` made nullable for room targets
  (check constraint);
- `persona_schedules` keeps its reserved `room_id`, which now gets a foreign key with
  `on delete set null`.

See [data-model.md](./data-model.md).

**Testing**:

- **Vitest unit:** run limits, end reasons, the next-round plan, typing windows.
- **Integration on PGlite:** run service, repos, scoping, the schedule claim, the mock model
  scripted per persona.
- **`@workflow/vitest` workflow tests:** a full run, approval pause, deadline, restart,
  stop, a planted instruction.
- **Playwright e2e with axe.**

The 002 rooms suites and 012 schedules suites guard the reuse.

**Target Platform**: Vercel (Node runtime, Fluid Compute) and self-hosted Node 24.

**Project Type**: a single Next.js web application.

**Performance Goals**: a 3-round, 2-member run on the mock model finishes in under 30 s in
tests. A round's member turns in the independent first round run concurrently, as in 002.
Progress appears in the room within about 2 s of a turn finishing.

**Constraints**:

- No run state in process memory (VII). Workflow state lives in the World; room state stays
  in the 002 tables.
- Limits are enforced on the server before every turn: rounds, wall time, tokens.
- Only one active run or round per room.
- No provider instance or secret enters workflow arguments or the event log (spike check 1c).
- A model never decides who speaks.

**Scale/Scope**: one owner; a few runs a day per room; at most 20 rounds × 5 members.

## Constitution Check

_GATE: checked before Phase 0 research, and again after the Phase 1 design._

| Principle                   | How the plan complies                                                                                                                                                                   |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Self-hostable            | The engine's Postgres World runs on the app's own Postgres; Local World in dev and tests (007).                                                                                         |
| II. Solo-first, add-ons off | Runs need Rooms on, which is off by default. No business add-on.                                                                                                                        |
| III. Grounded by default    | Each member turn is a 002 room turn, with its own retrieval and citations.                                                                                                              |
| IV. User control            | Approvals pause the whole run (FR-007). Typing pauses it (FR-010). Owner stop (FR-012). Proposals wait as proposals (FR-020). Changes to approval behaviour get the owner's Q14 review. |
| V. Privacy boundary         | Only synthetic fixtures in the repo; owner content stays in the owner's database.                                                                                                       |
| VI. Provider-agnostic       | Models resolve through `getChatModel()` inside the model step through the model reference.                                                                                              |
| VII. Serverless, durable    | A durable workflow with idempotent steps; limits on the server; stable room URL.                                                                                                        |
| VIII. Accessible            | Run controls and status use the 002 patterns; e2e with axe and a keyboard pass (SC-007).                                                                                                |
| IX. Test first              | Each story's tests come first, with workflow tests for pause, restart and stop, and threat rows with removal checks.                                                                    |

Re-check after Phase 1: no violations. The only new mechanism is the engine itself, which
007 owns and tests.

## Threat rows (added to `specs/009-security-hardening/threat-model.md`)

| ID  | Risk                                                                      | Control                                                                                                                                           | Test                               |
| --- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| RN1 | A turn runs while an approval is pending, or a call runs without approval | The workflow awaits the hook before any further step. A pre-approval for runs covers read-only tools only (012 rules).                            | workflow: pause, decline, deadline |
| RN2 | Reply content steers the run (ends, extends or skips rounds)              | Only the server plan decides rounds. The goal-met tool exists only in the facilitator's closing turn. Other replies are untrusted data (002 RM1). | workflow: planted instruction      |
| RN3 | Limits exceeded                                                           | A limits check before each step: rounds, wall time, tokens summed from message usage                                                              | unit and workflow                  |
| RN4 | A turn, tool call or draft is repeated after a restart                    | Steps keyed by run, round and slot. Claims as conditional updates (002 slot claim). Draft keyed by run.                                           | workflow: forced restart           |
| RN5 | Another owner reads or controls a run                                     | Owner-scoped repos and actions; route sweep                                                                                                       | integration: scoping               |
| RN6 | A secret in the workflow event log                                        | Model reference only; MCP clients opened inside steps; an event-log grep test                                                                     | workflow: event-log scan           |
| RN7 | A scheduled room run starts twice                                         | 012's occurrence unique index, plus `rooms.active_run_id` set by a conditional update                                                             | integration: schedule claim        |
| RN8 | A run changes memory, personas, knowledge, tools or schedules             | The run only writes room tables and messages; proposals stay proposals                                                                            | integration: snapshot              |

## Project Structure

### Documentation (this feature)

```text
specs/003-persona-runs/
├── spec.md
├── plan.md              # this file
├── research.md          # Phase 0: R1–R9
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1: V1–V12
├── contracts/
│   ├── server-actions.md
│   └── run-workflow.md
└── checklists/requirements.md
```

### Source Code (repository root)

```text
lib/server/runs/                      # 007's engine (model reference, World config, stream helpers)
lib/server/rooms/runs/
├── plan.ts                           # pure: next round, speakers, end checks (limits, members)
├── limits.ts                         # pure: defaults, bounds, budget arithmetic
├── workflow.ts                       # "use workflow": roomRunWorkflow(runId)
├── steps.ts                          # "use step": memberTurn, loadState, finishRun, draftOutcome
├── approvals.ts                      # hook token per pending call; decide → resume
├── typing.ts                         # typing window (room_runs.typing_until)
└── service.ts                        # startRun, stopRun, listRuns, owner input (zod, owner-scoped)
lib/server/repos/room-runs.ts         # owner-scoped repo
lib/server/actions/room-runs.ts       # thin actions in withOwner
lib/server/schedules/tick.ts          # + room targets: claim → startRun(startKind 'schedule')
app/api/rooms/[roomId]/runs/[runId]/stream/route.ts   # progress (engine stream helper)
components/rooms/run-panel.tsx        # start dialog, status, limits used, stop, history
components/runs/…                     # Runs inbox: room runs, with a room link
tests/unit/room-run-{plan,limits}.test.ts
tests/integration/room-runs-{service,scoping,schedule,snapshot}.test.ts
tests/workflow/room-run.test.ts       # full run, pause, deadline, decline, restart, stop, planted text, event log
tests/e2e/room-runs.spec.ts
```

**Structure Decision**: same conventions as 002 and 012. The room-run kind lives next to the
room code (`lib/server/rooms/runs/`) and depends on `lib/server/runs/` (007). 007 owns the
engine; 003 owns only the room-run workflow.

## Suggested PR slices

| PR  | Content                                                                                        | Gate                                                            |
| --- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| PR0 | Waits for 007 PR2 (engine foundation)                                                          | 007                                                             |
| PR1 | Migration, repos, scoping tests, pure plan and limits with unit tests                          | normal                                                          |
| PR2 | US1: workflow, member-turn step, run service, start and stop, the room run panel, draft on end | normal                                                          |
| PR3 | US2: approval pause, hook and deadline, Runs inbox and room cards                              | **owner Q14 review** (approval behaviour)                       |
| PR4 | US3: typing pause, owner input mid-run, limits UX, goal-met tool for the facilitator           | **owner Q14 review** (the goal-met tool changes how a run ends) |
| PR5 | US4: schedules targeting rooms (tick, claim, inbox)                                            | normal                                                          |
| PR6 | US5: run history; threat rows RN1–RN8 with removal checks; docs; e2e polish; quickstart        | normal                                                          |

## Complexity Tracking

No new dependency beyond 007's engine. One new table (`room_runs`) and four new columns. A
workflow per run is the constitution's named mechanism (VII), so it needs no justification
here.
