# Implementation Plan: Approve a read tool for the rest of the session

**Branch**: `docs/027-specify` | **Date**: 2026-12-06 | **Spec**: [spec.md](./spec.md)

**Input**: [spec.md](./spec.md), from roadmap 027 (1.47.0) with Q37–Q40 answered by the owner
on 2026-12-06 (runs in scope, escalating cap 25 → 50 → 100, sessions end after 30 minutes
idle or on End session, the copied-passage check).

## Summary

A read tool's card gets a third choice: approve and allow the tool for the rest of the
session. The grant covers one persona, one tool on one server, in one session (a chat's or a
room's current span, or a room run). Later calls run without a card until the allowance is
used: 25 calls, then 50 after a second grant, then the rest of 100. Each call is recorded
before it is sent, shown in its reply and listed in "Allowed in this session", with **Stop
allowing** and **End session**.

It follows 022's design, with two differences. **The grant is made at the decision**: the
owner's approval response carries `grant: true`, and `turn-prep` creates or escalates the
grant in the same transaction as `decideCall`, counting the card's call as the first.
**The decision reserves the call against the grant row**: `sessionApprovalFor` locks the
grant, checks the session is open, the tool unchanged, the arguments short and free of a
copied 8-word passage, and the allowance not used up, then inserts the call as `approved`
with `decided_by = 'session'` before returning "approved". Anything else is a card.
Everything is behind a code gate, `SESSION_READ_GRANT_REVIEWED = false`, opened only by the
owner's recorded review and written risk acceptance.

## Technical Context

**Language/Version**: TypeScript 5, Node.js 22+

**Primary Dependencies**: Next.js 16 (App Router, Server Actions), AI SDK 7 (`streamText`,
async `toolApproval`, approval responses), `@ai-sdk/mcp`, Drizzle. No new dependencies.

**Storage**: Neon Postgres (PGlite in dev and tests). Migration `0028`: two tables
(`grant_sessions`, `session_read_grants`), a `tool_calls.session_grant_id` column and an enum
value `session` ([data-model.md](./data-model.md)).

**Testing**: Vitest unit, integration and workflow (PGlite), Playwright with axe, the mock
model, the fake MCP server. A race script on a real Postgres for the allowance (research R5),
as 022's.

**Target Platform**: Vercel (Fluid Compute, Node.js runtime); chat and room turns as today.

**Project Type**: web application (single Next.js app).

**Performance Goals**: the decision adds one short transaction per call that has a grant
(one row lock, one passage check over the session's text, one insert). Calls with no grant
take today's path unchanged.

**Constraints**: a call is decided before the SDK runs it; the grant row is the lock (one per
session, persona and tool); no arguments or results in logs; the copied-passage check reads
only the session's own conversation (research R6).

**Scale/Scope**: one owner. At most 100 granted calls per persona, per tool, per session;
a room has at most 5 members.

## Constitution Check

_GATE: checked before research and again after design._

| Principle                                  | How 027 meets it                                                                                                                                                                                                                                                                      | Result                   |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| I. Independent open source governance      | No new dependency or service.                                                                                                                                                                                                                                                         | pass                     |
| II. Solo-user-first simplicity             | No setting to configure: a choice on the card the owner already answers. Off by default.                                                                                                                                                                                              | pass                     |
| III. Grounded by default                   | A granted result is citable only by the reply that got it (FR-020); 021's rules unchanged.                                                                                                                                                                                            | pass                     |
| IV. The user approves every lasting change | Writes, sends and spends always have a per-call card. A read tool runs without one only from a per-persona allow-list the owner made on that persona's own card (`constitution.md:92`), for one session. No persona gains a tool (`:94`). A run still pauses for every card (`:100`). | pass                     |
| V. Privacy boundary                        | What can leave is bounded (100 calls × 200 characters per persona, per tool, per session), screened for copied passages and shown; FR-024's accepted risk is the owner's written decision before the gate opens. Logs carry ids and counts only.                                      | pass, with accepted risk |
| VI. Provider-agnostic models               | No model-specific code.                                                                                                                                                                                                                                                               | pass                     |
| VII. Serverless-friendly, durable state    | Sessions, grants and counts live in Postgres rows; the idle end is computed from stored activity, not timers (research R2).                                                                                                                                                           | pass                     |
| VIII. Accessible by default                | The card's third choice, the list, Stop allowing and End session are keyboard-operable and announced; axe at 360 px (FR-022).                                                                                                                                                         | pass                     |
| IX. Tested behaviour at trust boundaries   | Threat rows SG1–SG9 with removal checks; the allowance proved on a real Postgres; obedient-model injection tests, including the copied-passage check.                                                                                                                                 | pass                     |

No violations, so no Complexity Tracking entries. Post-design check: unchanged.

## Project Structure

### Documentation (this feature)

```text
specs/027-session-read-grants/
├── spec.md
├── plan.md                    # this file
├── research.md                # R1–R10
├── data-model.md
├── quickstart.md
├── contracts/
│   └── session-grants.md
├── checklists/requirements.md
├── reviews/grant.md           # PR3: the owner's Q14 review record (gate)
└── tasks.md                   # /speckit-tasks, not this command
```

### Source Code (repository root)

```text
drizzle/0028_session_read_grants.sql               # two tables, tool_calls.session_grant_id, enum 'session'
lib/server/db/schema.ts                            # grantSessions, sessionReadGrants, toolCalls
lib/server/mcp/policy.ts                           # SESSION_READ_GRANT_REVIEWED, allowance, sessionApprovalFor
lib/server/grants/rules.ts                         # pure: session open or idle, allowance steps, grant offer, copied passage
lib/server/repos/session-grants.ts                 # owner-scoped; currentSession, grantOnDecision, reserveGrantedCall, stop, end
lib/server/grants/service.ts                       # list for a conversation, stop allowing, end session, activity
lib/server/chat/turn-prep.ts                       # decisions accept `grant`; grantOnDecision with decideCall
lib/server/chat/tools.ts, chat/turn-core.ts        # toolApproval: 022 alone for its calls, then the session grant; descriptor.grantOffer
lib/server/rooms/turn.ts                           # roomContext gains runId (from the round row)
lib/server/actions/session-grants.ts               # list, stop allowing, end session (withOwner)
lib/chat/tool-view.ts                              # decidedBy 'session', "Allowed for this session", real kind and server
lib/chat/use-persona-chat.ts, use-room-turn.ts     # send `grant` with an approval
components/chat/tool-call-card.tsx                 # the third choice, the early-card reason
components/chat/session-grants.tsx                 # "Allowed in this session", Stop allowing, End session
components/settings/tool-approvals.tsx             # granted calls counted apart
lib/server/approvals/summary.ts                    # withoutCardBy.session
scripts/session-grant-races.ts, tests/races/       # real-Postgres race harness
tests/unit/session-grant*.test.ts
tests/integration/session-grants*.test.ts
tests/e2e/session-grants.spec.ts
specs/009-security-hardening/threat-model.md       # SG1–SG9, SG-A1, RM1 amended
.specify/memory/roadmap.md                         # C-11 amended (via /speckit-roadmap-write)
```

**Structure Decision**: the single Next.js app as it is. New server code follows the
conventions: owner-scoped repo, service with `(db, ownerId, input)`, thin `withOwner` actions.

## Delivery in PRs (each small, CI green, the owner's recorded review: Q14)

| PR  | Contents                                                                                                                                                                                                                                                                 | Gate    |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------- |
| 1   | Schema and migration; repo reads; pure rules (session open or idle, allowance steps, grant offer, copied passage) with unit tests; `tool-view` and summary mapping for `session`. No behaviour change.                                                                   | n/a     |
| 2   | `grantOnDecision` in `turn-prep`; `sessionApprovalFor` and `reserveGrantedCall`; `runId` in `roomContext`; 022 first; descriptor `grantOffer`; integration tests; race script; SG1–SG8 with removal checks. Gate stays `false`.                                          | `false` |
| 3   | Actions and UI (the card's third choice, "Allowed in this session", Stop allowing, End session, Settings counts); e2e with axe at 360 px; injection tests (SG9); threat model and C-11/RM1 amendments; `reviews/grant.md` with FR-024's figures for the owner to accept. | `false` |
| 4   | Opens the gate: `SESSION_READ_GRANT_REVIEWED = true`, only after the owner's review of 2 and 3 passes and the record says `passed`; a test ties the literal to it.                                                                                                       | `true`  |

Then SC-008: the owner compares Settings → Tool approvals before and after on a live instance
(quickstart, by hand).

## Risks carried into tasks

- **Concurrency is only proved off PGlite.** The race script must run on a disposable real
  database before PR 4. Who runs it, and where, is the owner's call (019 and 022 used the
  owner).
- **The copied-passage check can return cards on legitimate research** that quotes a long
  title or sentence from a result. It fails safe (a card, not a refusal), and its 8-word
  length is an assumption to revisit with the Tool approvals counts (spec, Assumptions).
- **It can also miss** a paraphrase, or text split across values. It narrows the planted-text
  risk; the cap and the 200 characters bound what is left (FR-024).
- **#118 overlaps.** Calls decided without a card today show `write` and the internal server
  name, because the descriptor is attached only to approval-request chunks. PR 2 must attach
  the real descriptor to granted calls, or 027 inherits #118. Fixing #118 for 022 and 012 is
  separate, but the same helper should serve both.
- **`toolApproval` gains a second async path.** With no grant it must stay as fast and as
  exact as today (SC-007: every existing test unchanged).
- **A reserved row whose call never runs** (the request dies between approval and execute)
  stays `approved` and counted, as in 022. Accepted: it can only lower what runs.
