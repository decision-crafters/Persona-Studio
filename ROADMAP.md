<!--
SYNC IMPACT REPORT
==================
Version change: 1.0.0 → 1.0.1
Bump rationale: PATCH — status transition (stage R2 in-progress → done) plus a wording
note; no new specs, decisions or open questions.

Changes this revision:
  - Status: stage R2 (001 US2) in-progress → done; entry 001 stays in-progress
  - Note on R2: T065–T067 shipped with R1 (debrief F1)
  - Note on R6: re-check transcript position on a narrow window (debrief F2)

Specs affected: 001
Open questions added/resolved: none

Previous revision (1.0.0, 2026-10-24): created spec entries 001–006, decisions
C-01..C-07, open questions Q1–Q4.

Notes: Harvested from .specify/memory/constitution.md, specs/001-grounded-persona-chat/
(spec.md Assumptions, tasks.md Notes) and the session that installed Spec Kit. No PRD
or ADR directory exists. Stage table follows the R0–Rn layout from the
tosin2013/invoice-exception-desk reference repo.
-->

# Persona Studio — Spec Roadmap

Living, non-binding map of the specs planned for Persona Studio. It is **not a
commitment to order or scope**. It keeps the decisions, outcomes and constraints
from the constitution and spec discussions so they are not lost before the spec that
needs them is written. Specs are scoped and clarified when they are started.
Foundations: the project [constitution](.specify/memory/constitution.md) (v1.0.0).

Status legend (lifecycle): **undecided** · **needs-info** · **planned** ·
**specced** · **in-progress** · **implemented** · **verified** · **deferred** ·
**abandoned**.

How agents use this file: run `/speckit-roadmap-brief` (Claude) or
`/speckit.roadmap.brief` (opencode) before implementing a stage, and the matching
`debrief` after. Only `speckit.roadmap.write` edits this file. The resume packet for
the active spec is [`specs/001-grounded-persona-chat/handoff.md`](specs/001-grounded-persona-chat/handoff.md).

---

## Stages

Owner is the accountable party; the reviewer approves stage exit.

| ID  | Objective (one line)                                                                                     | Spec / tasks                          | Depends on | Owner                       | Status    |
| --- | -------------------------------------------------------------------------------------------------------- | ------------------------------------- | ---------- | --------------------------- | --------- |
| R0  | Foundation: tooling, schema, owner sign-in, owner scoping, UI on mocks                                   | 001 Setup + Foundational (T001–T031)  | —          | Implementer (review: Tosin) | done      |
| R1  | MVP part 1: create a persona, ingest knowledge, get a cited answer                                       | 001 US1 (T032–T061)                   | R0         | Implementer (review: Tosin) | done      |
| R2  | MVP part 2: return to a conversation by its address, citations survive source changes                    | 001 US2 (T062–T070, T119)             | R1         | Implementer (review: Tosin) | done      |
| R3  | Live MCP tools with per-tool permissions and approval cards                                              | 001 US3 (T071–T087)                   | R1         | Implementer (review: Tosin) | planned   |
| R4  | Private memory the user controls (propose, accept, edit, delete)                                         | 001 US4 (T088–T097)                   | R1         | Implementer (review: Tosin) | planned   |
| R5  | Quick create, import/export, versions view, hard delete                                                  | 001 US5 (T098–T104, T118, T120, T121) | R1         | Implementer (review: Tosin) | planned   |
| R6  | Polish: settings, accessibility, secrets test, mock removal, deploy check, quickstart run                | 001 Phase 8 (T105–T117)               | R2–R5      | Implementer (review: Tosin) | planned   |
| R7  | Rooms: group chat with several personas, per-tool-call approvals in rooms                                | 002 (not yet specced)                 | R6         | Implementer (review: Tosin) | planned   |
| R8  | Later phases: persona-to-persona runs, shared memory and soul evolution, multi-user, workspace knowledge | 003–006                               | R7         | —                           | undecided |

### R0 — Foundation

- **Exit evidence:** `pnpm typecheck`, `pnpm lint`, unit and integration suites green; owner
  setup refuses a second sign-up (quickstart V1, SC-013).

### R1 — Cited answer (MVP part 1)

- **Exit evidence:** quickstart V2–V5 and V16; `tests/integration/chat-grounded.test.ts`,
  `ingestion.test.ts` and `tests/e2e/grounded-chat.spec.ts` green (SC-001, SC-002, SC-003).

### R2 — Conversation restore (MVP part 2)

- **Done 2026-10-24.** Debrief: `specs/001-grounded-persona-chat/roadmap-reviews/debrief-2026-10-24T1215.md`.
  T065–T067 (server-loaded transcript, redirect, conversation actions) had already shipped
  with R1; R2 added the tests, rename/delete, `getCitation` refresh and scroll anchoring.

- **In scope:** server-loaded transcripts, latest-conversation redirect, rename/delete,
  `getCitation` with `removed`/`changed` status, snapshot route, stopped-stream persistence,
  scroll preservation.
- **Out of scope:** tools (R3), memory (R4), sharing a conversation with another user (005).
- **Exit evidence:** quickstart V6, V7; `citation-snapshot`, `source-snapshot`, `chat-abort`
  integration tests and `tests/e2e/restore.spec.ts` green (SC-009, FR-013, FR-014, FR-017, FR-018).

### R3 — Live tools and approvals

- **Exit evidence:** quickstart V10, V11; fake MCP server tests cover auto read, decline
  (0 calls), approve (exactly 1 call), concurrent approvals and replay (SC-004).

### R4 — Private memory

- **Exit evidence:** quickstart V12; memory state machine and isolation tests green (SC-005, SC-012).

### R5 — Setup and portability

- **Exit evidence:** quickstart V2, V8, V13; retrieval isolation and hard-delete tests green (SC-005).

### R6 — Polish and release check

- **Carry-over from R2:** re-check that closing the source panel keeps the transcript
  position on a narrow window (with T110); the desktop test did not reproduce the original loss.

- **Exit evidence:** quickstart V1–V16 recorded in `specs/001-grounded-persona-chat/checklists/`;
  axe with zero serious/critical violations (SC-010); deploy to first cited answer under
  15 minutes (SC-011); secrets never leave the server (FR-025).

---

## Vision & End States

- A solo user can create several personas in minutes, give each its own knowledge, and get
  answers that cite exactly where they came from, or say plainly that they don't know.
- Every lasting change (a tool write, a memory, a persona edit) happens only with the
  owner's explicit approval, and the record of that approval is kept.
- Personas can later talk together in rooms and run tasks with each other, without giving
  up the grounding and approval guarantees of the one-to-one chat.
- The engine stays open source, self-hostable with one click on Vercel, and usable with
  one model provider key.

## Constraints & Decisions

- **C-01 — Grounded by default:** answers cite stored passages or state that the knowledge
  doesn't cover the question. Constitution III (non-negotiable).
- **C-02 — The user approves every lasting change:** write tools, memories and persona
  changes need an individual approval; there is no bulk accept. Constitution IV (non-negotiable).
- **C-03 — Single owner per deployment in phase 1:** every owned row carries `owner_id` so
  multi-user (005) can be added without a data migration. spec.md FR-029, FR-029a.
- **C-04 — Solo-first, add-ons off by default:** business add-ons (execution receipts,
  knowledge version verification, corporate workflows) are never required by the core.
  Constitution II.
- **C-05 — Provider-agnostic models:** Ollama Cloud is the default through an
  OpenAI-compatible adapter; no provider-specific code in core flows. Constitution VI.
- **C-06 — Tested trust boundaries:** allow-lists, approval gating, memory isolation and
  citation owner scoping need automated tests before merge. Constitution IX.
- **C-07 — Spec Kit is the workflow:** specify → plan → tasks → implement → converge;
  only committed artifacts cross an agent handoff. Integrations installed: Claude Code
  (default) and opencode.

## Planned Specs

### Phase 1

### 001 — Grounded persona chat [status: in-progress]

- **Description:** One-to-one chat with a single knowledge-grounded persona: knowledge
  ingestion, hybrid retrieval with citations, saved conversations, live MCP tools with
  approvals, private memory, import/export.
- **Outcome:** quickstart V1–V16 pass and SC-001 to SC-013 are met on a one-click deploy.
- **Scope (in):** user stories US1–US5 and Polish (stages R0–R6).
- **Scope (out):** rooms, persona-to-persona runs, shared memory, soul evolution,
  multi-user, Notion/Drive as indexed knowledge, localization.
- **Depends on:** none.
- **Governed by:** C-01 through C-07.
- **Spec dir:** specs/001-grounded-persona-chat/
- **Notes:** US1 and US2 are done (71 of 121 tasks). `components/room-chat.tsx` stays hidden behind
  `features.rooms=false` until 002.

### Phase 2

### 002 — Rooms [status: planned]

- **Description:** Group conversations where several personas take turns in one room.
- **Outcome:** a user can open a room with two or more personas; each reply is grounded
  in that persona's own knowledge, and tool calls use the same per-call approval cards as 001.
- **Scope (in):** room model and routes, turn-taking, moving `room-chat.tsx` from its single
  approval flag to per-tool-call approvals.
- **Scope (out):** autonomous runs without the user (003), shared memory (004).
- **Depends on:** 001.
- **Governed by:** C-01, C-02, C-06.
- **Notes:** deferred from 001 (tasks.md Notes, spec.md Assumptions).

### Later phases

### 003 — Persona-to-persona runs [status: undecided]

- **Description:** Personas work through a task together without a turn from the user, on durable workflows.
- **Outcome:** _to be defined_
- **Scope (in):** _to be defined_
- **Depends on:** 002.
- **Notes:** The constitution names durable workflows for multi-persona runs. How approvals
  pause a run is open (Q2).

### 004 — Shared memory and soul evolution [status: undecided]

- **Description:** Memory shared across personas, and persona changes proposed by the persona itself.
- **Outcome:** _to be defined_
- **Scope (in):** _to be defined_
- **Depends on:** 001 US4.
- **Governed by:** C-02.

### 005 — Multi-user accounts, sharing and roles [status: undecided]

- **Description:** More than one user per deployment, with sharing and roles.
- **Outcome:** _to be defined_
- **Scope (in):** _to be defined_
- **Depends on:** 001.
- **Governed by:** C-03, C-04.

### 006 — Workspace knowledge sources [status: undecided]

- **Description:** Notion, Google Drive and similar as indexed knowledge, not only as live tools.
- **Outcome:** _to be defined_
- **Scope (in):** _to be defined_
- **Depends on:** 001 US3.
- **Notes:** In 001 these are reachable only through live tools (spec.md clarification, V9).

## Open Questions

- **Q1** — Order after 002: is 003 (runs) or 005 (multi-user) next? Needs a decision from the maintainer.
- **Q2** — How does an approval pause and resume a persona-to-persona run (003)?
- **Q3** — Does shared memory (004) need a new approval UX, or does the 001 proposal card stretch to it?
- **Q4** — Which business add-ons, if any, get their own spec, and where do they live (separate package or repo)?

## Cross-Cutting Notes

- Package manager is pnpm 12.3.4 (`packageManager` in package.json). An older global pnpm
  fails on `pnpm-workspace.yaml`; use `npx -y pnpm@12.3.4 <script>` or corepack.
- `.specify/feature.json` is machine-local. Agents set `SPECIFY_FEATURE_DIRECTORY` and
  `SPECIFY_FEATURE_NO_PERSIST=1` instead.

---

**Version**: 1.0.1 | **Ratified**: 2026-10-24 | **Last Amended**: 2026-10-24
