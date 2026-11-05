# Implementation Plan: Grounded Persona Chat

**Branch**: `001-grounded-persona-chat` | **Date**: 2026-10-10 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-grounded-persona-chat/spec.md`

**Note**: This template is filled in by the `/speckit-plan` command. Its definition describes the execution workflow.

## Summary

Turn the v0 mockup (`tosin2013/Persona-Studio` @ `77c824c`) into a working single-owner app where one persona answers from its own knowledge with verifiable citations, uses allow-listed MCP tools with per-call approval for anything that isn't read-only, and keeps private memories only after the owner approves each one.

The work comes in four slices:

1. **Restructure the existing UI** into App Router routes with typed, prop-driven components (`ui-gaps.md` G1–G3), and turn TypeScript build errors back on.
2. **Add the backend.** Owner sign-in with Better Auth; Neon Postgres via Drizzle, with full-text search plus optional pgvector; private Vercel Blob uploads; ingestion through Vercel Queues, with an inline fallback.
3. **Add the chat route.** It uses AI SDK 7 `streamText`, with Ollama Cloud through `@ai-sdk/openai-compatible` as the default model. Retrieval happens on the server before the model is called. Citation markers are resolved into persisted `data-citation` and `source-document` parts. MCP tools come from `@ai-sdk/mcp` `createMCPClient` (HTTP/SSE), gated by `toolApproval`.
4. **Wire the remaining v0 surfaces** (G4–G11) to the real contracts.

**Verification finding**: Ollama Cloud has no embedding models, so retrieval falls back to keyword search when no embedding provider is set (research R2).

## Technical Context

**Language/Version**: TypeScript 5.7 (strict; `ignoreBuildErrors` removed). Node.js 24.x on Vercel; AI SDK 7 needs ≥ 22 and is ESM-only.

**Primary Dependencies**:

- Already in the repo: Next.js 16.4.0 (App Router, Turbopack, `proxy.ts`), React 19.2, Tailwind CSS 4.3, shadcn `base-nova` / `@base-ui/react`.
- Model and tools: `ai` ^7.0.137, `@ai-sdk/react` ^4.0.140, `@ai-sdk/openai-compatible` ^3.0.67, `@ai-sdk/mcp` ^2.0.73.
- Data: `drizzle-orm` ^0.45.4 / `drizzle-kit` ^0.31.11, `@neondatabase/serverless` ^1.2.0.
- Auth: `better-auth` ^1.7.7 + `@better-auth/drizzle-adapter` ^1.7.7.
- Vercel services: `@vercel/blob` ^2.8.1, `@vercel/queue` ^0.8.0.
- Parsing and validation: `unpdf` ^1.8.1, `@mozilla/readability` ^0.6.0 + `linkedom` ^0.18.13, `zod` ^4.6.5.

All versions were checked on npm on 2026-10-10 (research.md table).

**Storage**: Neon Postgres via the Vercel Marketplace (Vercel-managed integration; `DATABASE_URL` pooled, `DATABASE_URL_UNPOOLED` for migrations). Retrieval uses the `vector` extension (HNSW, `vector(1536)`) plus a generated `tsvector`/GIN column. Uploaded files go to a private Vercel Blob store.

**Testing**: Vitest 5 for unit tests, using `MockLanguageModelV4` / `MockEmbeddingModelV4` from `ai/test`. Integration tests use Vitest with PGlite + `@electric-sql/pglite-pgvector` (or a Neon branch in CI) and a fake MCP server built on `@modelcontextprotocol/sdk` 1.32. A small e2e suite uses Playwright 1.64 and `@axe-core/playwright` 4.13, with `AI_PROVIDER=mock`. Details are in research R13.

**Target Platform**: Vercel (Fluid compute, Node runtime). Self-hosting on any Node 24 host works with `INGESTION_MODE=inline` and `AI_GATEWAY_API_KEY` or `EMBEDDING_MODEL=none`.

**Project Type**: A single Next.js web application. UI and server live in one repo; there is no separate backend service.

**Performance Goals**:

- First token in ≤ 3 s for at least 90% of turns with a healthy provider (SC-007).
- Citation panel opens in ≤ 1 s for at least 95% (SC-006). It reads the persisted snapshot, with no model call.
- A 20-page text document is ready in ≤ 2 min for at least 90% (SC-008).
- Retrieval query (FTS + KNN + RRF) takes ≤ 150 ms p95 at phase 1 scale.

**Constraints**:

- Single owner (FR-029).
- No secrets in client bundles or prompts.
- MCP clients are opened and closed within each request.
- Chat route `maxDuration = 60`.
- Files ≤ 20 MB, ≤ 2,000 chunks per source.
- Ollama's OpenAI-compatible API does not support `tool_choice`, so the design must not depend on forced tool calls.
- The embedding dimension is fixed at 1536.

**Scale/Scope**: One owner, about 1–50 personas, about 10–200 sources per persona, up to 10⁵ chunks, and conversations up to a few hundred messages. About 8 screens: setup, sign-in, library, persona/chat, editor with 5 tabs, settings, and 2 hidden phase 2/4 placeholders.

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

Constitution v1.0.0 (`.specify/memory/constitution.md`).

| Gate   | Principle                               | What this plan does                                                                                                                                                                                                                                                                                                                                 | Pre-research              | Post-design               |
| ------ | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ------------------------- |
| G-I    | I. Independent open-source governance   | Everything is in the public repo. An MIT `LICENSE` is added (closes TODO(LICENSE)). No dependency on private services or repos. OpenPersona concepts (knowledge categories, L1–L4) appear only as optional schema fields designed from scratch, with no copied code                                                                                 | PASS                      | PASS                      |
| G-II   | II. Solo-user-first, optional add-ons   | Quick create needs only a name. A deploy needs one model key, the Neon + Blob integrations, and two generated secrets. Business add-ons are absent. Rooms and evolution stay hidden behind feature flags. The Deploy Button keeps working (research R14)                                                                                            | PASS                      | PASS                      |
| G-III  | III. Grounded by default                | Retrieval runs on the server before the model, with numbered passages. Invalid markers never become citations. Citation snapshots are persisted (FR-013/014). A `grounded` flag is set on each reply. Retrieval is filtered by persona and owner. Knowledge and tool text is marked as untrusted data                                               | PASS                      | PASS                      |
| G-IV   | IV. User approves every lasting change  | `toolApproval` requires `user-approval` for every tool except allow-listed read tools. The approval card names the persona. Tool calls are claimed so each runs at most once. Memory has a `proposed → accepted` state machine with no bulk accept. Boundaries are owner-only. New identity versions are created only by owner actions              | PASS                      | PASS                      |
| G-V    | V. Privacy boundary                     | Private Blob store. Secrets come only from env. Fixtures are synthetic. Exports exclude memory unless opted in and never include credentials. **One justified deviation**: MCP auth headers that the owner enters at runtime are stored encrypted in the DB (see Complexity Tracking)                                                               | PASS (with justification) | PASS (with justification) |
| G-VI   | VI. Provider-agnostic, Ollama default   | The default chat model is Ollama Cloud with a single `OLLAMA_API_KEY`. Model ids look like `provider:model`, so other AI SDK providers are optional. There is no dependence on `tool_choice`. Embeddings are optional and fall back to full-text search when missing (R2)                                                                           | PASS                      | PASS                      |
| G-VII  | VII. Serverless-friendly, durable state | All state lives in Postgres or Blob. Ingestion uses Queues with idempotent steps, or `after()` inline. Every screen has a stable URL (G1). Migrations are versioned with drizzle-kit. No caches live in process memory across requests                                                                                                              | PASS                      | PASS                      |
| G-VIII | VIII. Accessible by default             | G11 fixes. Live regions for streaming, approvals and status changes. Persona accent colors meet contrast rules and always come with a name. Axe runs in e2e (SC-010). Layout works at 1280×800 and 360 px                                                                                                                                           | PASS                      | PASS                      |
| G-IX   | IX. Tested behavior at trust boundaries | Automated tests cover the allow-list, approval gating and at-most-once execution, memory isolation and approval, citation resolution, and owner scoping. A mock provider keeps them deterministic. `ignoreBuildErrors` is removed. CI runs typecheck, lint, unit, integration, then e2e with axe. Soul rollback and turn budgets are N/A in phase 1 | PASS                      | PASS                      |

**Result**: All gates pass. There is one documented deviation under Principle V; no unjustified violations. Re-checked after Phase 1 design (data-model.md, contracts/) with no change.

## Project Structure

### Documentation (this feature)

```text
specs/001-grounded-persona-chat/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── contracts/           # Phase 1 output (/speckit-plan command)
│   ├── README.md
│   ├── http-routes.md
│   ├── server-actions.md
│   ├── chat-stream.md
│   ├── queue-messages.md
│   └── ui-message-types.ts
├── checklists/requirements.md   # from /speckit-specify, re-validated by /speckit-clarify
├── ui-gaps.md           # non-standard helper: v0 prompt chunks
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)

```text
app/
├── layout.tsx                         # existing (dark theme, Analytics)
├── globals.css                        # existing design tokens/classes, kept
├── (auth)/
│   ├── setup/page.tsx                 # first-run owner creation (only while no owner exists)
│   └── sign-in/page.tsx
├── (studio)/
│   ├── layout.tsx                     # sidebar + top bar extracted from components/persona-studio.tsx
│   ├── page.tsx                       # persona library (was view==='library')
│   ├── personas/
│   │   ├── new/page.tsx               # quick create → full editor
│   │   └── [personaId]/
│   │       ├── page.tsx               # redirects to latest or new conversation
│   │       ├── chat/[conversationId]/page.tsx
│   │       ├── edit/page.tsx          # ?tab=soul|knowledge|memory|tools|boundaries|versions; danger zone (delete)
│   │       └── actions.ts
│   ├── settings/page.tsx
│   ├── rooms/page.tsx                 # hidden placeholder (features.rooms=false)
│   └── evolution/page.tsx             # hidden placeholder (features.evolution=false)
└── api/
    ├── auth/[...all]/route.ts         # Better Auth
    ├── chat/route.ts                  # contracts/chat-stream.md
    ├── knowledge/upload/route.ts      # Blob handleUpload
    ├── knowledge/sources/[sourceId]/file/route.ts
    ├── knowledge/sources/[sourceId]/versions/[version]/snapshot/route.ts   # whole-document view (FR-011)
    ├── queues/knowledge-ingest/route.ts   # private consumer (vercel.json trigger)
    └── health/route.ts
proxy.ts                               # Next 16: cookie-presence redirect only

components/
├── ui/                                # existing shadcn primitives (slider/tooltip now used)
├── shell/{studio-sidebar,studio-topbar}.tsx
├── library/{persona-card,persona-grid,quick-create-dialog}.tsx
├── chat/{chat-page,chat-header,conversation-list,transcript,message-item,citation-chip,
│         source-panel,approval-card,memory-proposal-card,composer}.tsx
├── editor/{persona-editor,soul-tab,knowledge-tab,memory-tab,tools-tab,boundaries-tab}.tsx
├── room-chat.tsx                      # moved group logic from studio-chat.tsx, hidden
└── evolution-review.tsx               # moved from studio-editor.tsx, hidden

lib/
├── types.ts                           # client-safe DTOs (replaces Persona in lib/personas.tsx)
├── chat/types.ts                      # = contracts/ui-message-types.ts
├── mock-data.ts                       # demo fixtures for G1–G3 stage (synthetic)
├── utils.ts                           # existing cn()
└── server/                            # 'server-only'
    ├── auth.ts, require-owner.ts
    ├── db/{client.ts,schema.ts}       # drizzle neon-http + neon-serverless pool
    ├── repos/{personas,knowledge,tools,memory,conversations,citations,tool-calls}.ts
    ├── actions/*.ts                   # contracts/server-actions.md
    ├── ai/{providers.ts,instructions.ts,retrieval.ts,citations.ts,memory-tool.ts}
    ├── mcp/{client.ts,policy.ts,fingerprint.ts}
    ├── ingestion/{ingest.ts,parse-pdf.ts,parse-markdown.ts,parse-text.ts,fetch-url.ts,chunk.ts,embed.ts}
    ├── blob.ts, queue.ts, crypto.ts, ssrf.ts
drizzle/                               # generated SQL migrations (0000_vector_extension.sql custom)
drizzle.config.ts
vercel.json                            # queue trigger for app/api/queues/knowledge-ingest
.env.example                           # see quickstart.md
tests/
├── unit/          # chunk, citations parser, rrf, mcp policy, ssrf, memory states, import mapping, crypto
├── integration/   # pglite repos + owner scoping, retrieval isolation, ingestion idempotency,
│                  # tool-call claim, chat route with mock model + fake MCP server
├── e2e/           # playwright: grounded-chat.spec.ts, approvals.spec.ts, memory.spec.ts, a11y.spec.ts
├── fixtures/      # lighthouse.txt, orchard.md, small.pdf (synthetic)
└── fake-mcp/server.ts
```

Files removed or replaced:

- `components/persona-studio.tsx` → split into the route layout and pages.
- `components/studio-chat.tsx` → split into `components/chat/*` and `room-chat.tsx`.
- `components/studio-editor.tsx` → split into `components/editor/*` and `evolution-review.tsx`.
- `lib/personas.tsx` and `lib/persona-context.ts` → `lib/types.ts` and `lib/mock-data.ts`. `Portrait` becomes props-driven.
- `components/persona-context-panel.tsx` → `components/chat/source-panel.tsx`, plus persona context tabs.

**Structure Decision**: A single Next.js App Router project, keeping the existing root layout (`app/`, `components/`, `lib/`) and the `@/*` alias from `tsconfig.json`. There is no `src/` move and no separate backend, because Route Handlers and Server Actions cover all contracts. Server-only code lives under `lib/server/` and is guarded by `import 'server-only'`.

Work is delivered in this order, which `/speckit-tasks` should keep:

1. **Foundation**: re-enable type checking (remove `ignoreBuildErrors`, add `typecheck` and `lint` scripts, fix the errors this exposes). Rename the package, drop `cn`, add `engines.node 24.x`, LICENSE, `.env.example`, and CI.
2. **UI restructure on mock data** (G1 routes, G2 types and mock module, G3 chat split), with no backend yet. It can be generated with the v0 prompts in `ui-gaps.md`.
3. **Data and auth**: Drizzle schema and migrations, Better Auth owner bootstrap, `requireOwner`, owner-scoped repos, and the integration test harness.
4. **Knowledge ingestion**: Blob upload, URL add, Queues or inline, parsers, chunking, full-text search, optional embeddings. Wire G6.
5. **Grounded chat (US1/US2 MVP)**: providers, retrieval, instructions, citations, persistence. Wire G4 and the conversation list. Run e2e V3–V7.
6. **Tools (US3)**: MCP sources, discovery, policy, approval round-trip, claim, drift. Wire G5 and G7.
7. **Memory (US4)**, then **quick create and import/export (US5)**, then **settings, accessibility and the Deploy Button** (G8–G11, R14).

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

| Violation                                                                                                                                                                                                                                                                                      | Why Needed                                                                                                                                                            | Simpler Alternative Rejected Because                                                                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Principle V ("Secrets are read only from environment or secret stores"): per-tool-source MCP auth headers are stored in Postgres, encrypted with AES-256-GCM. The key comes from the `APP_ENCRYPTION_KEY` env var, and the encrypted values are never returned to the client or put in prompts | The owner adds MCP servers at runtime through the UI (FR-019), for each persona. Env vars can't hold an unbounded, user-managed set of credentials without a redeploy | Env-only credentials need a redeploy for every new tool source, which breaks the solo-first flow (Principle II). An external secret manager (for example Vault) adds a required service, against the single-key deploy. OAuth `authProvider` flows still need token storage and are deferred to a later phase |

## Implementation decisions

- **2026-11-03 (R3 start, owner decisions):**
  - Every live tool call, read included, needs an approval card in R3. `toolApproval` returns `user-approval` for every exposed tool; `auto` is not offered (spec clarification 2026-11-03, FR-021 note).
  - Write and unknown tools are listed but locked `off` and never exposed to the model until a written security review exists. Write approvals move to a later stage.
  - The fake MCP server (T075) is hand-written JSON-RPC over Streamable HTTP (`application/json` responses) instead of `@modelcontextprotocol/sdk`, which research lists but was never installed. This avoids a new dependency (handoff STOP rule).
  - R3 ships as stacked PRs in task groups, each with green CI, merged only after the owner's review.

- **2026-11-05 (R4 start, owner decisions on the R4 brief; ROADMAP C-12):**
  - `propose_memory` is exempt from the tool approval card by exact name; the memory
    proposal card is its approval. Tools without an MCP policy otherwise stay denied.
  - `MemoryProposalPartData` gains the origin message id and a `similarExists` flag
    (additive contract change).
  - `deleteMemory` is a soft delete to `deleted`, as in data-model.md.
  - Chat wiring goes in `lib/server/chat/handle-chat.ts` / `lib/server/chat/tools.ts`, not
    `app/api/chat/route.ts` (T094); memory actions use the service + thin action split.
  - As built (R4): the pure state machine, input schemas and the similar-memory check
    live in `lib/memory-states.ts`, shared by the repo, the service and the UI. The exact
    exemption is `chatApprovalFor` in `lib/server/mcp/policy.ts`. Accepted memories reach
    the model through the existing `<memories>` block; a new `<memory>` section tells it how
    to propose (one per reply, never secrets, never claim it saved). The tool caps itself at
    3 proposals per reply. Proposal cards don't lock the composer (an unanswered proposal
    just stays pending, spec edge case). A reopened conversation refreshes card status from
    `memory_items` like citations; a deleted memory's card reads "Saved to memory" (the
    Memory tab is the source of truth). The Memory tab (`components/memory-panel.tsx`) and
    the context panel read `listMemory` for saved personas; demo personas keep local data.
