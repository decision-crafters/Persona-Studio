# Implementation Plan: Rooms

**Branch**: `002-rooms` | **Date**: 2026-11-17 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `specs/002-rooms/spec.md`

## Summary

Rooms let the owner talk to 2–5 personas at once. Each member replies from its own soul,
knowledge, memory and tools, with citations and per-call approval cards exactly as in a
one-to-one chat. A room has a **round style**: **independent** (the default; members answer
without seeing each other's replies in that round, which research shows preserves real
disagreement) or **in turn**; the owner can start a **discuss** round at any time. A persona
can facilitate (it speaks first and last). The owner can draft, edit and accept a room
**outcome**, kept as numbered revisions; a draft is held (**HOLD**) when the independent
replies disagree.

Technical approach: rooms are a new conversation kind on the existing tables, so messages,
citations, tool calls and approvals are reused. The core of `runChatTurn` is extracted into a
**persona turn core** that both direct chat and a room member's turn call; a member's history
view is computed on the server per round style. Each speaker's turn is its own request and
stream, so the chat client and tool cards are reused per slot (research R3–R5).

## Technical Context

**Language/Version**: TypeScript 5.7 (strict), Node.js 24.

**Primary Dependencies**: already in the repo: Next.js 16, AI SDK 7 (`streamText`,
structured output, tool approvals), `@ai-sdk/mcp`, `drizzle-orm`. **No additions.**

**Storage**: Neon Postgres or PGlite. Migration `0010_rooms`: `conversation_kind` gains
`room`; `conversations.persona_id` nullable for rooms only (check constraints); new tables
`rooms`, `room_members`, `room_rounds`, `room_outcomes`. See [data-model.md](./data-model.md).

**Testing**: Vitest unit (speaker order, history views, HOLD), integration on PGlite with the
mock model scripted per persona and the fake MCP server, Playwright e2e with axe. The
existing chat, schedules, Drive and memory suites guard the turn-core refactor.

**Target Platform**: Vercel (Node runtime) and self-hosted Node 24.

**Project Type**: a single Next.js web application.

**Performance Goals**: an independent round with 3 members shows all replies within about
the time of the slowest single reply (non-facilitator turns run concurrently); an in-turn
round takes about the sum of its turns. First reply in a new room within 2 minutes of
starting to create it (SC-004).

**Constraints**:

- No orchestration state in process memory (VII): round state lives in `room_rounds` and the
  messages; each turn is one request.
- One running round per room; turn order enforced by the server.
- A member turn is a normal chat turn (same step limit, timeout and chat-reply allowance).
- Who speaks is never decided by a model.

**Scale/Scope**: one owner; up to about 50 rooms, 2–5 members each.

## Constitution Check

_GATE: checked before Phase 0 research, and again after the Phase 1 design._

| Principle                                  | Status | Notes                                                                                                                                                |
| ------------------------------------------ | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Independent open source                 | Pass   | No new service or dependency.                                                                                                                        |
| II. Solo-user-first, optional add-ons      | Pass   | Behind the existing off-by-default Rooms setting; direct chat unchanged. No meeting types (FR-015).                                                  |
| III. Grounded by default                   | Pass   | Each reply is grounded in its own persona's sources or tool results (FR-007); other members' replies are never knowledge (research R4).              |
| IV. The user approves every lasting change | Pass   | Per-call tool cards per member (FR-011); memories stay proposals; an outcome is stored only on the owner's accept and changes nothing else (FR-020). |
| V. Public engine, private data             | Pass   | Synthetic fixtures only; no domain room setups shipped (FR-022, C-13).                                                                               |
| VI. Provider-agnostic models               | Pass   | Each member uses its own configured model.                                                                                                           |
| VII. Serverless, durable state             | Pass   | Rounds, turns and outcomes persist; every step is a request with conditional updates; reload restores everything.                                    |
| VIII. Accessible                           | Pass   | Speakers, cards and round status are labelled with persona names; live regions for streaming status; keyboard member picker.                         |
| IX. Tested trust boundaries                | Pass   | Tests first; threat rows RM1–RM8 closed with removal checks.                                                                                         |

**Workflow gate**: the PRs that touch tool approvals in rooms (PR3) and outcomes (PR5, a
lasting record) need the owner's recorded GitHub review (Q14). The turn-core refactor (PR1)
must leave every existing suite passing unchanged.

**Post-design re-check (Phase 1)**: still passing; no violations, so no Complexity Tracking.

## Threat rows (added to `specs/009-security-hardening/threat-model.md`)

| ID  | Risk                                                                             | Control                                                                                  | Test                                           |
| --- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------- |
| RM1 | One member's reply plants instructions another member obeys                      | Peer replies are fenced, escaped, attributed untrusted text; tool calls still need cards | `rooms-injection.test.ts` (obedient mock)      |
| RM2 | A member cites another member's knowledge                                        | Retrieval and citations scoped to the replying persona                                   | `rooms-grounding.test.ts`                      |
| RM3 | An approval decided for one member runs another member's call                    | Approvals bound to the speaker's own pending message and persona                         | `rooms-approvals.test.ts`                      |
| RM4 | Independence leaks: a same-round peer reply reaches a member's model input       | Server-built history view; client input ignored                                          | `rooms-history-view.test.ts`                   |
| RM5 | Turn order bypassed (next speaker before a pending approval, two rounds at once) | Round row checks and conditional updates                                                 | `rooms-turns.test.ts`                          |
| RM6 | An accepted outcome is changed, or a HOLD draft accepted without resolution      | Conditional accept; immutable accepted rows; resolution note required                    | `rooms-outcomes.test.ts`                       |
| RM7 | Accepting an outcome changes memory, persona, knowledge, tools or schedules      | Outcome service writes only `room_outcomes`                                              | `rooms-outcomes.test.ts`                       |
| RM8 | Rooms, rounds or outcomes read or written across owners                          | Owner-scoped repos; route sweep                                                          | `owner-scoping.test.ts`, `route-sweep.test.ts` |

## Project Structure

### Documentation (this feature)

```text
specs/002-rooms/
├── spec.md
├── plan.md              # this file
├── research.md          # R1–R8 (round styles, HOLD, storage, turn core, rounds, outcomes)
├── data-model.md
├── quickstart.md        # V1–V13
├── contracts/
│   ├── http-routes.md   # rounds, turn, stop, outcome draft
│   └── server-actions.md
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
lib/server/
├── chat/
│   ├── turn-core.ts          # NEW: extracted from handle-chat.ts (research R4)
│   └── handle-chat.ts        # runChatTurn now calls turn-core (behaviour unchanged)
├── rooms/
│   ├── service.ts            # rooms, members, style, facilitator, delete (actions call this)
│   ├── rounds.ts             # start, stop, speaker order, completion
│   ├── turn.ts               # one speaker's turn: checks, history view, turn-core
│   ├── history-view.ts       # per-style view, peer replies as untrusted attributed text
│   └── outcomes.ts           # draft (structured output, HOLD), accept, discard
├── repos/rooms.ts            # owner-scoped queries
├── actions/rooms.ts          # thin Server Actions
└── db/schema.ts              # + rooms tables, enum changes
drizzle/0010_rooms.sql
app/api/rooms/[roomId]/
├── rounds/route.ts
├── rounds/[roundId]/stop/route.ts
├── turn/route.ts
└── outcome-draft/route.ts
app/(studio)/rooms/page.tsx            # real list (replaces the placeholder)
app/(studio)/rooms/[roomId]/page.tsx   # real room
components/rooms/                      # room view, composer with member picker, round
                                       # controls, outcome panel (replaces room-chat.tsx)
tests/
├── unit/rooms-*.test.ts
├── integration/rooms-*.test.ts
└── e2e/rooms.spec.ts
```

**Structure Decision**: the existing single Next.js app layout (`lib/server` services and
repos, thin actions, `app/api` routes, `components/`), following 012 and 006.

## Suggested PR slices

| PR  | Contents                                                                                 | Review                       |
| --- | ---------------------------------------------------------------------------------------- | ---------------------------- |
| PR1 | Turn-core extraction from `runChatTurn` (no behaviour change)                            | normal; all suites unchanged |
| PR2 | Schema `0010_rooms`, repos, room service and actions, rooms list and create (US5 basics) | normal                       |
| PR3 | Rounds and turns, history views, both styles, discuss, per-member approvals (US1, US2)   | **Q14** (tool approvals)     |
| PR4 | Facilitator (US3)                                                                        | normal                       |
| PR5 | Outcomes, HOLD, revisions (US4)                                                          | **Q14** (lasting record)     |
| PR6 | Delete, persona-export check, threat rows RM1–RM8 with removal checks, docs, e2e         | normal                       |

## Complexity Tracking

No constitution violations.
