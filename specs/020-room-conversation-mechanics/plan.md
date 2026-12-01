# Implementation Plan: Room conversation mechanics

**Branch**: `docs/020-room-conversation-mechanics` | **Date**: 2026-11-29 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/020-room-conversation-mechanics/spec.md`

## Summary

After #25's mandatory uptake lands, rooms gain the rest of #26: obligations that keep a round open until addressed questions are answered, a server-kept ledger that moves claims only on evidence, a repair protocol, facilitation modes (function, persona, layered), phases with an adaptive stop, and, last and optional, a backchannel. Models only write typed blocks at the end of their replies; the server parses them deterministically and is the only writer of state. Nothing here is an unguided debate mode.

The owner decided the three open questions on 2026-11-29: mechanics are on for every new room, and existing rooms keep today's behaviour until the owner turns them on (FR-003); an address only creates an obligation, with the answer turn added directly after the current one (FR-010); backchannel reactions come from each member's own model, in persona, and backchannel stays off by default (FR-040, FR-041).

## Technical Context

**Language/Version**: TypeScript, Node.js 24 (Next.js 16 App Router).

**Primary Dependencies**: none new. the AI SDK (existing turn core), Drizzle, zod.

**Storage**: Postgres. One migration ([data-model.md](./data-model.md)).

**Testing**: Vitest unit and integration (PGlite, the mock model with scripted room replies), Playwright with axe. No real model calls in CI.

**Target Platform**: any Node host; serverless-safe.

**Project Type**: single Next.js application.

**Performance Goals**: no extra model call per turn without backchannel; state notes need no model call (FR-026). With backchannel, one parallel call per other member per claim-bearing turn, with a time limit (research R7).

**Constraints**: a run's round 1 stays blind; a lapsed obligation never holds the room lock (#15); reply content can't extend a run (003 FR-019); tokens ≤ 1.5× baseline on the synthetic scenario (SC-005).

**Scale/Scope**: 2–5 members; at most 3 claims per turn; at most `members + 2` added turns per round.

## Constitution Check

_GATE: passed before research and re-checked after design and after the owner's 2026-11-29 decisions._

| Principle            | How the plan meets it                                                                                                                                                                                                                    | Result |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| I Open governance    | Public spec from public issues; synthetic scenario                                                                                                                                                                                       | Pass   |
| II Solo-first        | On for new rooms by the owner's decision; adds no required field or step, and can be turned off per room; existing rooms unchanged until the owner opts in (FR-003, FR-004)                                                              | Pass   |
| III Grounded         | Ledger state is never citation evidence (FR-018); a claim is grounded only by citations it names, and only settled, grounded claims are conclusions, shown with them (FR-014, FR-036); blocks are removed before citations are read (D1) | Pass   |
| IV User approves     | Blocks can't call tools or change anything lasting (FR-008); no turn lapses while an approval waits or a run is paused (FR-013); overrides need the owner and are logged; outcomes still need acceptance                                 | Pass   |
| V Privacy            | Room data only; not exported with personas; synthetic fixtures                                                                                                                                                                           | Pass   |
| VI Provider-agnostic | Plain-text blocks, no vendor structured output; backchannel uses each member's own configured model, whatever its provider (FR-040)                                                                                                      | Pass   |
| VII Serverless       | All state in Postgres; added slots and ledger writes are idempotent per turn; runs stay durable                                                                                                                                          | Pass   |
| VIII Accessible      | Ledger panel and state notes are announced and keyboard-operable; axe and 360 px checks                                                                                                                                                  | Pass   |
| IX Tested boundaries | Tests first; threat rows RC1–RC12 with removal checks                                                                                                                                                                                    | Pass   |

002 FR-015 is amended by the owner's facilitation decision (spec Clarifications). 002 FR-005, FR-005a and 003 FR-005/FR-019 are not amended: under FR-010 a model never chooses who speaks.

## Design decisions

- **D1 Blocks are split off, not shown.** The [contract's](./contracts/turn-blocks.md) exact shape is read by one pure module, `lib/chat/turn-blocks.ts`, shared with the page as 021's header reader is. `runPersonaTurn`'s `splitHeader` becomes one splitter for both. It runs on each text part before citations, the refusal check and saving, also in `persist` for stopped and failed replies, and returns metadata. Members see blocks only as escaped attributes and lines rebuilt from metadata, without citation marks (021 D7). A prototype of the shape passed 17 cases on 2026-12-01 with no prose or citation lost; T003 repeats them.
- **D2 Added slots have ids.** `room_rounds.added_slots` holds `{ id, personaId, turn, ref, after, dueAt }`. A planned slot's id stays its index; an added one's is `a<n>`, never reused. `claimed` and the page's keys use ids, so inserting one moves nothing. A reply records its slot's id (`roomSlot`), and an added slot is matched only by it: `slotMessages` and `turn.ts` match planned slots by persona and turn kind today, which would give a member's second answer its first. The order is planned slots with each added one directly after its cause (FR-010 B).
- **D3 Closing a round.** `completeRoundIfDone` and the run's `finishRunRound` (which today completes unconditionally) both require every obligation, and every repair a member raised, to be non-open. A repair the owner raised becomes `awaiting_owner` and never holds it. `dueAt` is set when the slot before it ends, or when first seen ready. `settleRound` lapses an added slot of an **owner's** round as `not_started` two minutes after `dueAt`, only while no approval in the round is pending, when the room is read and before a round starts. It takes the slot with the same conditional claim a turn uses, so one of the two wins. A claimed added slot with no reply six minutes after its claim (a turn's function can run for five) lapses as failed. Every path that ends a slot without a reply lapses the obligations it owed in the same transaction, so #15 can't return.
- **D4 The ledger writer.** `lib/server/rooms/ledger.ts` is the only module that writes `room_claims`, `room_claim_events`, `room_obligations`, `room_repairs`, `room_reactions` and `room_overrides`; an import-boundary test enforces it (FR-026). It runs after a turn's message is saved, idempotently by message id, in a transaction at `READ_COMMITTED` (`lib/server/account/isolation.ts`) that first locks the round's row. `added_slots` is written only there. `tests/races/room-ledger-races.ts` runs it on several connections, as 019's does, because PGlite has one.
- **D5 State notes are derived.** Built from the tables when the room or a member's view is rendered, never stored as messages, never a model call (FR-026, FR-027).
- **D6 Phases.** Runs: round 1 independent, rounds 2–3 building, then convergence. Owner rounds with mechanics on: building by default; the owner can start a convergence round from the room (a new option beside Discuss). Phase is written on the round at start. An owner's round 1 has the phase `independent` only when its style is; in an in-turn room it is `building`.
- **D7 Adaptive stop.** `nextStep` gains a `settled` reason, checked after the goal and before the limits, from a pure function over the last rounds' settled-claim sets. It can only end a run. It needs at least one settled, grounded claim, and ignores repairs awaiting the owner (FR-037).
- **D8 Overrides.** Only the owner can grant an override, from the room; the chair can request one in a block, which shows the owner a prompt. Each is written to `room_overrides`.
- **D9 Backchannel last.** A separate PR, behind the room's `backchannel` setting (off by default). Each other member's own model is called once per claim-bearing turn, in parallel, with that member's own room view; the next slot waits for them up to 20 seconds, and a late reaction is dropped and noted. Calls are charged to the owner's reply allowance and, in runs, to the run's token budget.
- **D11 Runs take added turns.** `roomRunWorkflow` loops over `round.slots.length`, fixed when the round begins, so an answer added meanwhile would never be taken. It asks a durable step for the next slot id until there is none (`nextRunSlotDurable`), which also checks the stop, the time and the token limits (FR-038). `memberTurn`, the approval pause and its replay take a slot id instead of an index. A run already under way when this deploys keeps its indexes, which are the same ids.
- **D10 Defaults for new and existing rooms.** The migration adds `mechanics` with default false, so every existing room, including those made after 021, keeps today's behaviour. Room creation sets it true only once every P1 story (US1–US3) has landed (end of PR4), so new rooms never get obligations without the ledger or the nudges. A check constraint requires `uptake` when `mechanics` is on.

## Project Structure

### Documentation (this feature)

```text
specs/020-room-conversation-mechanics/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/turn-blocks.md
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
lib/server/rooms/
├── blocks.ts            # validate turn blocks (pure); lib/chat/turn-blocks.ts reads them
├── ledger.ts            # the only writer of claims, events, obligations, repairs
├── claim-rules.ts       # FR-015 transitions (pure)
├── state-note.ts        # fixed-schema note from the ledger (pure)
├── heard-from.ts        # not-yet-heard-from from citations and turns (pure)
├── phases.ts            # devil's advocate rotation (US3); phase of a round (US6) (pure)
├── speakers.ts          # added slots in slotReady
├── rounds.ts            # close rule with obligations; lapse on every slot end
├── turn.ts              # owed-turn instructions; call ledger after save
├── history-view.ts      # ledger summary, state note, owed-turn text
├── outcomes.ts          # settled-only conclusions, verbatim dissent, HOLD rule
├── backchannel.ts       # US7 only
└── runs/                # plan.ts (settled, phases); workflow.ts, steps.ts (added turns, D11)
lib/server/db/schema.ts
components/rooms/
├── ledger-panel.tsx
├── state-note.tsx
└── room-settings.tsx    # mechanics, facilitation mode, backchannel
drizzle/NNNN_room_conversation_mechanics.sql
tests/{unit,integration,e2e}/
```

**Structure Decision**: pure rules in their own modules so every FR-015 transition, phase and stop rule is unit-tested without a database.

## Delivery

| PR  | Content                                                                             | Story        |
| --- | ----------------------------------------------------------------------------------- | ------------ |
| 0   | 021 mandatory uptake (#25)                                                          | Prerequisite |
| 1   | Migration, block parser, room settings (off), ledger writer skeleton, boundary test | Foundation   |
| 2   | Obligations and added slots; close rule; #15 regression                             | US1 (P1)     |
| 3   | Claim lifecycle, ledger panel, view summary, outcome draft changes                  | US2 (P1)     |
| 4   | Not-yet-heard-from nudges, devil's-advocate rotation; new-room default on           | US3 (P1)     |
| 5   | Repair turns and owner flag                                                         | US4 (P2)     |
| 6   | Facilitation modes, state notes, overrides; US3's fields in the note                | US5 (P2)     |
| 7   | Phases, `concede_because`, verbatim dissent, `settled` end reason                   | US6 (P2)     |
| 8   | Backchannel, each member's own model, off by default                                | US7 (P3)     |
| 9   | Threat rows and removal checks, synthetic replay (SC-001–SC-010), docs, live run    | Release      |

PRs 2 and 3 can swap. PR 4 (US3, P1 by the owner's 2026-11-29 decision, research R8 E11) needs only PR 2's sequential rounds and citations, and owns the devil's-advocate rotation that PR 7 reuses. Because new rooms default to mechanics on (D10), PR 4 switches the default on once every P1 story is in, and runs every existing room test both with rooms created as before (off) and with new rooms (on).

## Threat rows

Added to 009's threat model in PR 9; tests come with each PR.

| ID   | Risk                                                             | Control                                                                                |
| ---- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| RC1  | Planted text in a block acts beyond its fields                   | D1 parser allow-list; escaped in views; FR-008                                         |
| RC2  | Invented turn id or span moves state                             | Ids checked against the speaker's view; exact span match                               |
| RC3  | A claim moves without evidence, or by a chair's say-so           | D4 single writer; event requires evidence or a logged override                         |
| RC4  | Chair override unlogged                                          | D8; `room_overrides` insert in the same transaction                                    |
| RC5  | Obligations or repairs lock a room                               | D3 lapse on every slot end; added-turn cap; Stop always wins                           |
| RC6  | Reply content extends or steers a run                            | D7 can only end; limits checked first-class; 003 FR-019 test                           |
| RC9  | A block's mark becomes a citation, or prose is taken for a block | D1: removed before citations, part by part; exact shape only; peers' marks never shown |
| RC10 | A claim passes as sourced on another claim's citation            | FR-014: only marks it names, among its reply's own citations                           |
| RC11 | A pause drops a turn, or a lapse races a start                   | FR-013, D3: no clock in runs or while an approval waits; one conditional claim         |
| RC12 | Two turns finishing together lose or repeat a ledger write       | D4: the round's row locked, READ COMMITTED; a race script on Postgres                  |
| RC7  | A peer's claim becomes a member's evidence                       | FR-018; existing grounding tests run with mechanics on                                 |
| RC8  | Backchannel overspends                                           | Charged to the run budget; skipped visibly; off by default                             |

## Complexity Tracking

| Addition           | Why needed                                            | Simpler alternative rejected because                                           |
| ------------------ | ----------------------------------------------------- | ------------------------------------------------------------------------------ |
| Added slots        | Answers and repairs inside the round (FR-011, FR-022) | Deferring every answer to the next round leaves questions open across rounds   |
| Five ledger tables | Evidence for every move; audit of overrides           | One JSON column on the room can't enforce single answers or append-only events |
| Typed blocks       | Deterministic, provider-agnostic state                | An extractor model adds cost and its own errors (research R4)                  |
