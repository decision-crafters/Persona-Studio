# Implementation Plan: Room conversation mechanics

**Branch**: `docs/020-room-conversation-mechanics` | **Date**: 2026-11-29 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/020-room-conversation-mechanics/spec.md`

## Summary

After #25's mandatory uptake lands, rooms gain the rest of #26: obligations that keep a round open until addressed questions are answered, a server-kept ledger that moves claims only on evidence, a repair protocol, facilitation modes (function, persona, layered), phases with an adaptive stop, and, last and optional, a backchannel. Models only write typed blocks at the end of their replies; the server parses them deterministically and is the only writer of state. Nothing here is an unguided debate mode.

Three decisions are open in the spec (FR-003, FR-010, FR-040). This plan is drafted for the most conservative answers: mechanics opt-in (FR-003 A), obligations inserted by a fixed rule (FR-010 B), backchannel last and separately gated (FR-040). Other answers change only the tasks named in [research.md](./research.md) R3 and the Delivery notes.

## Technical Context

**Language/Version**: TypeScript, Node.js 24 (Next.js 16 App Router).

**Primary Dependencies**: none new. the AI SDK (existing turn core), Drizzle, zod.

**Storage**: Postgres. One migration ([data-model.md](./data-model.md)).

**Testing**: Vitest unit and integration (PGlite, the mock model with scripted room replies), Playwright with axe. No real model calls in CI.

**Target Platform**: any Node host; serverless-safe.

**Project Type**: single Next.js application.

**Performance Goals**: no extra model call per turn without backchannel; state notes need no model call (FR-026).

**Constraints**: round 1 stays blind; a lapsed obligation never holds the room lock (#15); reply content can't extend a run (003 FR-019); tokens ≤ 1.5× baseline on the synthetic scenario (SC-005).

**Scale/Scope**: 2–5 members; at most 3 claims per turn; at most `members + 2` added turns per round.

## Constitution Check

_GATE: passed before research and re-checked after design, subject to the three open decisions._

| Principle            | How the plan meets it                                                                                                                | Result |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| I Open governance    | Public spec from public issues; synthetic scenario                                                                                   | Pass   |
| II Solo-first        | Opt-in per room; no new required setting; rooms without it are unchanged (FR-004)                                                    | Pass   |
| III Grounded         | Ledger state is never citation evidence (FR-018); "Settled" wording keeps the two apart                                              | Pass   |
| IV User approves     | Blocks can't call tools or change anything lasting (FR-008); overrides need the owner and are logged; outcomes still need acceptance | Pass   |
| V Privacy            | Room data only; not exported with personas; synthetic fixtures                                                                       | Pass   |
| VI Provider-agnostic | Plain-text blocks, no vendor structured output; backchannel model choice open (FR-040)                                               | Pass   |
| VII Serverless       | All state in Postgres; added slots and ledger writes are idempotent per turn; runs stay durable                                      | Pass   |
| VIII Accessible      | Ledger panel and state notes are announced and keyboard-operable; axe and 360 px checks                                              | Pass   |
| IX Tested boundaries | Tests first; threat rows RC1–RC8 with removal checks                                                                                 | Pass   |

002 FR-015 is amended by the owner's facilitation decision (spec Clarifications). If FR-010 is answered A, 002 FR-005, 003 FR-005 and FR-019 are amended too, and the check must be re-run.

## Design decisions

- **D1 Blocks after the prose.** A `---room---` line, then `key: value` lines ([contracts/turn-blocks.md](./contracts/turn-blocks.md)). One parser module, pure, shared by turns and tests. The reply text shown to other members keeps the blocks, escaped.
- **D2 Added slots.** `room_rounds.added_slots` is appended in the same transaction that records the obligation or repair. Turn kinds `answer`, `repair`, `repair_close` join `open`, `reply`, `close`. `slotReady` treats planned slots then added slots as one sequence; an added slot goes directly after the slot that caused it (FR-010 B).
- **D3 Closing a round.** `completeRoundIfDone` also requires every obligation and repair of the round to be non-open. Every path that ends a slot without a reply (refused, failed, member left, stop) lapses the obligations it owed in the same transaction, so #15 can't return. A regression test runs the #15 scenarios with mechanics on.
- **D4 The ledger writer.** `lib/server/rooms/ledger.ts` is the only module that writes `room_claims`, `room_claim_events`, `room_obligations` and `room_repairs`; an import-boundary test enforces it (FR-026). It runs after a turn's message is saved, idempotently by message id.
- **D5 State notes are derived.** Built from the tables when the room or a member's view is rendered, never stored as messages, never a model call (FR-026, FR-027).
- **D6 Phases.** Runs: round 1 independent, rounds 2–3 building, then convergence. Owner rounds with mechanics on: building by default; the owner can start a convergence round from the room (a new option beside Discuss). Phase is written on the round at start.
- **D7 Adaptive stop.** `nextStep` gains a `settled` reason, checked after the goal and before the limits, from a pure function over the last rounds' settled-claim sets. It can only end a run.
- **D8 Overrides.** Only the owner can grant an override, from the room; the chair can request one in a block, which shows the owner a prompt. Each is written to `room_overrides`.
- **D9 Backchannel last.** A separate PR, behind the room's `backchannel` setting, waiting on FR-040.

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
├── blocks.ts            # parse and validate turn blocks (pure)
├── ledger.ts            # the only writer of claims, events, obligations, repairs
├── claim-rules.ts       # FR-015 transitions (pure)
├── state-note.ts        # fixed-schema note from the ledger (pure)
├── phases.ts            # phase of a round; devil's advocate rotation (pure)
├── speakers.ts          # added slots in slotReady
├── rounds.ts            # close rule with obligations; lapse on every slot end
├── turn.ts              # owed-turn instructions; call ledger after save
├── history-view.ts      # ledger summary, state note, owed-turn text
├── outcomes.ts          # settled-only conclusions, verbatim dissent, HOLD rule
├── backchannel.ts       # US6 only
└── runs/plan.ts         # settled end reason, phases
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
| 0   | #25 mandatory uptake (its own issue and PR)                                         | Prerequisite |
| 1   | Migration, block parser, room settings (off), ledger writer skeleton, boundary test | Foundation   |
| 2   | Obligations and added slots; close rule; #15 regression                             | US1 (P1)     |
| 3   | Claim lifecycle, ledger panel, view summary, outcome draft changes                  | US2 (P1)     |
| 4   | Repair turns and owner flag                                                         | US3 (P2)     |
| 5   | Facilitation modes, state notes, not-yet-heard-from, overrides, devil's advocate    | US4 (P2)     |
| 6   | Phases, `concede_because`, verbatim dissent, `settled` end reason                   | US5 (P2)     |
| 7   | Backchannel (after FR-040 is answered)                                              | US6 (P3)     |
| 8   | Threat rows and removal checks, synthetic replay (SC-001–SC-005), docs, live run    | Release      |

PRs 2 and 3 can swap. PR 5's devil's advocate is used by PR 6; if PR 6 lands first, rotation moves into it. If FR-003 is answered B or C, PR 1 sets the default and PR 8 checks existing room tests still pass with it on.

## Threat rows

Added to 009's threat model in PR 8; tests come with each PR.

| ID  | Risk                                                   | Control                                                        |
| --- | ------------------------------------------------------ | -------------------------------------------------------------- |
| RC1 | Planted text in a block acts beyond its fields         | D1 parser allow-list; escaped in views; FR-008                 |
| RC2 | Invented turn id or span moves state                   | Ids checked against the speaker's view; exact span match       |
| RC3 | A claim moves without evidence, or by a chair's say-so | D4 single writer; event requires evidence or a logged override |
| RC4 | Chair override unlogged                                | D8; `room_overrides` insert in the same transaction            |
| RC5 | Obligations or repairs lock a room                     | D3 lapse on every slot end; added-turn cap; Stop always wins   |
| RC6 | Reply content extends or steers a run                  | D7 can only end; limits checked first-class; 003 FR-019 test   |
| RC7 | A peer's claim becomes a member's evidence             | FR-018; existing grounding tests run with mechanics on         |
| RC8 | Backchannel overspends                                 | Charged to the run budget; skipped visibly; off by default     |

## Complexity Tracking

| Addition           | Why needed                                            | Simpler alternative rejected because                                           |
| ------------------ | ----------------------------------------------------- | ------------------------------------------------------------------------------ |
| Added slots        | Answers and repairs inside the round (FR-011, FR-022) | Deferring every answer to the next round leaves questions open across rounds   |
| Five ledger tables | Evidence for every move; audit of overrides           | One JSON column on the room can't enforce single answers or append-only events |
| Typed blocks       | Deterministic, provider-agnostic state                | An extractor model adds cost and its own errors (research R4)                  |
