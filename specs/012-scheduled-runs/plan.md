# Implementation Plan: Scheduled Persona Runs

**Branch**: `012-scheduled-runs` | **Date**: 2026-11-11 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/012-scheduled-runs/spec.md`

## Summary

Let the owner put a persona on a schedule. Each run is one chat turn in a new conversation,
with the same grounding, citations and approval cards as chat. The design closes the ten
scheduling gaps found in external research ([research R1](./research.md)).

The work:

- **Schedules and runs live in Postgres.** The database is the source of truth, so the app
  doesn't depend on a beta scheduler and stays portable (R2).
- **One tick route** (`/api/schedules/tick`) is woken every 15 minutes by a static Vercel
  schedule, or by any external scheduler when self-hosting. It is protected by `CRON_SECRET`
  (R3). The tick:
  - claims due occurrences exactly once (R4);
  - skips overlapping runs;
  - records missed times instead of bursting (R5);
  - cleans up crashed runs with a lease (R6);
  - enforces caps and its own rate limit (R7);
  - pauses failing schedules;
  - expires unanswered approvals (R8).
- **Cadence is computed with `Intl`**, with no new dependency, and tested across DST (R9).
- **Runs reuse the chat turn.** `runChatTurn` is extracted from `handleChat` with no behaviour
  change, and `executeScheduledRun` drives it headless with a time limit (R10).
- **Owners approve on the existing cards.** A late approval resumes through the unchanged
  `/api/chat` path, and binds to the stored call (R11).
- **Per-schedule pre-approval of read tools** (R12) amends C-11:
  - `scheduleApprovalFor` and `insertAutoCall`;
  - `decided_by` on `tool_calls`;
  - the pre-approved set is built on the server from the run's row;
  - the feature is gated by `SCHEDULE_PREAPPROVAL_REVIEWED`, tied to a review record.
- **UI:** a Schedules tab in the editor, a `/runs` inbox, a sidebar count and a run banner
  (R13).
- **Delivery:** an optional signed webhook per schedule, sent through `guardedFetch`, with the
  URL and signing secret encrypted (R14).
- **Awareness and continuity:** the persona is told it's a scheduled, unattended run, and gets
  the previous run's summary and "next time" note as untrusted notes. It records its own
  through a cardless `record_run_notes` tool (R15).
- **Self-scheduling:** a `propose_schedule` tool that only creates proposal cards for the
  owner (R16).
- **Goal mode:** repeat until the persona reports the goal met, bounded by a required
  maximum of 1–20 runs and an optional end date (R17).
- **Threat model:** 14 new rows, SR1–SR14 ([threat-model.md](./threat-model.md)), each with
  a test and a removal check.

No new dependency.

## Technical Context

**Language/Version**: TypeScript 5.7 (strict), Node.js 24 (CI and Vercel).

**Primary Dependencies**: already in the repo: Next.js 16, AI SDK 7 (`streamText`, tool
approvals), `@ai-sdk/mcp`, `drizzle-orm`, `@vercel/queue` (optional dispatch, existing
`lib/server/queue.ts` pattern). **No additions.** The tick needs no Vercel scheduling SDK
(R3).

**Storage**:

- Neon Postgres or PGlite.
- Migration `0007_scheduled_runs`:
  - new tables `persona_schedules`, `schedule_tool_preapprovals` and `scheduled_runs`;
  - `tool_calls` gains `decided_by` and `schedule_id`;
  - `scheduled_runs.conversation_id` is unique and set null when a conversation is deleted;
  - the rate-limit action check gains `scheduled_run`.

  See [data-model.md](./data-model.md).

**Testing**:

- Vitest unit tests (cadence and DST, grace window).
- Integration tests on PGlite with the mock model and the fake MCP server: tick dedupe and
  overlap, caps, lease, expiry sweep, headless run, pre-approval, late approval, deletion.
- Playwright e2e: the Schedules tab, Run now, the inbox and approving from it, with axe and
  a keyboard pass.
- The tick is driven directly in tests, with an injectable clock.

**Target Platform**: Vercel (Fluid compute, Node runtime), including the Hobby plan, and
self-hosted Node 24 with any external scheduler.

**Project Type**: a single Next.js web application.

**Performance Goals**:

- A tick processes due schedules in under 10 s, without counting run execution, which is
  dispatched.
- At most 3 runs execute at the same time per tick.
- A run is one chat turn of at most 5 steps, with a 4-minute limit (it executes inside the tick's 300 s function).

**Constraints**:

- No state in process memory (VII).
- Each scheduled time runs at most once (FR-012).
- The tick has a `maxDuration` of 300 s.
- Missed runs have a grace window of at least 35 minutes, so Hobby's 15-minute tick plus
  15-minute jitter never loses a run.
- Shortest cadence: 1 hour.
- Scheduled runs use their own rate limit (default 30 per hour), never the chat allowance.

**Scale/Scope**: one owner. Expect up to about 50 schedules and a few runs per hour.

## Constitution Check

_GATE: checked before Phase 0 research, and again after the Phase 1 design._

| Principle                              | Status                   | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| I. Independent open source             | Pass                     | No private service. The tick works with any scheduler, not only Vercel's (R2, R3).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| II. Solo-user-first, optional add-ons  | Pass                     | Off until the owner creates a schedule. The core chat flow is unchanged. Deploy to Vercel needs one new optional secret (`CRON_SECRET`); without it, scheduled times don't run, and Run now still works. Justified in R3.                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| III. Grounded, per-persona scope       | Pass                     | A run is a normal chat turn, with citations, the persona's own knowledge, memory and tools, and a stable conversation URL.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| IV. User approves every lasting change | Pass, with one amendment | Every tool call pauses the run; "autonomous runs pause while an approval is pending" (IV). Read-only tools may run unattended **only** when the owner pre-approves them for that schedule. IV explicitly allows allow-listed read tools, but roadmap C-11 requires a card for every call, so this amends C-11 and needs the owner's recorded review (Q14). Write tools always pause. Memory and soul changes, and schedules the persona suggests (`propose_schedule`), stay proposals. "While the user is typing" is met by design: a run always writes to its own new conversation and never to one the owner is using, and a resumed run turn is started by the owner. |
| V. Public engine, private data         | Pass                     | No private data in fixtures; `CRON_SECRET` is env-only and redacted from logs (SR10).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| VI. Provider-agnostic models           | Pass                     | Runs use the persona's model resolution unchanged; a missing key fails the run with the chat message.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| VII. Serverless, durable state         | Pass                     | Schedules, runs, leases and decisions live in Postgres. Every step is idempotent (unique occurrence, conditional updates). The server enforces the turn cap and budgets. `/runs` and run conversations have stable URLs.                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| VIII. Accessible                       | Pass                     | Form, inbox and banner are labelled and keyboard operable. Status changes are announced in polite live regions; status is shown in text, not only colour.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| IX. Tested trust boundaries            | Pass                     | Tests first for every story, plus SR1–SR14 with removal checks. Existing approval and allow-list tests stay unchanged; new tests cover pre-approval.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

**Workflow gate**: three PRs change approval or tool-permission behaviour, so each needs the
owner's recorded GitHub comment review before merge (Q14), as with R11 and 010:

- the awareness PR (a new cardless tool, `record_run_notes`);
- the pre-approval PR;
- the proposals and goal-mode PR.

The other PRs follow the normal review.

Post-design re-check: still passing. The design added one new optional env var
(`CRON_SECRET`) and no other required setup.

## Project Structure

### Documentation (this feature)

```text
specs/012-scheduled-runs/
├── spec.md
├── plan.md              # this file
├── research.md          # R1–R17: gap analysis and decisions
├── data-model.md        # tables, constraints, state machine
├── threat-model.md      # rows SR1–SR14, moved into 009's threat model when shipped
├── quickstart.md        # validation scenarios, including the live check
├── contracts/
│   ├── tick.md          # the scheduler-facing route
│   ├── schedules.md     # Server Actions for schedules and Run now
│   ├── runs-inbox.md    # inbox, sidebar count, banner, card labels
│   └── awareness-and-delivery.md  # run context, built-in tools, proposals, goal mode, webhook
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
lib/server/
├── db/schema.ts                    # + persona_schedules, schedule_tool_preapprovals, scheduled_runs; tool_calls.decided_by/schedule_id
├── schedules/
│   ├── cadence.ts                  # next occurrence and grace window in an IANA zone (Intl)
│   ├── tick.ts                     # claim, skip, lease, caps, auto-pause, expiry sweep
│   ├── run.ts                      # executeScheduledRun, finishRun
│   ├── service.ts                  # create/update/enable/delete, Run now, inbox queries (zod)
│   ├── context.ts                  # the <scheduled_run> instructions block (escaped notes)
│   ├── delivery.ts                 # signed webhook sends through guardedFetch, retries
│   └── proposals.ts                # propose_schedule tool, decideScheduleProposal
├── repos/schedules.ts              # owner-scoped queries
├── chat/handle-chat.ts             # extract parseChatRequest + runChatTurn (no behaviour change)
├── chat/tools.ts                   # pre-approved path: insertAutoCall when no row exists
├── mcp/policy.ts                   # scheduleApprovalFor, SCHEDULE_PREAPPROVAL_REVIEWED
├── repos/tool-calls.ts             # insertAutoCall, decided_by
├── rate-limit.ts                   # + scheduled_run, schedule_proposal
├── ai/instructions.ts              # + optional scheduledRun block
├── secrets-rotate.ts               # + delivery URL and secret columns
├── log.ts                          # + CRON_SECRET, Bearer and webhook URL redaction
├── persona-delete.ts               # schedules, runs and run conversations
├── queue.ts                        # enqueueScheduledRun (inline after() or queue)
└── actions/schedules.ts            # thin withOwner actions

app/api/schedules/tick/route.ts     # POST, Bearer CRON_SECRET
app/api/queues/scheduled-run/route.ts  # optional queue consumer (INGESTION_MODE pattern)
app/(studio)/runs/page.tsx          # inbox
components/schedules-panel.tsx      # editor tab
components/runs-inbox.tsx
components/chat/run-banner.tsx
components/chat/schedule-proposal-card.tsx
components/chat/tool-call-card.tsx  # "Pre-approved by schedule", "Expired, not run"
components/studio-sidebar.tsx       # Runs link and waiting count
lib/schedules/reasons.ts            # fixed reason sentences shared by the UI
vercel.json                         # schedules.tick → /api/schedules/tick every 15 min
drizzle/0007_scheduled_runs.sql

tests/
├── unit/cadence.test.ts
├── unit/run-reasons.test.ts
├── integration/schedules-*.test.ts # tick, overlap, caps, lease, expiry, run, preapproval, late-approval, deletion, forgery, delivery, continuity, proposals, goal
├── integration/route-sweep.test.ts # tick listed in PUBLIC_ROUTES (bearer)
└── e2e/schedules.spec.ts
```

**Structure Decision**: scheduling code lives under `lib/server/schedules/`. Data access goes
through a new owner-scoped repo, like the other repos. The chat turn stays in
`lib/server/chat/`; only its entry point is split.

## Implementation decisions

- **Order (small PRs, test-first, each with CI green):**
  1. Schema, migration and repos: unique occurrence, conditional advance, lease columns,
     `decided_by`, cascades and deletion (FR-030; SR2, SR9).
  2. Cadence engine, with DST, grace window and once-only tests (FR-003, FR-004, FR-014).
  3. `runChatTurn` extraction, with the whole chat suite unchanged, plus
     `executeScheduledRun` with the mock model and fake MCP (US1; FR-008 to FR-011, FR-018,
     FR-019).
  4. Tick route and secret: forgery, duplicates, overlap, catch-up, caps, auto-pause, lease
     cleanup, expiry sweep (US5, US2; SR1 to SR4, SR8, SR10).
  5. Pre-approval (US3; SR5, SR6). **Owner's recorded review (Q14).**
  6. Awareness and continuity: the `<scheduled_run>` block, `record_run_notes`, editable
     notes (US8; FR-036 to FR-038; SR12). **Owner's recorded review (Q14).**
  7. Webhook delivery: signed sends, retries, encrypted URL and secret, the test button's
     server side (US7; FR-032 to FR-035; SR11).
  8. Proposals and goal mode: `propose_schedule`, proposal decisions, goal stop rules (US9,
     US10; FR-039 to FR-042; SR13, SR14). **Owner's recorded review (Q14).**
  9. UI: Schedules tab (including goal and webhook fields), Run now, `/runs`, sidebar count,
     banner with notes, proposal card, card labels; e2e with axe (US1, US2, US4, US7 to US10;
     FR-025 to FR-027).
  10. Docs (README, `docs/deploy.md`: `CRON_SECRET`, Hobby limits, self-host scheduler,
      webhook verification), threat-model merge into 009, and the live check on the owner's deployment.
- **Run conversations are ordinary conversations** linked from `scheduled_runs.conversation_id`. The chat
  history list shows them with a "Scheduled" label. The owner can continue chatting in one
  after the run ends; that turn is a normal chat turn, outside the run.
- **What happens when the owner approves later:** `runChatTurn` finds the conversation's run through
  `scheduled_runs.conversation_id`. It builds the pre-approved set from the run's schedule, then finishes the run
  (completed or failed) when the turn ends.
- **Run now** creates a run with occurrence `manual:{id}`. It counts toward the daily cap
  and the rate limit, and doesn't move `next_run_at`.

## Complexity Tracking

No constitution violations to justify. The C-11 amendment is a roadmap constraint change,
allowed by constitution IV and gated by the owner's review.

| Item                                                                                | Why needed                                                                                    | Simpler alternative rejected because                                                                                      |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Our own tick and tables instead of one Vercel dynamic schedule per persona schedule | Portable when self-hosting, no beta SDK dependency, and one place for dedupe, caps and expiry | Dynamic schedules are Vercel-only and in beta, target only queues, and would still need the same dedupe and run table     |
| `decided_by` column instead of the existing `auto` status                           | `finishCall` overwrites the status, so "pre-approved" would be lost after the call finishes   | Reusing `auto` loses the audit trail the owner sees on the card                                                           |
| Extracting `runChatTurn`                                                            | Headless runs need the chat turn without an HTTP request                                      | A synthetic `Request` relies on HTTP status codes, an existing conversation and full stream consumption, which is fragile |
