# Implementation Plan: Persona Generator

**Branch**: `014-persona-generator` | **Date**: 2026-11-22 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/014-persona-generator/spec.md`

## Summary

Add a guided path that turns the owner's prompt into a normal private persona, without loosening the existing persona-file contract. The usual path starts a 003 room run in a preinstalled Persona workshop (002) whose members are a builder plus three synthetic helpers. The builder can also run the same generator prompt in a one-to-one chat. In both paths, a draft is only a proposal. The owner's approval card is the sole save path: a valid draft (parse succeeds, unsupported list empty) creates the persona and any overflow knowledge files; a decline saves nothing. The proposal tool and decide action sit behind `PERSONA_PROPOSALS_REVIEWED`, which defaults to off until the owner's Q14 review of that slice is recorded.

Implementation reuses 002 rooms, 003 runs, the existing `parsePersonaFile` contract, and the proposal-card pattern already used for memory, artifacts, and similar tools. No new instructions field is added. Seed souls and examples in the repository are synthetic (C-13).

> **Owner decisions (2026-11-22)**: Q24 default 6 rounds (range 1–20); Q25 at the limit, show the draft with disagreements and let the owner approve a valid one, decline, or start again; Q26 four synthetic seed personas (Workshop Builder, Spark, Ground, Continuity) and a Persona workshop template, seeded on first use, resettable; Q27 knowledge files on the same card; Q28 create-only, version origin `generator`; Q29 workshop tools limited to votes, `propose_persona`, and 003's `report_goal_met` unless the owner later enables others. Recorded in `spec.md` Session 2026-11-22.

## Technical Context

**Language/Version**: TypeScript 5.x, Next.js 16 (App Router)

**Primary Dependencies**: AI SDK, existing room-run engine (003 / 007), existing persona parse (`lib/persona-format.ts`), Better Auth, Drizzle

**Storage**: Neon Postgres (Drizzle); proposal payloads in Vercel Blob (same drain pattern as other proposals); PGlite in integration tests

**Testing**: Vitest unit and PGlite integration tests; Playwright e2e; a unit test that ties `PERSONA_PROPOSALS_REVIEWED` to its review record

**Target Platform**: Vercel web app, same as the rest of Persona Studio

**Project Type**: Web application (single Next.js repo)

**Performance Goals**: SC-001 and SC-005 (workshop start to first round, and standalone create, in under 2 minutes)

**Constraints**: Constitution IV / C-02 / C-11 (no lasting persona change without the owner's card); C-13 (synthetic public content only); 002 member limit (2–5); 003 run limits; published field limits in `docs/persona-format.md`; gate off by default

**Scale/Scope**: One owner, four seed personas, one workshop run at a time per room, create-only in v1; 5 user stories, 5 PRs

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

- **I (Independent OSS governance)**: Public spec and seed copy only. No private brand records or prompts enter the repo.
- **II (Solo-user-first)**: Workshop and standalone paths are for the single owner. No multi-user sharing (005).
- **III (Grounded by default)**: Overflow is stored as knowledge files and retrieved as reference, not as unfenced instructions. The card says so.
- **IV (User approves every lasting change)**: Creating a persona is a lasting change. It happens only on the owner's approval of a valid draft they have seen (and may have edited).
- **V (Privacy boundary)**: All workshop data is owner-scoped and deleted with the owner, room, or seed persona.
- **VI (Provider-agnostic models)**: No new model vendor. Seed personas use the owner's usual chat model setting.
- **VII (Serverless-friendly, durable state)**: Proposals, votes, and creates are durable rows. The run itself is 003's durable engine.
- **VIII (Accessible by default)**: Cards, workshop start, and standalone chat meet SC-007.
- **IX (Tested behaviour at trust boundaries)**: Injection tests, validity tests, gate-off tests, and double-approve / double-propose tests are in the task list.

## Threat Rows (added to `specs/009-security-hardening/threat-model.md`)

These rows are listed here and added to the threat model in the polish PR, not in this docs PR.

| ID  | Threat                                                                                      | Control                                                                                           |
| --- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| PG1 | A pasted prompt or helper reply creates a persona without the owner's card                  | Only `decidePersonaProposal(approve)` on a valid draft creates anything; injection tests (SC-006) |
| PG2 | An invalid draft is approved by dropping unsupported fields                                 | Approve refuses unless parse succeeds with an empty unsupported list (FR-007, SC-003)             |
| PG3 | `propose_persona` writes a persona row                                                      | The tool writes only a `persona_proposals` row; create happens on approve                         |
| PG4 | The tool is offered, or a decide succeeds, while the reviewed gate is off                   | `PERSONA_PROPOSALS_REVIEWED` defaults false; tests lock the literal to the review record (FR-024) |
| PG5 | A member records a vote as another member, or a reply flips a vote                          | Votes are recorded as the speaking persona only; planted text cannot vote (FR-015, SC-006)        |
| PG6 | A generator proposal revises or overwrites an existing persona                              | v1 is create-only (FR-020); no target persona id on the proposal                                  |
| PG7 | Another owner can see or decide a proposal, or re-seed over someone else's personas         | Every query takes `ownerId` first; seed slugs are unique per owner                                |
| PG8 | Proposal blobs or knowledge drafts remain after the owner, room, or seed persona is deleted | Delete paths enqueue blob paths into `pending_file_deletions` and drain them (009 D3)             |

## Project Structure

### Documentation (this feature)

```text
specs/014-persona-generator/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/           # Phase 1
├── checklists/
└── tasks.md             # Phase 2
```

### Source Code (repository root, at implementation)

```text
lib/persona-format.ts                 # existing parse; wrap for "valid" = ok + empty unsupported
lib/server/db/schema.ts               # + origin value, proposal / vote tables, rate action
lib/server/mcp/policy.ts              # PERSONA_PROPOSALS_REVIEWED, propose_persona tool name
lib/server/workshop/                  # seed, start, votes, validate, propose, decide
lib/server/actions/workshop.ts        # withOwner actions
lib/server/chat/                      # register tools in the turn
app/(studio)/                         # workshop start entry on the personas library
components/workshop/                  # start form, approval card
tests/unit/persona-draft-valid.test.ts
tests/unit/persona-proposals-gate.test.ts
tests/integration/persona-proposals.test.ts
tests/integration/workshop-seed.test.ts
tests/integration/workshop-votes.test.ts
tests/integration/workshop-injection.test.ts
tests/e2e/persona-generator.spec.ts
```

## Suggested PR Slices

| PR  | Contents                                                                                         | Review Gate                                     |
| --- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| PR1 | Schema and migration (number at implementation time), types, validity helper, rate limits, seed  | normal                                          |
| PR2 | US1: start a workshop from a prompt, room from template, 003 run                                 | normal                                          |
| PR3 | US2 + US3 + votes: `propose_persona`, approval card, create-on-approve, knowledge overflow, gate | **Q14 review** (approval / persona create)      |
| PR4 | US4: standalone builder in one-to-one chat, same card                                            | normal (reuses the reviewed tool; no new write) |
| PR5 | US5 recovery, threat rows PG1–PG8 with removal checks, quickstart, docs                          | normal                                          |

PR3 is the single Q14 slice. The gate stays off on merge of PR3. A later, separate PR records the owner's review and turns `PERSONA_PROPOSALS_REVIEWED` on, as with the other proposal tools.

## Complexity Tracking

- Reuses 002 and 003 rather than inventing a second multi-persona engine.
- Reuses `parsePersonaFile` rather than a second validator.
- Adds no instructions field, so no change to the instruction / knowledge boundary beyond putting overflow in knowledge files the product already fences.
