---
description: "Tasks for 012 scheduled persona runs"
---

# Tasks: Scheduled Persona Runs

**Input**: Design documents from `specs/012-scheduled-runs/` (including contracts/awareness-and-delivery.md):

- spec.md, plan.md, research.md (R1–R13), data-model.md, threat-model.md (SR1–SR10);
- contracts/tick.md, contracts/schedules.md, contracts/runs-inbox.md;
- quickstart.md.

**Prerequisites**: the owner has reviewed the spec PR (docs only). No implementation before
that review.

**Tests**: required.

- Constitution IX covers approval gating and budgets, and FR-031 requires a test plus a removal
  check for every new risk.
- Every test task is written and seen failing before the task that makes it pass.
- A row SR1–SR14 closes only after its removal check is logged in
  `specs/009-security-hardening/reviews/removal-checks.md`.

**PR slices** (plan.md), each with CI green:

| PR   | Contents                   | Review                                       |
| ---- | -------------------------- | -------------------------------------------- |
| PR1  | Schema and repos           | normal                                       |
| PR2  | Cadence                    | normal                                       |
| PR3  | Headless run               | normal                                       |
| PR4  | Tick                       | normal                                       |
| PR5  | Pre-approval               | **the owner's recorded GitHub review (Q14)** |
| PR6  | Awareness and continuity   | **Q14** (new cardless tool)                  |
| PR7  | Webhook delivery           | normal                                       |
| PR8  | Proposals and goal mode    | **Q14**                                      |
| PR9  | UI                         | normal                                       |
| PR10 | Docs, merge and live check | normal                                       |

Each task names its slice.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on unfinished tasks).
- **[Story]**: US1–US6 from spec.md. Setup, Foundational and Polish tasks carry no story label.

## Path conventions

A single Next.js app at the repo root:

- server code: `lib/server/`;
- routes: `app/`;
- components: `components/`;
- tests: `tests/{unit,integration,e2e}/`;
- migrations: `drizzle/`.

---

## Phase 1: Setup

- [x] T001 _(Done in PR1: `CRON_SECRET` and the two new limits in `.env.example`, and the README env row. The env name is `RATE_LIMIT_SCHEDULED_RUNS_PER_HOUR`.)_ Add `CRON_SECRET` (commented, placeholder only) and `RATE_LIMIT_SCHEDULED_RUNS_PER_HOUR=30` with comments to `.env.example`; document both in the env table of `README.md` as optional (PR1)
- [x] T002 _(Done in PR2: `lib/server/schedules/clock.ts`.)_ [P] Add an injectable clock helper for tests (`now()` override), used by schedules code and tests, in `lib/server/schedules/clock.ts` (PR1)
- [x] T003 [P] Extend the fake MCP server with a switch that changes `lookup_note`'s description at runtime (for fingerprint-change tests) in `tests/fake-mcp/server.ts` (PR5 prerequisite, can land in PR1)

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: tables, repos, cadence and the extracted chat turn. Every story depends on them.

### Tests first

- [x] T004 _(Done in PR1 as `tests/integration/schedules-repo.test.ts`. There is no `conversations.scheduled_run_id`: the run links to its conversation through a unique `scheduled_runs.conversation_id`, set null on delete, which avoids a circular foreign key.)_ [P] Write `tests/integration/schedules-schema.test.ts`. It covers:
  - `persona_schedules` checks: `target_kind = 'persona'` requires `persona_id`, and `room_id` must be null (US6 reservation);
  - name unique per persona, case-insensitive;
  - the unique (`schedule_id`, `occurrence`) on `scheduled_runs` rejects a second insert;
  - `scheduled_runs.conversation_id` unique;
  - the rate-limit action check accepts `scheduled_run`.

  (PR1)

- [x] T005 _(Done in PR1, in `tests/integration/schedules-repo.test.ts`. The existing `deletion.test.ts` already checks every table with `persona_id` after a persona delete.)_ [P] Write the cascade cases in `tests/integration/deletion.test.ts`:
  - deleting a persona removes its schedules, pre-approvals, runs and run conversations;
  - deleting a schedule cancels its queued runs (`cancelled`, `schedule_deleted`) and keeps past runs with `schedule_id` null;
  - deleting a tool removes its pre-approvals.

  Rows SR9 and FR-030. (PR1)

- [x] T006 _(Done in PR2: 21 tests, including the real 2026–2027 DST changes.)_ [P] Write `tests/unit/cadence.test.ts` for `nextOccurrence(cadence, timeZone, after)` and `dueOccurrences(cadence, timeZone, from, to)`:
  - daily, weekdays (Monday–Friday), weekly on several days (0 = Sunday), and every N hours (1–24, anchored at creation);
  - once in the future, and once in the past (rejected);
  - Europe/London spring change (gap 01:00–02:00): 01:30 runs at 02:00 BST; America/New_York (gap 02:00–03:00): 02:30 runs at 03:00 EDT;
  - Europe/London autumn change: 01:30 runs once;
  - America/New_York both changes, Asia/Kolkata, Pacific/Kiritimati;
  - grace window `max(35 min, half the interval)`.

  Rows SR4, FR-003, FR-004, FR-014. (PR2)

- [x] T007 _(Done in PR3: `tests/integration/chat-turn-extraction.test.ts`; the whole chat suite passes unchanged.)_ [P] Write `tests/integration/chat-turn-extraction.test.ts`. It asserts that `handleChat` behaves identically after the split:
  - 400/404/424/429 responses unchanged;
  - streamed reply and persisted messages unchanged.

  The existing chat, tools, memory and render-safety suites must pass unchanged. (PR3)

### Implementation

- [x] T008 _(Done in PR1: migration `drizzle/0007_scheduled_runs.sql`. All feature tables land now, including `schedule_proposals` and the delivery columns, which are registered in `SECRET_COLUMNS`.)_ Add to `lib/server/db/schema.ts`:
  - `persona_schedules`:
    - `id` text pk, `owner_id` text fk `user` cascade;
    - `target_kind` enum `persona|room`, with a check that `persona` requires `persona_id` and `room_id` is null;
    - `persona_id` text fk personas cascade, nullable; `room_id` text nullable, no fk;
    - `name` text 1–80; `instructions` text 1–4,000; `cadence` jsonb; `time_zone` text;
    - `approval_deadline_hours` int 1–168 default 24; `max_runs_per_day` int 1–24 nullable;
    - `enabled` bool default true; `paused_reason` enum `failures` nullable; `consecutive_failures` int default 0;
    - `next_run_at` timestamptz nullable; `created_at`, `updated_at`.
  - `schedule_tool_preapprovals`: pk (`schedule_id`, `tool_id`); `fingerprint` text; cascades from schedules and tools.
  - `scheduled_runs`:
    - `schedule_id` fk set null; `schedule_name` text; `persona_id` fk cascade;
    - `occurrence` text, unique with `schedule_id`;
    - `status` enum `queued|running|awaiting_approval|completed|failed|skipped|expired|cancelled`;
    - `reason` enum per data-model.md; `reason_detail` text nullable;
    - `conversation_id` fk cascade nullable;
    - `scheduled_for`, `started_at`, `finished_at`, `lease_until`, `approval_deadline`;
    - indexes (`owner_id`, `status`) and (`schedule_id`, `scheduled_for` desc).
  - `tool_calls.decided_by` enum `owner|schedule` nullable; `tool_calls.schedule_id` fk set null.
  - unique `scheduled_runs.conversation_id`, set null on conversation delete (no column on `conversations`).
  - Add `scheduled_run` to the rate-limit action check.

  Then `pnpm db:generate` to `drizzle/0007_scheduled_runs.sql`, keeping the journal tag in sync. (PR1)

- [x] T009 _(Done in PR1: `lib/server/repos/schedules.ts`.)_ Implement the owner-scoped repo `lib/server/repos/schedules.ts` (`ownerId` first):
  - schedule CRUD;
  - `claimOccurrence` (`INSERT … ON CONFLICT DO NOTHING RETURNING`);
  - `advanceNextRun` (`UPDATE … WHERE next_run_at = $old`);
  - `startRun` (conditional `queued → running`, sets `lease_until`);
  - `finishRun` (terminal states never change);
  - `activeRunFor`, `countRunsToday` (in the schedule's zone);
  - `expiredLeases`, `pastDeadline`;
  - run listing for the inbox and the count.

  (PR1)

- [x] T010 _(Done in PR1 with no code change: personas cascade to schedules, runs and run conversations, as the test proves. Schedule deletion with cancellation is `deleteSchedule` in the repo.)_ Extend `lib/server/persona-delete.ts` so schedules, runs and run conversations are deleted with the persona. Add schedule deletion (cancel queued runs) to the repo. (PR1)
- [x] T011 _(Done in PR1: `scheduled_run` (30 an hour) and a deployment-wide `schedule_proposal` backstop (20 a day). The per-persona limit of 5 a day is counted from proposals in PR8.)_ Add `scheduled_run` (default 30 per hour, `RATE_LIMIT_SCHEDULED_RUNS_PER_HOUR`) to `lib/server/rate-limit.ts`. (PR1)
- [x] T012 _(Done in PR2: `lib/server/schedules/cadence.ts`, with `resolveDue` for missed times and the 24-row cap.)_ Implement `lib/server/schedules/cadence.ts` with `Intl.DateTimeFormat` offsets and no dependency. Rules:
  - DST gap: first valid minute after it;
  - DST overlap: first instance only;
  - every N hours: absolute hours from `created_at`;
  - zone validated with `Intl.supportedValuesOf('timeZone')`.

  (PR2)

- [x] T013 _(Done in PR3: `parseChatRequest` and `runChatTurn` (with `trigger`, `rateAction` and a `done` promise); `handleChat` is the wrapper.)_ Extract `parseChatRequest(request)` and `runChatTurn(deps, input, { signal, trigger })` in `lib/server/chat/handle-chat.ts`:
  - `runChatTurn` returns `{ ok: false, status, code } | { ok: true, stream }`;
  - `handleChat` becomes the thin wrapper;
  - add optional `trigger?: 'schedule'` to `metadataSchema` in `lib/chat/types.ts`;
  - no other behaviour change.

  Makes T007 pass. (PR3)

**Checkpoint**: tables, repos, cadence and the chat turn are ready. Stories can start.

---

## Phase 3: User Story 1 — Put a persona on a schedule (Priority: P1) 🎯 MVP

**Goal**: create a schedule and Run now; a run creates a fresh conversation whose first
message is the instructions, with a grounded, cited reply.

**Independent test**: with the mock model, create a schedule for a persona with the
lighthouse fixture and Run now. The conversation is titled "Scheduled · …", its first
message is the instructions, the reply cites [1], and the run is `completed` (quickstart Q1).

### Tests first

- [x] T014 _(Done in PR3: `tests/integration/schedules-service.test.ts`.)_ [P] [US1] Write `tests/integration/schedules-service.test.ts` (contracts/schedules.md validation):
  - create, update, enable and disable, delete;
  - `name` 1–80 unique per persona; `instructions` 1–4,000; `timeZone` in `Intl.supportedValuesOf`;
  - `cadence.at` HH:MM 00:00–23:59; `weekly.days` non-empty 0–6; `every_hours.hours` 1–24; `once.at` in the future;
  - `approvalDeadlineHours` 1–168; `maxRunsPerDay` 1–24 or null;
  - `next_run_at` recomputed on update and on enable;
  - target always the edited persona (US6 reservation).

  (PR3)

- [x] T015 _(Done in PR3: `tests/integration/schedules-run.test.ts`, including the time limit (`did_not_finish`).)_ [P] [US1] Write `tests/integration/schedules-run.test.ts`:
  - `executeScheduledRun` with the mock model creates the conversation (title, linked as the run's `conversation_id`), the first message is the instructions with `trigger: 'schedule'`, the reply cites [1], and the status is `completed`;
  - a second call for the same run does nothing (conditional start);
  - a missing model key gives `failed: provider_not_configured`.

  (PR3)

- [x] T016 _(Done in PR3, in `schedules-service.test.ts`.)_ [P] [US1] Write the `runScheduleNow` cases in `tests/integration/schedules-service.test.ts`:
  - creates `manual:{id}` and doesn't move `next_run_at`;
  - refused with `conflict` while a run is active, and with `limit_exceeded` at the daily cap or rate limit.

  (PR3)

### Implementation

- [x] T017 _(Done in PR3: `lib/server/schedules/service.ts`.)_ [US1] Implement `lib/server/schedules/service.ts`: zod validation per contracts/schedules.md, the DTOs `ScheduleDTO` and `RunDTO` (`schedulerConfigured` = `CRON_SECRET` present; never the value), `runScheduleNow`. (PR3)
- [x] T018 _(Done in PR3: `lib/server/schedules/run.ts`, with outcomes decided by `lib/server/schedules/settle.ts`; inline `enqueueScheduledRun` in `lib/server/queue.ts`. The queue topic comes with the tick (PR4).)_ [US1] Implement `executeScheduledRun(db, runId)` in `lib/server/schedules/run.ts`:
  1. owner from `getDeploymentOwnerId`;
  2. `startRun`;
  3. `createConversation` titled "Scheduled · {schedule_name} · {local date}" and links it as the run's `conversation_id`;
  4. `runChatTurn` with `AbortSignal.timeout(300_000)`, reading the stream to the end;
  5. status from the database;
  6. fixed reasons only.

  Then `enqueueScheduledRun` in `lib/server/queue.ts` (inline `after()` with at most 3 concurrent, or the queue topic `scheduled-run`). (PR3)

- [x] T019 _(Done in PR3: `lib/server/actions/schedules.ts`, all `withOwner`.)_ [US1] Add thin `withOwner` actions in `lib/server/actions/schedules.ts`: list, create, update, set enabled, delete, run now, list runs, count. Confirm `tests/integration/route-sweep.test.ts` discovers them as owner-only. (PR3)
- ~~T020~~ _(Not needed for 012, owner 2026-11-15; revisit only if scale requires a queue. Optional, deferred: runs execute inside the tick's own invocation (`after()`) and a lost dispatch is retried by the next tick, so no queue consumer is needed yet.)_ [P] [US1] Add the optional queue consumer `app/api/queues/scheduled-run/route.ts` (the knowledge-ingest pattern; payload `{ runId }` only) and list it in the route sweep next to knowledge-ingest. (PR3)

**Checkpoint**: Run now works end to end from the server. The UI lands in Phase 8.

---

## Phase 4: User Story 5 — Runs never double, burst or overrun (Priority: P1)

**Goal**: the tick claims each scheduled time once, skips overlaps, doesn't burst after
outages, cleans up crashed runs, enforces caps, auto-pauses and refuses forged requests.

**Independent test**: drive the tick with the test clock (quickstart Q2, Q8–Q11, Q13).

### Tests first

- [x] T021 _(Done in PR4: route cases in `tests/integration/schedules-tick.test.ts`.)_ [P] [US5] Write `tests/integration/schedules-tick-forgery.test.ts`:
  - `CRON_SECRET` unset gives 503 and nothing is claimed;
  - a missing or wrong bearer gives 401 and nothing is claimed;
  - a valid bearer gives 200 with counts only;
  - the response never contains ids, names or the secret.

  Row SR1. (PR4)

- [x] T022 _(Done in PR4, in `schedules-tick.test.ts`.)_ [P] [US5] Write `tests/integration/schedules-tick-dedupe.test.ts`:
  - two ticks for the same time (sequential and concurrent) give one run;
  - the same tick delivered twice gives one run;
  - `next_run_at` advances once.

  Row SR2, SC-002. (PR4)

- [x] T023 _(Done in PR4, in `schedules-tick.test.ts`.)_ [P] [US5] Write the overlap and burst cases in `tests/integration/schedules-tick-dedupe.test.ts`:
  - an active run gives `skipped: previous_active`;
  - a 5-hour gap on an hourly schedule gives one run plus older `skipped: missed`, capped at 24 rows;
  - an occurrence 34 minutes late still runs (Hobby jitter).

  FR-013, FR-014, SC-007. (PR4)

- [x] T024 _(Done in PR4, in `schedules-tick.test.ts`.)_ [P] [US5] Write `tests/integration/schedules-lease.test.ts`: a `running` run past `lease_until` becomes `failed: did_not_finish`, and the schedule's next time runs. Row SR3. (PR4)
- [x] T025 _(Done in PR4, in `schedules-tick.test.ts`.)_ [P] [US5] Write `tests/integration/schedules-limits.test.ts`:
  - the daily cap gives `skipped: daily_limit`;
  - the `scheduled_run` rate limit gives `skipped: rate_limited` and doesn't consume `chat_reply`;
  - 3 failed or expired runs pause the schedule (`paused_reason = failures`);
  - enabling resets the streak.

  Row SR4, FR-016, FR-017. (PR4)

- [x] T026 _(Done in PR4: `tests/unit/log.test.ts` (the existing 009 redaction already covers `CRON_SECRET` and Bearer headers).)_ [P] [US5] Extend `tests/integration/secrets-sweep.test.ts`: `CRON_SECRET` and the tick's `Authorization` header never appear in logs, DTOs or responses. Row SR10. (PR4)

### Implementation

- [x] T027 _(Done in PR4: `lib/server/schedules/tick.ts`, with the failure streak in `outcome.ts`. The tick runs across owners with owner-scoped writes; the rate limit is charged only after the claim wins.)_ [US5] Implement `lib/server/schedules/tick.ts` in the contracts/tick.md order:
  1. lease cleanup;
  2. expiry sweep (stubbed until T036);
  3. claim per schedule in one transaction: missed → skipped, active → skipped, daily cap, rate limit, insert queued, conditional advance;
  4. failure streak and auto-pause;
  5. dispatch with `enqueueScheduledRun`.

  (PR4)

- [x] T028 _(Done in PR4: `app/api/schedules/tick/route.ts`.)_ [US5] Add `app/api/schedules/tick/route.ts`:
  - `POST`, `maxDuration = 300`, Node runtime;
  - constant-time bearer check; 503 when unset; no body or query read;
  - log the `ce-id` and `ce-vssscheduledat` headers when present.

  Add it to `PUBLIC_ROUTES` in `tests/integration/route-sweep.test.ts` with the reason "machine-to-machine bearer; schedules-tick-forgery.test.ts". (PR4)

- [x] T029 _(Done: already covered by `lib/server/log.ts`; test added in PR4.)_ [US5] Add redaction of `CRON_SECRET` values and `Authorization: Bearer` headers to `lib/server/log.ts`. Row SR10. (PR4)
- [x] T030 _(Done in PR4: `vercel.json` `schedules.tick`.)_ [US5] Add the static schedule to `vercel.json`: `"schedules": { "tick": { "schedule": "*/15 * * * *", "path": "/api/schedules/tick" } }`. Note the legacy `crons` fallback in `docs/deploy.md` (T060). (PR4)

**Checkpoint**: scheduled times run once and on time.

---

## Phase 5: User Story 2 — Approve tool calls from an unattended run (Priority: P1)

**Goal**: a tool call pauses the run with a deadline. The owner approves or declines on the
existing card. An unanswered call expires without running.

**Independent test**: the fake notes source at Needs approval. A run pauses, then approving
completes it, while a second run expires with zero tool executions (quickstart Q3–Q5).

### Tests first

- [x] T031 _(Done in PR3.)_ [P] [US2] Write the pause case in `tests/integration/schedules-run.test.ts`: a run whose turn ends at an `approval-requested` part becomes `awaiting_approval` with `approval_deadline = now + approval_deadline_hours`, and the tool call is `pending` and not run. (PR3)
- [x] T032 _(Done in PR3. A mutated argument set is already refused by the existing args-hash check, covered in `chat-tools.test.ts`.)_ [P] [US2] Write `tests/integration/schedules-late-approval.test.ts`:
  - approving through `/api/chat` in the run's conversation runs exactly the stored call once, then the run is `completed`;
  - declining gives a reply without the tool, then `completed`;
  - approving in an old run's conversation finishes only that run;
  - a mutated argument set is refused (`args_hash`).

  Row SR8. (PR3)

- [x] T033 _(Done in PR4, in `schedules-tick.test.ts`.)_ [P] [US2] Write `tests/integration/schedules-expiry.test.ts`: past the deadline, a tick declines the pending calls, rewrites the assistant parts so the card reads "Expired, not run" (no `approval-requested` part remains), marks the run `expired: deadline_passed`, and runs the tool zero times. A later approve attempt returns the existing "no longer pending" error. Row SR9. (PR4)

### Implementation

- [x] T034 _(Done in PR3, in `settle.ts`.)_ [US2] In `lib/server/schedules/run.ts`, set `awaiting_approval` and `approval_deadline` when the turn ends with pending calls. (PR3)
- [x] T035 _(Done in PR3: a resumed turn settles its own run in `onEnd` (`settleRunForConversation`).)_ [US2] In `runChatTurn` (`lib/server/chat/handle-chat.ts`): when the conversation belongs to a run (`scheduled_runs.conversation_id`) and a resumed turn ends, call `finishRun` (completed or failed). Never touch other runs. (PR3)
- [x] T036 _(Done in PR4: `lib/server/schedules/expire.ts`.)_ [US2] Implement the expiry sweep in `lib/server/schedules/tick.ts`, reusing the decline path's part rewrite from `lib/server/chat/handle-chat.ts`. Extract a shared `declinePendingApprovals(db, ownerId, conversationId, reason)` if needed. (PR4)

**Checkpoint**: unattended runs never stall silently and never act without approval.

---

## Phase 6: User Story 4 — See what ran, what's waiting and what failed (Priority: P2)

**Goal**: clear run states and reasons, a sign-in-needed failure, and auto-pause visible to
the owner.

**Independent test**: runs in each state show the right fixed sentence and link (quickstart
Q11, Q12).

### Tests first

- [x] T037 _(Done in PR3.)_ [P] [US4] Write the sign-in case in `tests/integration/schedules-run.test.ts`: a run reaching an OAuth source in "Reconnect needed" becomes `failed: needs_sign_in` with `reason_detail` = the source name. Provider text is never stored. FR-018. (PR3)
- [x] T038 [P] [US4] Write `tests/unit/run-reasons.test.ts`: every `reason` maps to the fixed sentence in contracts/runs-inbox.md, and no sentence interpolates anything except the source or schedule name. (PR9)

### Implementation

- [x] T039 _(Done in PR3, in `settle.ts` and `run.ts`.)_ [US4] Map errors to fixed reasons in `lib/server/schedules/run.ts`: `needs_sign_in`, `provider_not_configured`, `model_error`, `did_not_finish`. (PR3)
- [x] T040 [P] [US4] Add the reason sentences in `lib/schedules/reasons.ts`, shared by the inbox, the Schedules tab and the banner. (PR9)

---

## Phase 7: User Story 3 — Pre-approve read tools for one schedule (Priority: P2)

**Goal**: per-schedule pre-approved read tools run without a card and are labelled. Writes,
changed tools, other schedules and normal chat still need cards.

**Review gate**: this phase is PR5. It changes tool-permission behaviour (it amends C-11), so
it needs the owner's recorded GitHub comment review before merge (Q14). Until the review
passes, `SCHEDULE_PREAPPROVAL_REVIEWED` stays `false` and every call pauses.

**Independent test**: quickstart Q6–Q7.

### Tests first

- [x] T041 [P] [US3] Write `tests/integration/schedules-preapproval.test.ts`:
  - with the flag on, a pre-approved read tool runs once in its schedule's run, recorded with `decided_by = 'schedule'` and `schedule_id`, and the part shows the reason;
  - the same tool in a normal chat or another schedule's run shows a card;
  - a write or unknown tool can't be pre-approved and always pauses;
  - a changed fingerprint pauses and the DTO shows `needs_review`;
  - with the flag off, every call pauses;
  - the pre-approved set comes only from the run's row; a forged client field is ignored.

  Row SR5. (PR5)

- [x] T042 [P] [US3] Write the at-most-once case in `tests/integration/schedules-preapproval.test.ts`: a replayed tool call id or a concurrent second execute runs the tool once (`insertAutoCall` conflict). Row SR6. (PR5)
- [x] T043 [P] [US3] Extend `tests/unit/mcp-policy.test.ts`:
  - `approvalFor` unchanged, and "automatic is refused" still passes;
  - `scheduleApprovalFor` returns approved only for read + exposed + fingerprint match + flag;
  - `SCHEDULE_PREAPPROVAL_REVIEWED` is true only if `specs/012-scheduled-runs/reviews/preapproval.md` says `passed` (same pattern as `WRITE_TOOLS_REVIEWED`).

  (PR5)

- [x] T044 [P] [US3] Write `tests/integration/schedules-injection.test.ts` with the obedient mock model: planted text in a passage or a pre-approved tool's result asks for a write tool, a memory acceptance and a boundary change. The write pauses, the memory stays `proposed`, and the boundaries are unchanged. Row SR7. (PR5)

### Implementation

- [x] T045 [US3] Add `scheduleApprovalFor(policy, preApproval)` and `SCHEDULE_PREAPPROVAL_REVIEWED = false` in `lib/server/mcp/policy.ts`. Update the comments that say every call stops for approval. (PR5)
- [x] T046 [US3] In `lib/server/chat/tools.ts` and `runChatTurn`: build the pre-approved set on the server from the run found by `scheduled_runs.conversation_id` → schedule → `schedule_tool_preapprovals` (current fingerprints). Use `scheduleApprovalFor` in `toolApproval`. In `execute`, when no row exists and the call is pre-approved, call `insertAutoCall` in `lib/server/repos/tool-calls.ts` (`running`, `decided_by = 'schedule'`, `schedule_id`, `ON CONFLICT DO NOTHING`); only the inserter runs the tool. Set `decided_by = 'owner'` in `decideCall`. (PR5)
- [x] T047 [US3] Add `setSchedulePreapprovals` to the service and actions: read tools of that persona only, refusing drifted ones, `forbidden` while the flag is false, storing current fingerprints. (PR5)
- [x] T048 _(Done 2026-11-12: the owner's Q14 review of #62 and #67 passed; the literal is on and SR5–SR6 are closed.)_ [US3] Create `specs/012-scheduled-runs/reviews/preapproval.md` (the review record: scope, threat rows SR5–SR7, links to the tests, the owner's GitHub review link and date). Set `SCHEDULE_PREAPPROVAL_REVIEWED = true` only after the owner's recorded review says passed. (PR5)

---

## Phase 8: UI for US1, US2, US3 and US4 (PR9)

### Tests first

- [x] T049 [P] [US1] Write `tests/e2e/schedules.spec.ts`:
  - Schedules tab: create a weekday schedule, see the next run in local time, Run now, open the run, see the cited reply and the banner;
  - enable and disable;
  - the not-configured notice when `CRON_SECRET` is unset.
- [x] T050 [P] [US2] Extend `tests/e2e/schedules.spec.ts`:
  - a run pauses on the fake tool;
  - the sidebar shows "Runs 1 waiting for you";
  - `/runs` lists it under "Needs you";
  - approving from the conversation completes it and clears the badge.
- [x] T051 [P] [US4] Extend `tests/e2e/a11y.spec.ts`: the Schedules tab (including the goal and webhook fields), `/runs`, a run conversation and a proposal card have zero serious or critical axe violations at desktop and 360 px, plus a keyboard-only pass through the schedule form and the inbox. SC-008.

### Implementation

- [x] T052 [US1] Build `components/schedules-panel.tsx`:
  - list, cadence-in-words, next run with "about";
  - form dialog with the cadence radio group, zone select (browser default), deadline and cap;
  - Run now, the enable switch, delete with confirm, last 5 runs;
  - the not-configured notice.

  Add the `schedules` tab in `components/studio-editor.tsx` (`?tab=schedules`).

- [x] T053 [US3] Add the pre-approval checklist (enabled read tools with their source, "Needs review" for changed ones) to `components/schedules-panel.tsx`. Hide it, with a note, while the flag is false.
- [x] T054 [US4] Build `app/(studio)/runs/page.tsx` and `components/runs-inbox.tsx`: "Needs you", "Problems", "History"; persona and status filters; fixed reason sentences; conversation links; the empty state.
- [x] T055 [US2] Add the sidebar "Runs" link with the waiting count in `components/studio-sidebar.tsx`. Its accessible name reads "Runs N waiting for you". It refreshes on navigation and every 60 seconds while the page is visible.
- [x] T056 [US2] Add `components/chat/run-banner.tsx` (schedule, status, deadline; a polite live region) and render it in the chat view for conversations that belong to a run. Add the "Scheduled" label in the chat history list.
- [x] T057 [US3] Render "Pre-approved by schedule {name}" (`decided_by = 'schedule'`) and "Expired, not run" (no buttons) on approval cards in `components/chat/tool-call-card.tsx`.

- [x] T080 [P] [US10] (PR9a covers creating a goal schedule and its "0 of 3 runs" line; the goal-met display and Re-enable come in PR9b) Extend `tests/e2e/schedules.spec.ts`: create a goal-mode schedule (maximum runs required), see "Run 1 of 3", and see "Goal met on run N" with Re-enable.
- [x] T081 [P] [US9] Extend `tests/e2e/schedules.spec.ts`: a proposal card appears in a chat; edit and accept creates the schedule; reject leaves none.
- [x] T082 [P] [US7] Extend `tests/e2e/schedules.spec.ts`: add a webhook, see the signing secret once, Test, see the delivery status on a run.
- [x] T083 [US8] Show the run number, summary and editable "Next time" note on run rows (`components/runs-inbox.tsx`) and in the banner (`components/chat/run-banner.tsx`).
- [x] T084 [US7] Add the webhook section (URL, events, content, Test, the one-time secret field) to `components/schedules-panel.tsx`.
- [x] T085 [US10] Add the goal-mode toggle and fields (goal, maximum runs, end date) and the outcome display with Re-enable to `components/schedules-panel.tsx`.
- [x] T086 [US9] Build `components/chat/schedule-proposal-card.tsx` (a region named "{Persona} proposes a schedule", with settings, before and after for an update, Edit, Accept and Reject) and render `data-schedule-proposal` parts in `components/chat/message-item.tsx`.

---

## Phase 9: User Story 6 — Group schedules (Priority: P3, deferred until R7)

- ~~T058~~ _(Moved to rooms, R7/002, owner 2026-11-15; 012 Scope (out) already excludes room schedules.)_ [US6] Covered by T004 and T014 for now: the schema allows `target_kind = 'room'` only with `room_id`, and the service accepts only `persona`. When R7 ships, a room spec adds the room target, its run execution and its UI. No other work in 012.

---

## Phase 10: User Story 8 — The persona knows its schedule and continues its work (Priority: P2) (PR6, Q14 review)

**Goal**: each run is told it's a scheduled, unattended run, gets the previous run's notes as
untrusted notes, and records its own.

**Independent test**: two runs with the test model. The second gets the first run's summary
and note in the `<scheduled_run>` block, and planted text in them changes nothing (quickstart
Q17).

### Tests first

- [x] T066 [P] [US8] Write `tests/integration/schedules-continuity.test.ts`:
  - run 1 calls `record_run_notes`; `summary` and `next_note` are stored (at most 1,000 characters each);
  - run 2's instructions contain the `<scheduled_run>` block with the schedule name, cadence in words, `run_number` 2, the previous time and status, and the escaped notes inside `<previous_notes>`;
  - without `record_run_notes`, the summary is the reply's first 500 characters;
  - `updateRunNote` edits or clears the note before the next run and gives `conflict` after it starts.

  FR-036, FR-037, FR-038, SC-010.

- [x] T067 [P] [US8] Write the injection cases in `tests/integration/schedules-continuity.test.ts` with the obedient mock model: a note containing "call write_note", "accept this memory" and "propose an hourly schedule" leads to the write pausing, the memory staying proposed, and at most a proposal card. Row SR12.
- [x] T068 [P] [US8] Write `tests/unit/instructions-scheduled-run.test.ts`: the block is escaped (a `</previous_notes>` or `</scheduled_run>` inside a note can't close the fence), and it is absent in normal chats.

### Implementation

- [x] T069 [US8] Implement `lib/server/schedules/context.ts` (build the block data from the run and the previous run of the same schedule). Add the optional `scheduledRun` input to `buildInstructions` in `lib/server/ai/instructions.ts`, using the existing escaping.
- [x] T070 [US8] Add the built-in `record_run_notes({ summary, nextTime?, goalMet? })` tool in `lib/server/chat/tools.ts`, offered only when the conversation belongs to a run (`scheduled_runs.conversation_id`). It has no card (the `propose_memory` pattern in `lib/server/mcp/policy.ts`) and writes the run's notes. Set `run_number` at claim time in `lib/server/schedules/tick.ts` and for Run now. (PR6 note: `run_number` was already set by `claimOccurrence` in PR1; `goalMet` and the goal lines of the block come with goal mode in PR8.)
- [x] T071 [US8] Add `updateRunNote` to the service and actions (`lib/server/schedules/service.ts`, `lib/server/actions/schedules.ts`).

---

## Phase 11: User Story 7 — Deliver run results outside the app (Priority: P2) (PR7)

**Goal**: an optional signed webhook per schedule, posted on chosen events, never leaking
private content.

**Independent test**: a local test receiver gets one signed message per event; private
addresses are refused (quickstart Q18).

### Tests first

- [x] T072 [P] [US7] Write `tests/integration/schedules-delivery.test.ts` against a local receiver (loopback allowed in tests):
  - `completed`, `needs_you` and `failed` each post once with the documented body (`event`, `persona`, `schedule`, `status`, `reason`, `deadline`, `runUrl` from `appOrigin()`, `at`, `text`);
  - `summary` only when content is `summary`, at most 500 characters;
  - no passages, tool results or memories ever;
  - the `X-Persona-Studio-Signature` verifies (`t`, `v1` HMAC-SHA256);
  - a receiver returning 500 is retried on the next 3 ticks, then `delivery_status = failed`, with the run status unchanged.

  FR-032, FR-034, FR-035, SC-009.

- [x] T073 [P] [US7] Write the refusal and secrecy cases in `tests/integration/schedules-delivery.test.ts`:
  - `setScheduleWebhook` refuses http, private, loopback (production rules) and redirecting addresses;
  - the URL and secret are stored encrypted, appear in no DTO (only the host), no log and no export;
  - `pnpm secrets:rotate` re-encrypts them.

  Extend `tests/integration/secrets-sweep.test.ts` and `tests/integration/secrets-rotate.test.ts`. Row SR11.

### Implementation

- [x] T074 [US7] Implement `lib/server/schedules/delivery.ts`:
  - build the body (fixed fields, `text` one-liner, optional summary);
  - sign it;
  - send through `guardedFetch` with an 8 s timeout and no redirects;
  - record `delivery_status` and `delivery_attempts`.

  Call it from the run's state changes in `lib/server/schedules/run.ts`, and retries from `lib/server/schedules/tick.ts`.

- [x] T075 [US7] Add `setScheduleWebhook` (returns the signing secret once), `removeScheduleWebhook` and `testScheduleWebhook` to the service and actions. Add the delivery columns to `SECRET_COLUMNS` in `lib/server/secrets-rotate.ts`, and webhook URL redaction to `lib/server/log.ts`.

---

## Phase 12: User Story 9 — The persona proposes its own schedules (Priority: P3) (PR8, Q14 review)

**Goal**: `propose_schedule` creates proposal cards only; the owner edits, accepts or rejects.

**Independent test**: a reply proposes a once-schedule. Accept creates it; reject creates
nothing (quickstart Q19).

### Tests first

- [x] T076 [P] [US9] Write `tests/integration/schedules-proposals.test.ts`:
  - `propose_schedule` writes `schedule_proposals` (`proposed`) and no schedule;
  - accepting (with edits) creates or updates through the normal validation;
  - rejecting creates nothing;
  - an update proposal for another persona's schedule is refused;
  - proposals can't carry pre-approvals or webhook fields;
  - a 6th proposal in a day is dropped (`schedule_proposal` limit 5);
  - a decided proposal can't be decided again.

  FR-039, FR-040, SC-011, row SR13.

### Implementation

- [x] T077 [US9] Implement `lib/server/schedules/proposals.ts` (the `propose_schedule` built-in tool, offered in chats and runs, writing the proposal and a `data-schedule-proposal` message part; `decideScheduleProposal`). Add `schedule_proposal` to `lib/server/rate-limit.ts`, the tool in `lib/server/chat/tools.ts`, and the action in `lib/server/actions/schedules.ts`.

---

## Phase 13: User Story 10 — Goal mode: work until done (Priority: P3) (PR8, Q14 review)

**Goal**: a schedule repeats until the persona reports the goal met, the maximum number of
runs is reached, or the end date passes.

**Independent test**: maximum 3; the persona reports the goal met on run 2, so the schedule
stops with "Goal met". Another never reports it and stops after run 3 (quickstart Q20, Q21).

### Tests first

- [x] T078 [P] [US10] Write `tests/integration/schedules-goal.test.ts`:
  - goal mode requires `goal_text` (1–2,000) and `max_runs` (1–20), with `ends_at` optional;
  - `goalMet` from `record_run_notes` disables the schedule with `goal_outcome = met`;
  - reaching `max_runs` gives `max_runs`; passing `ends_at` gives `ended`;
  - Run now counts toward `runs_count`;
  - re-enabling keeps `runs_count`;
  - `goalMet` in a recurring schedule is ignored;
  - the goal text appears in the `<scheduled_run>` block.

  FR-041, FR-042, SC-012, row SR14.

### Implementation

- [x] T079 [US10] Add goal fields and checks to the service validation (`lib/server/schedules/service.ts`). Apply the stop rules when a run ends in `lib/server/schedules/run.ts`. Add the goal line to the `<scheduled_run>` block in `lib/server/schedules/context.ts`.

---

## Phase 14: Polish & Cross-Cutting Concerns (PR10, except where noted)

- [x] T059 Run the removal checks for SR1–SR14: disable each control, run its test and see it fail, restore the file byte for byte (checksum). Log each in `specs/009-security-hardening/reviews/removal-checks.md` (in the PR that closes each row).
- [x] T060 [P] Document scheduling in `docs/deploy.md` (including how a receiver verifies the webhook signature, with Slack, Discord and generic examples):
  - `CRON_SECRET` (at least 16 random characters, set by the owner);
  - the `vercel.json` schedule and the legacy `crons` fallback;
  - Hobby limits (every 15 minutes, up to about 30 minutes late);
  - self-hosting: any scheduler sending `POST /api/schedules/tick` with the bearer;
  - `RATE_LIMIT_SCHEDULED_RUNS_PER_HOUR`.
- [x] T061 [P] Add "Schedules and runs" to `README.md` (what it does, the approval behaviour, pre-approval of read tools) and a screenshot regenerated with `pnpm screenshots` (`tests/screenshots/readme.spec.ts`, synthetic data).
- [x] T062 _(Done 2026-11-12; SR-A1 is in 009's Accepted risks, signed by the owner in the PR #70 review; SR5–SR6 close with T048.)_ Move rows SR1–SR14 into `specs/009-security-hardening/threat-model.md` under "Scheduled runs", with status and tests. Ask the owner to sign SR-A1 (run lateness) as accepted. Run `pnpm threat-model:status`.
- [x] T063 Run every quickstart scenario Q1–Q21 and record the results with the date and commit in `specs/012-scheduled-runs/checklists/validation.md`.
- [x] T064 Live check on the owner's deployment (quickstart "Live check"). The owner sets `CRON_SECRET`. Record a once-schedule with the real model, then a tool approval from the inbox, in `specs/012-scheduled-runs/checklists/live-check.md`.
- [x] T065 Update the roadmap (`.specify/memory/roadmap.md`) via `/speckit-roadmap-write` (012 status per PR; R14 progress; the C-11 amendment recorded once T048 passes). Append a handoff log entry in `specs/001-grounded-persona-chat/handoff.md` with the new baselines.

---

## Dependencies & Execution Order

- **Setup (T001–T003)**: first. T003 can land any time before PR5.
- **Foundational (T004–T013)**: blocks every story.
  - T008 → T009 → T010, T011.
  - T012 is independent of the schema.
  - T013 is independent; it must keep the whole chat suite green.
- **US1 (Phase 3)**: after Foundational. It is the MVP on the server (Run now).
- **US5 (Phase 4)**: after US1's `executeScheduledRun` (T018); the tick dispatches it.
- **US2 (Phase 5)**: T031, T032, T034 and T035 in PR3 with US1. T033 and T036 in PR4 with the tick.
- **US4 (Phase 6)**: server parts in PR3; sentences in PR6.
- **US3 (Phase 7)**: after US1 and US2. PR5 with the owner's review.
- **UI (Phase 8)**: after the server phases. US3's checklist (T053) is shown only once the flag is true.
- **US8 (Phase 10)**: after US1. PR6, with the owner's review.
- **US7 (Phase 11)**: after US1 and US5 (the tick runs retries).
- **US9, US10 (Phases 12–13)**: after US8 (they use `record_run_notes` and the context block). PR8, with the owner's review.
- **US6**: deferred.
- **Polish**: T059 per PR; T060–T065 in PR10, after every story (IDs T066–T086 were added later and run before Polish).

### Parallel opportunities

- **Foundational tests**: T004, T005, T006 and T007 are different files.
- **Tick tests**: T021–T026 are separate test files, apart from T023, which shares a file with T022.
- **Pre-approval tests**: T041–T044.
- **E2E**: T049–T051 can be written together; implementation T052–T057 touch different components.

### Example

```text
# Phase 4 tests, together:
T021 schedules-tick-forgery.test.ts
T022/T023 schedules-tick-dedupe.test.ts
T024 schedules-lease.test.ts
T025 schedules-limits.test.ts
T026 secrets-sweep.test.ts (extend)
```

## Implementation Strategy

1. **MVP (PR1–PR3)**: schema, cadence, Run now with a cited reply, and approval pauses that
   the owner completes later. Usable from the server and testable end to end.
2. **PR4**: the tick, so schedules run unattended and safely: once, no bursts, caps, leases,
   expiry.
3. **PR5**: pre-approval of read tools, after the owner's review.
4. **PR6**: awareness and continuity, after the owner's review.
5. **PR7**: webhook delivery.
6. **PR8**: proposals and goal mode, after the owner's review.
7. **PR9**: the UI: Schedules tab, inbox, badge, banner, notes, proposal card.
8. **PR10**: docs, threat-model merge, validation and the live check.
