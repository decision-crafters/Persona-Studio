# Implementation Plan: Read tools without a card in a room's rounds

**Branch**: `docs/022-plan` | **Date**: 2026-12-02 | **Spec**: [spec.md](./spec.md)

**Input**: [spec.md](./spec.md) as clarified on 2026-12-01 and 2026-12-02 (8 a round, 4 a
reply, 200 characters, independent rounds only, one switch per room).

## Summary

A room gets one switch, "Read tools without a card in this room". Turning it on lists every
member's read-only tools set to "Needs approval", and the owner confirms the list once. In an
independent round the owner starts, a listed tool then runs without a card, up to 8 a round and
4 a reply. Every call is recorded before it is sent and shown in its reply, and the owner can
turn it off at once.

It follows 012's schedule pre-approval, with one change: **the decision reserves the call**.
AI SDK 7's `toolApproval` may be async, so `roomApprovalFor` locks the room and the round,
checks the switch, the entry and the caps, and inserts the call's row as `approved` with
`decided_by = 'room'` before returning "approved". Past a cap, it returns a card, not a failure.
Everything is behind a code gate, `ROOM_READ_PREAPPROVAL_REVIEWED = false`, opened only by the
owner's recorded review and written risk acceptance.

## Technical Context

**Language/Version**: TypeScript 5, Node.js 22+

**Primary Dependencies**: Next.js 16 (App Router, Server Actions), AI SDK 7 (`streamText`,
async `toolApproval`), `@ai-sdk/mcp`, Drizzle. No new dependencies.

**Storage**: Neon Postgres (PGlite in dev and tests). Migration `0027`: two tables, a
`tool_calls` column and an enum value ([data-model.md](./data-model.md)).

**Testing**: Vitest unit, integration and workflow (PGlite), Playwright with axe, the mock
model, the fake MCP server. A race script on a real Postgres for the caps (research R2).

**Target Platform**: Vercel (Fluid Compute, Node.js runtime); room turns run up to 280 s of a
300 s route.

**Project Type**: web application (single Next.js app).

**Performance Goals**: the decision adds one short transaction per tool call (two row locks,
two counts, one insert). No measurable target beyond not delaying a turn noticeably.

**Constraints**: a call is decided before the SDK runs it; the round's lock order is room then
round, READ COMMITTED (#78); no arguments or results in logs; 180 s guard inside the 280 s turn
limit (research R7).

**Scale/Scope**: one owner. At most 8 automatic calls a round; each result at most 8,000
characters.

## Constitution Check

_GATE: checked before research and again after design._

| Principle                                  | How 022 meets it                                                                                                                                                                                                                                    | Result                   |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| I. Independent open source governance      | No new dependency or service.                                                                                                                                                                                                                       | pass                     |
| II. Solo-user-first simplicity             | Off by default; one switch per room, not a policy engine.                                                                                                                                                                                           | pass                     |
| III. Grounded by default                   | An automatic result is citable only by the reply that got it (FR-016); 021's rules unchanged.                                                                                                                                                       | pass                     |
| IV. The user approves every lasting change | Writes, sends and spends always have a per-call card. Read-only tools run automatically only from a per-persona allow-list the owner confirmed (`constitution.md:92`): each list entry is one tool of one persona. No persona gains a tool (`:94`). | pass                     |
| V. Privacy boundary                        | What leaves is bounded (1,600 characters a round) and shown; FR-019's accepted risk is the owner's written decision before the gate opens. Logs carry ids and counts only.                                                                          | pass, with accepted risk |
| VI. Provider-agnostic models               | No model-specific code. The context bound is the cap (research R7), not a provider feature.                                                                                                                                                         | pass                     |
| VII. Serverless-friendly, durable state    | The decision and the count live in Postgres rows, not memory; safe across instances and retries.                                                                                                                                                    | pass                     |
| VIII. Accessible by default                | Switch, list and confirmation keyboard-operable and announced; axe at 360 px (FR-022).                                                                                                                                                              | pass                     |
| IX. Tested behaviour at trust boundaries   | Threat rows RP1–RP8 with removal checks; caps proved on a real Postgres; obedient-model injection tests.                                                                                                                                            | pass                     |

No violations, so no Complexity Tracking entries. Post-design check: unchanged.

## Project Structure

### Documentation (this feature)

```text
specs/022-room-read-preapproval/
├── spec.md
├── plan.md                    # this file
├── research.md                # R1–R10
├── data-model.md
├── quickstart.md
├── contracts/
│   └── room-preapproval.md
├── checklists/requirements.md
├── reviews/preapproval.md     # PR3: the owner's Q14 review record (gate)
└── tasks.md                   # /speckit-tasks, not this command
```

### Source Code (repository root)

```text
drizzle/0027_room_read_preapproval.sql            # new tables, tool_calls.room_round_id, enum 'room'
lib/server/db/schema.ts                           # roomReadPreapprovals, roomReadPreapprovalTools, toolCalls
lib/server/mcp/policy.ts                          # ROOM_READ_PREAPPROVAL_REVIEWED, roomApprovalFor, argument length
lib/server/repos/room-preapprovals.ts             # owner-scoped reads and writes; reserveRoomCall (lock, count, insert)
lib/server/rooms/preapproval.ts                   # eligible list, needs review, covered turn (R3)
lib/server/rooms/turn.ts                          # roomContext into runPersonaTurn
lib/server/chat/turn-core.ts, chat/tools.ts       # pass roomContext; async toolApproval; execute claims the reserved row
lib/server/actions/rooms.ts                       # get / confirm / turn off / remove entry
lib/chat/tool-view.ts                             # decidedBy 'room', "Pre-approved for this room"
components/rooms/room-settings.tsx                # the switch, the list, the confirmation
components/rooms/room-view.tsx                    # "N of 8" and what was sent where
components/chat/tool-call-card.tsx                # the room mark
scripts/rooms-preapproval-races.ts, tests/races/  # real-Postgres race harness (as 019's)
tests/unit/room-preapproval*.test.ts
tests/integration/rooms-preapproval*.test.ts
tests/e2e/rooms-preapproval.spec.ts
specs/009-security-hardening/threat-model.md      # RP1–RP8, RP-A1, RM1 amended
.specify/memory/roadmap.md                        # C-11 amended
```

**Structure Decision**: the single Next.js app as it is. New server code follows the
conventions: owner-scoped repo, service with `(db, ownerId, input)`, thin `withOwner` actions.

## Delivery in PRs (each small, CI green, the owner's recorded review: Q14)

| PR  | Contents                                                                                                                                                                                                                                     | Gate    |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| 1   | Schema and migration; repo; eligible list and "Needs review" (pure, tested); `tool-view` mapping. No behaviour change.                                                                                                                       | n/a     |
| 2   | `roomApprovalFor` and `reserveRoomCall`; `roomContext` from `runRoomTurn`; `execute` claims reserved rows; caps, length, time guard; integration tests; race script; RP1–RP7 with removal checks. Gate stays `false`.                        | `false` |
| 3   | Actions and UI (switch, list, confirmation, count and list per round); e2e with axe at 360 px; injection tests (RP8); threat model and C-11/RM1 amendments; `reviews/preapproval.md` with FR-019's 1,600 characters for the owner to accept. | `false` |
| 4   | Opens the gate: `ROOM_READ_PREAPPROVAL_REVIEWED = true`, only after the owner's review of 2 and 3 passes and the record says `passed`; test ties the literal to it.                                                                          | `true`  |

Then SC-007: the owner reruns the DC check room unchanged (quickstart, by hand).

## Risks carried into tasks

- **Concurrency is only proved off PGlite.** The race script must run on a disposable real
  database before PR 4. Who runs it, and where, is the owner's call (019 used the owner).
- **No per-model context check** (research R7). The 4-per-reply cap bounds it at 32,000
  characters of results. Spec edge case wording ("a small-context model setting") needs the
  owner's acceptance of the cap as the bound, or a separate change.
- **`toolApproval` becomes async.** Every chat turn passes through it. With no room context it
  must stay as fast and as exact as today (SC-006: every existing test unchanged).
- **A reserved row whose call never runs** (the request dies between approval and execute)
  stays `approved`, counted, never run. Counts it as used; shown as "not run". Accepted: it
  can only lower what runs.
