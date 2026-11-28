<!--
Sync Impact Report (scratch material for human review; remove before committing)
- Version change: 1.0.0 → 1.0.1 (2026-11-28)
- Rationale: PATCH, wording only. Principle I names the downstream company generically ("the
  downstream organization (R13)") instead of by name, for the public release (R12 pre-public
  audit, release/pre-public-audit.md). No rule changes.
- Modified principles: I (wording only)

Previous: 1.0.0
- Version change: (template, unversioned) → 1.0.0
- Rationale: initial ratification; all principles and sections are new.
- Modified principles: none (first version)
- Added principles: I. Independent Open Source Governance; II. Solo-User-First Simplicity, Optional Add-ons;
  III. Grounded by Default; IV. The User Approves Every Lasting Change; V. Privacy Boundary: Public Engine, Private Data;
  VI. Provider-Agnostic Models; VII. Serverless-Friendly, Durable State; VIII. Accessible by Default;
  IX. Tested Behavior, Especially at Trust Boundaries
- Added sections: Technology & Platform Constraints; Development Workflow & Quality Gates; Governance
- Removed sections: none
- Templates requiring updates:
  - .specify/templates/plan-template.md: ⚠ pending (add "Constitution Check" gates I–IX once Spec Kit is initialized in the repo)
  - .specify/templates/spec-template.md: ✅ no change required
  - .specify/templates/tasks-template.md: ⚠ pending (tests are REQUIRED for trust-boundary stories per Principle IX)
- Follow-up TODOs:
  - TODO(LICENSE): repository has no LICENSE file yet; MIT is planned but not yet committed.
  - TODO(MAINTAINERS): name initial maintainers and a decision process in GOVERNANCE.md / MAINTAINERS.md.
-->

# Persona Studio Constitution

## Core Principles

### I. Independent Open Source Governance

Persona Studio is an independent open-source project (planned license: MIT) with its own
maintainership, roadmap, and decision process.

- No single company owns the project. The downstream organization (R13) participates as a contributor and
  reference adopter, with the same standing as any other contributor.
- Roadmap and design decisions are made in public (issues, discussions, specs in this
  repository), and accepted designs are recorded as specs under `specs/`.
- Ideas borrowed from other projects (for example the acnlabs/OpenPersona soul specification
  and its persona-knowledge skill) are reused as design inspiration only. Code is not copied
  unless its license permits and attribution is given.
- The public engine MUST remain fully usable without any private repository, service, or
  account owned by a contributor or adopter.

Rationale: contributors and adopters need to trust that the project will not be captured or
quietly closed.

### II. Solo-User-First Simplicity, Optional Add-ons

The default experience is for one person working alone. For example, a solo novelist MUST be
able to create three characters and start talking to them in a few minutes without learning
any business concepts.

- Core flows (create a persona, add knowledge, chat, approve changes) MUST NOT require
  organizations, roles, billing, workflows, or compliance features.
- Business-oriented capabilities (execution receipts, runtime or knowledge version
  verification, portable persona specs across providers, corporate workflows) MUST ship as
  optional add-ons or packages that are off by default. The core MUST NOT import them.
- Every new required field, setting, or step in a core flow needs written justification in the
  feature's plan. Default to YAGNI.
- The one-click "Deploy to Vercel" path MUST keep working with the minimum set of secrets
  documented in the README.

Rationale: simplicity drives adoption. Enterprise needs are served through extension, not
through added weight in the core.

### III. Grounded by Default (NON-NEGOTIABLE)

Personas answer from their own knowledge and tools, and they show their evidence.

- Any claim that comes from a persona's knowledge base or a tool result MUST carry a citation.
  The citation MUST resolve to the exact source passage or tool output, which the user can open
  and see highlighted.
- Personas MUST NOT fabricate sources, citations, or tool results. When the available evidence
  does not support an answer, the persona MUST say so and mark its reply as ungrounded or
  uncertain.
- Knowledge, memory, and tool access are scoped per persona. One persona MUST NOT read another
  persona's private knowledge or memory unless the user explicitly shares it.
- Citations and their target passages are stored with the message, so they still resolve after
  a reload or redeploy.

Rationale: grounding with verifiable citations is the product's main promise.

### IV. The User Approves Every Lasting Change (NON-NEGOTIABLE)

A persona can propose a change. Only the user can make it permanent.

- Tools that write, mutate, send, or spend MUST require explicit per-call user approval. The
  approval request names the persona making it, the tool and its source, and the exact
  arguments. Read-only tools can run automatically only when the user has allow-listed them for
  that persona.
- Tools not on a persona's allow-list MUST NOT be callable by that persona.
- Persona-initiated changes to memory and to identity ("soul") MUST be shown as proposals.
  Soul changes are presented as a before/after diff. The user can approve, edit, or reject each
  proposal, and every applied change MUST be versioned and reversible by rollback.
- Hard boundaries (constitution-level rules for a persona) can only be changed by the user,
  never by the persona.
- Autonomous or multi-persona runs MUST pause while an approval is pending and while the user
  is typing.

Rationale: users stay in control of what their personas do and what they become.

### V. Privacy Boundary: Public Engine, Private Data

The public repository holds the engine, never anyone's private material.

- Private credentials, API keys, proprietary knowledge, private persona configurations, and
  memories MUST NOT be committed upstream. This includes fixtures, seeds, logs, and screenshots.
- Secrets are read only from environment or secret stores, never from client-side code. The
  repository ships `.env.example` with placeholder values only.
- Private products (for example a private Persona Manager) live in separate repositories and
  consume the public engine through its published packages or interfaces. They MUST NOT require
  changes to the public engine that leak private concepts into it.
- Demo and sample data MUST be synthetic and clearly labeled.
- Private memory MUST NOT appear in shared contexts (rooms, exports, shared memory) without
  explicit user action.

Rationale: open-sourcing the engine must never expose users' or adopters' data.

### VI. Provider-Agnostic Models

Model access goes through a provider abstraction, with Ollama Cloud as the default.

- The default configuration MUST work with a single Ollama Cloud API key through an
  OpenAI-compatible endpoint. Other providers are optional and selected by configuration.
- Features MUST NOT depend on capabilities that only one vendor offers unless they degrade
  gracefully when that capability is missing (for example, no native tool calling or no
  embeddings endpoint).
- Model choice can be set per persona and per role (for example chat model, cheap director
  model, embedding model). Defaults are documented.

Rationale: users and self-hosters can choose providers based on cost, privacy, and capability.

### VII. Serverless-Friendly, Durable State

The application MUST run correctly on stateless, short-lived serverless functions.

- All durable state (personas, versions, rooms, conversations, messages, citations, memories,
  knowledge chunks, approvals, runs) lives in the database or object storage. Nothing is
  stored in process memory between requests.
- Long-running or multi-step work (ingestion, multi-persona runs) runs as resumable durable
  workflows or queued jobs with idempotent steps. Turn caps and token budgets are enforced on
  the server.
- Every primary screen has a stable URL (persona, conversation, room, editor, proposal), so it
  can be deep-linked, reloaded, and shared with oneself.
- Schema changes go through versioned migrations.

Rationale: this keeps one-click deploys and hosting cheap, and lets users continue work after
interruptions.

### VIII. Accessible by Default

- User interfaces MUST meet WCAG 2.2 AA. Every core flow MUST be fully keyboard operable, with
  visible focus and correct roles and labels.
- Information is never conveyed by color alone. Per-persona accent colors MUST be paired with a
  name, avatar, or text label.
- Streaming output, approval requests, and run state changes are announced through polite live
  regions. Motion respects `prefers-reduced-motion`.
- Primary screens remain usable from 360px wide up to large desktops and at 1280×800 with no
  hidden navigation.

### IX. Tested Behavior, Especially at Trust Boundaries

- Each user story in a spec has an independent acceptance test that maps to its acceptance
  scenarios.
- Automated tests are REQUIRED before merge for trust boundaries: tool allow-list enforcement,
  write-tool approval gating, private versus shared memory isolation, citation resolution,
  soul proposal apply and rollback, and turn and token budgets.
- Model-dependent behavior is tested against deterministic mock providers. Live-provider tests
  are optional and kept separate.
- CI runs type checking, linting, unit and integration tests, and an automated accessibility
  check on primary screens. Builds MUST NOT ignore type errors.

## Technology & Platform Constraints

- Reference stack (can change by amendment): Next.js App Router on Vercel; Vercel AI SDK for
  model, streaming, and tool calls; Ollama Cloud as the default provider through an
  OpenAI-compatible adapter (`https://ollama.com/v1`, `OLLAMA_API_KEY`); Postgres with vector
  search (Neon + pgvector) for durable state and retrieval; MCP clients over HTTP/SSE for live
  tools; durable workflows for multi-persona runs; queues for ingestion.
- UI is built from the existing v0-generated component set (shadcn-style primitives in
  `components/ui/`). Additional UI can be prototyped in v0 before backend work, but generated
  code MUST be split into route-level components with typed props before it is wired to data.
- Persona definitions follow a documented, versioned schema inspired by layered soul specs
  (soul, body, faculty, skill, constitution, evolution bounds). Import and export of that schema
  is the portability contract.
- Knowledge is organized so it can support categorized persona knowledge (for example facts,
  events, preferences, discoveries, voice) and evidence levels. Doing so MUST NOT add mandatory
  steps for solo users.

## Development Workflow & Quality Gates

- Spec-Driven Development with GitHub Spec Kit. The constitution is set once and amended as
  needed. Each feature goes through specify, then plan, then tasks, then implement, then
  converge. Clarify, checklist, and analyze are used for features that touch Principles III–V.
- Each feature lives in `specs/NNN-short-name/` with `spec.md`, `plan.md`, `tasks.md`, and plan
  outputs (`research.md`, `data-model.md`, `contracts/`, `quickstart.md`).
- Every plan includes a Constitution Check against Principles I–IX. Any violation is recorded
  with a justification in the plan's Complexity Tracking section.
- Pull requests describe which principles they touch, include tests per Principle IX, and keep
  private data out per Principle V. Changes to approval, memory, or tool permission behavior
  need review from at least one maintainer other than the author.

## Governance

- This constitution supersedes other project practices. Where a spec, plan, or pull request
  conflicts with it, the constitution wins until it is amended.
- Amendments are proposed by pull request that edits this file, includes a Sync Impact Report,
  and updates any affected templates or docs. They are accepted by maintainer consensus as
  defined in the project's governance document (TODO(MAINTAINERS)).
- Versioning follows semantic versioning. MAJOR for removing or redefining a principle, MINOR
  for a new principle or section or materially expanded guidance, PATCH for clarifications and
  wording.
- Compliance is reviewed in every plan's Constitution Check and in code review. Maintainers
  audit the open specs against this constitution at each minor release.

**Version**: 1.0.1 | **Ratified**: 2026-10-10 | **Last Amended**: 2026-11-28
