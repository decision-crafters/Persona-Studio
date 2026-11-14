---
description: "Task list for Phase 1: Grounded Persona Chat"
---

# Tasks: Grounded Persona Chat

**Input**: Design documents from `/specs/001-grounded-persona-chat/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md, ui-gaps.md, `.specify/memory/constitution.md`

**Tests**: REQUIRED. Constitution Principle IX makes automated tests mandatory before merge for the trust boundaries in this feature: tool allow-list enforcement, write-tool approval gating, memory isolation and approval, citation resolution and owner scoping (SC-004, SC-005, SC-012, SC-013). Each user story phase lists its tests first; write them, see them fail, then implement.

**Organization**: Tasks are grouped by user story so each story can be implemented and tested on its own.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: The user story the task belongs to (US1–US5). Setup, Foundational and Polish tasks have no story label
- Every task names the exact file path it creates or changes

## Current state (2026-10-24)

- **Done: Setup, Foundational, US1 and US2 (stages R0–R2 in `ROADMAP.md`).** Next is US3 (R3). Agents resume from `handoff.md` in this folder.
- US2 notes: T065–T067 were already in place from the US1 wiring (server-loaded transcript, latest-or-create redirect, conversation actions and `getCitation`). The US2 tests passed on first run against them, so each one was checked by breaking the code it covers and watching it fail. T070's e2e check passes with and without the fix at 1280×800; the original position loss did not reproduce there, so the test guards against regressions but doesn't prove the fix.

## Earlier state (2026-10-18)

- The UI is done through ui-gaps G1–G5 on mock data: App Router routes under `app/(studio)/`, typed DTOs in `lib/types.ts`, fixtures in `lib/mock-data.ts`, a mock streaming hook in `lib/mock-chat.ts`, mock tool-call transitions in `lib/tool-calls.ts`, session state in `components/studio-provider.tsx`. Citation chips, the source panel (`components/persona-context-panel.tsx`) and approval cards (`components/chat/tool-call-card.tsx`) render the contract shapes from `contracts/ui-message-types.ts`.
- **Backend tasks replace the mocks behind these components. They do not rebuild the UI.** Where a component reads from `useStudio()`/`useMockChat()`, the task swaps that source for a Server Component prop, a Server Action or `useChat`, and keeps the markup.
- Remaining UI gaps G6–G11 appear only inside the story that needs them.
- Round 2 deferrals included below: composer lock while an approval is pending (T076), local-time display (T113), and room chat moving to the new approval flow (phase 2, out of scope; see Notes).
- `ignoreBuildErrors` is already removed and `tsc --noEmit` is clean. Tests currently run with `tsx --test` (node:test); plan.md targets Vitest, so T005 migrates them.

## Path conventions

Single Next.js App Router project at the repository root (plan.md "Structure Decision"): `app/`, `components/`, `lib/`, `lib/server/` (server-only), `drizzle/`, `tests/{unit,integration,e2e,fixtures,fake-mcp}/`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project hygiene, tooling and configuration that every later phase uses.

- [x] T001 Rename the package to `persona-studio`, remove the unused `cn` dependency, add `"engines": { "node": "24.x" }` and keep `"packageManager": "pnpm@…"` as the package manager of record in `package.json`
- [x] T002 [P] Add `typecheck` (`tsc --noEmit`), `lint`, `test:unit`, `test:integration`, `test:e2e` and widen `format`/`format:check` to `app components lib tests specs` in `package.json`
- [x] T003 [P] Add an MIT license (closes constitution TODO(LICENSE)) in `LICENSE`
- [x] T004 [P] Configure ESLint (Next core-web-vitals + `jsx-a11y`) in `eslint.config.mjs`
- [x] T005 Add Vitest 5 and migrate `tests/mock-data.test.mjs` and `tests/tool-calls.test.mjs` to `tests/unit/*.test.ts` with config in `vitest.config.ts`
- [x] T006 [P] Add Playwright 1.64 with `@axe-core/playwright` and an `AI_PROVIDER=mock` web server config in `playwright.config.ts`
- [x] T007 [P] Write `.env.example` with every variable from quickstart.md (placeholders only), including `OLLAMA_API_KEY` and a commented note that `OLLAMA_CLOUD_API_KEY` is accepted as an alias (see T018), in `.env.example`
- [x] T008 [P] Add CI running `pnpm install --frozen-lockfile`, format check, typecheck, lint, unit, integration and e2e (with axe) on Node 24 in `.github/workflows/ci.yml`
- [x] T009 [P] Document the Vercel target in `docs/deploy.md`: team `decision-crafters-projects` is on Pro (Fluid compute, functions up to 800 s); the chat route keeps `maxDuration = 60` per plan.md, and the queue consumer may use up to 800 s with `visibilityTimeoutSeconds: 600`
- [x] T010 [P] Install the backend dependencies from plan.md "Primary Dependencies" with pnpm (`ai`, `@ai-sdk/react`, `@ai-sdk/openai-compatible`, `@ai-sdk/mcp`, `drizzle-orm`, `drizzle-kit`, `@neondatabase/serverless`, `better-auth`, `@better-auth/drizzle-adapter`, `@vercel/blob`, `@vercel/queue`, `unpdf`, `@mozilla/readability`, `linkedom`, `zod`, `server-only`) and commit `pnpm-lock.yaml`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Data, auth, owner scoping, provider config and the test harness. No user story can start until this phase is complete.

**⚠️ CRITICAL**: All user stories depend on this phase.

### Tests for the foundation (write first, must fail)

- [x] T011 [P] Integration test: every repository call with the wrong `ownerId` returns nothing and every write is refused (SC-013, FR-029a) in `tests/integration/owner-scoping.test.ts`
- [x] T012 [P] Integration test: first sign-up becomes owner, second sign-up is refused, unauthenticated Server Actions and `POST /api/chat` return 401 (FR-029, V1) in `tests/integration/auth-owner.test.ts`
- [x] T013 [P] Unit test: provider factory picks Ollama from `OLLAMA_API_KEY` or `OLLAMA_CLOUD_API_KEY`, reports `missing` when neither is set, and refuses `AI_PROVIDER=mock` when `VERCEL_ENV=production` in `tests/unit/providers.test.ts`
- [x] T014 [P] Unit test: AES-256-GCM secret encryption round-trip and tamper detection in `tests/unit/crypto.test.ts`

### Implementation

- [x] T015 Define the Drizzle schema for every table in data-model.md (`deployment`, `workspace_settings`, `personas`, `persona_versions`, `knowledge_sources`, `knowledge_source_versions`, `knowledge_chunks`, `tool_sources`, `tools`, `conversations`, `messages`, `citations`, `tool_calls`, `memory_items`) with `owner_id` on every owned row and `ON DELETE CASCADE` from `personas` per data-model.md (hard delete, FR-002) in `lib/server/db/schema.ts`
- [x] T016 Configure drizzle-kit (unpooled URL) in `drizzle.config.ts` and add the custom `vector` extension migration plus generated migrations in `drizzle/0000_vector_extension.sql`
- [x] T017 [P] Create the Neon HTTP client and pooled client in `lib/server/db/client.ts`
- [x] T018 [P] Implement the provider factory: Ollama Cloud via `@ai-sdk/openai-compatible` (`OLLAMA_BASE_URL`, `OLLAMA_MODEL`), reading `OLLAMA_API_KEY ?? OLLAMA_CLOUD_API_KEY`, optional extra providers, embeddings (Gateway / OpenAI-compatible / none) and the guarded mock provider in `lib/server/ai/providers.ts`
- [x] T019 [P] Implement AES-256-GCM helpers keyed by `APP_ENCRYPTION_KEY` in `lib/server/crypto.ts`
- [x] T020 Configure Better Auth (email + password) with the Drizzle adapter and the owner-bootstrap hook that sets `deployment.owner_id` once and refuses later sign-ups (`OWNER_EMAIL` optional) in `lib/server/auth.ts`
- [x] T021 Mount the auth handler in `app/api/auth/[...all]/route.ts`
- [x] T022 Implement `requireOwner()` (session → owner id or 401) in `lib/server/require-owner.ts`
- [x] T023 [P] Add the shared `ActionResult<T>` type and error codes from contracts/README.md in `lib/server/actions/result.ts`
- [x] T024 [P] Build first-run setup (only while no owner exists) in `app/(auth)/setup/page.tsx`
- [x] T025 [P] Build sign-in in `app/(auth)/sign-in/page.tsx`
- [x] T026 Add cookie-presence redirects (no owner → `/setup`, no session → `/sign-in`) in `proxy.ts`
- [x] T027 Implement the owner-scoped personas repository in `lib/server/repos/personas.ts`
- [x] T028 [P] Implement `GET /api/health` (no secrets, reports `chatProvider`, `embeddings`, `ingestion`) in `app/api/health/route.ts`
- [x] T029 Replace the mock data source in the studio layout: load the owner's personas (and viewer name) in a Server Component and pass them to `StudioProvider` instead of `mockData` in `app/(studio)/layout.tsx`
- [x] T030 [P] Add the PGlite + pgvector integration harness (migrate, seed synthetic owner) in `tests/integration/setup.ts`
- [x] T031 [P] Add synthetic fixtures `lighthouse.txt` (contains "the lamp was relit in 1923"), `orchard.md` and `small.pdf` in `tests/fixtures/`

**Checkpoint**: Owner can sign in, the library renders from Postgres, and owner scoping is proven by tests.

---

## Phase 3: User Story 1 - Create a persona and get a cited answer (Priority: P1) 🎯 MVP

**Goal**: A persona created with only a name, given a document, answers in its own voice with numbered citations that open the highlighted passage.

**Independent Test**: From an empty workspace, create a persona, upload `tests/fixtures/lighthouse.txt`, wait for Ready, ask "When was the lamp relit?" The reply cites `[1]`, and the chip opens the panel with the passage highlighted (quickstart V2–V5).

### Tests for User Story 1 (write first, must fail)

- [x] T032 [P] [US1] Unit test: chunker keeps page and heading boundaries and overlap, caps at `KNOWLEDGE_MAX_CHUNKS` in `tests/unit/chunk.test.ts`
- [x] T033 [P] [US1] Unit test: citation marker parser handles `[n]`, `[Tn]`, invalid markers and markers split across stream deltas in `tests/unit/citations.test.ts`
- [x] T034 [P] [US1] Unit test: RRF merge of FTS and vector results with the relevance floor in `tests/unit/rrf.test.ts`
- [x] T035 [P] [US1] Unit test: SSRF URL guard (https only, private ranges, redirects) and workspace-host refusal with hint `use_tool_source` in `tests/unit/ssrf.test.ts`
- [x] T036 [P] [US1] Integration test: ingestion is idempotent on redelivery and a failed parse sets `failed` with a reason in `tests/integration/ingestion.test.ts`
- [x] T037 [P] [US1] Integration test: chat route with the mock model streams a reply, persists `data-citation` snapshots, and marks an uncovered question `grounded: false` with no citations (FR-010, FR-012) in `tests/integration/chat-grounded.test.ts`
- [x] T038 [P] [US1] E2E: setup → quick create → upload → Ready → ask → chip → highlighted passage (V2–V5) in `tests/e2e/grounded-chat.spec.ts`

### Implementation for User Story 1

- [x] T039 [P] [US1] Implement `createPersona` (name only, next free preset avatar and accent, default boundaries, `persona_versions` v1) and `updatePersona` (new version only when an identity field changes) in `lib/server/actions/personas.ts`
- [x] T040 [US1] Wire the editor and `/personas/new` to `createPersona`/`updatePersona` instead of `savePersona` in mock state, block empty names and warn on duplicates in `components/studio-editor-route.tsx`
- [x] T041 [P] [US1] Implement the owner-scoped knowledge repository (sources and chunks) in `lib/server/repos/knowledge.ts`
- [x] T042 [P] [US1] Implement parsers in `lib/server/ingestion/parse-pdf.ts`, `lib/server/ingestion/parse-text.ts` and `lib/server/ingestion/parse-markdown.ts`
- [x] T043 [P] [US1] Implement URL fetch with Readability and the SSRF guard in `lib/server/ingestion/fetch-url.ts` and `lib/server/ssrf.ts`
- [x] T044 [P] [US1] Implement the chunker with locations (`p. 4`, `§ Heading › Sub`) in `lib/server/ingestion/chunk.ts`
- [x] T045 [P] [US1] Implement optional embeddings (dimension 1536, `EMBEDDING_MODEL=none` → skip) in `lib/server/ingestion/embed.ts`
- [x] T046 [US1] Implement the idempotent ingest pipeline (parse → write the extracted-text snapshot to Blob `snapshots/{ownerId}/{personaId}/{sourceId}/v{version}.txt` and a `knowledge_source_versions` row → chunk with offsets into that snapshot → embed → mark ready with `passage_count`) in `lib/server/ingestion/ingest.ts`
- [x] T047 [US1] Implement enqueue vs inline `after()` by `INGESTION_MODE` in `lib/server/queue.ts`
- [x] T048 [US1] Add the private queue consumer with `visibilityTimeoutSeconds: 600` in `app/api/queues/knowledge-ingest/route.ts` and its trigger (`maxDeliveries: 5`, `maxDuration` up to 800 s on Pro) in `vercel.json` _(Consumer implemented; the trigger is opt-in with `INGESTION_MODE=queue` and documented in docs/deploy.md, because ingestion defaults to inline.)_
- [x] T049 [P] [US1] Implement the Blob `handleUpload` route (path check, allowed types, size limit) in `app/api/knowledge/upload/route.ts` and helpers in `lib/server/blob.ts`
- [x] T050 [US1] Implement knowledge actions `registerUploadedSource`, `addUrlSource`, `retrySource`, `refreshUrlSource`, `replaceSource`, `removeSource`, `listSources` in `lib/server/actions/knowledge.ts`
- [x] T051 [US1] G6: replace the demo Knowledge tab with real ingestion states (queued, processing, ready · N passages, failed with reason and Retry/Remove/Replace), an `accept` list of PDF/TXT/MD, URL add with the workspace-link hint, polling while not ready, in `components/studio-editor.tsx`
- [x] T052 [P] [US1] Implement hybrid retrieval (FTS + KNN + RRF, persona- and owner-filtered, top 8, lexical fallback) in `lib/server/ai/retrieval.ts`
- [x] T053 [P] [US1] Implement the instruction builder (soul, non-overridable boundaries, accepted memories, numbered untrusted passages, citation and uncertainty rules, tool policy) in `lib/server/ai/instructions.ts`
- [x] T054 [P] [US1] Implement the citation marker parser and snapshot builder (`CitationPartData`, invalid markers dropped) in `lib/server/ai/citations.ts`
- [x] T055 [P] [US1] Copy `contracts/ui-message-types.ts` into `lib/chat/types.ts` with matching zod `dataSchemas` and `metadataSchema`, and make `lib/types.ts` re-export `PersonaUIMessage` instead of its structural `Message` subset _(`lib/types.ts` re-exports the contract types; the transcript still renders a view model built by `lib/chat/to-view.ts`.)_
- [x] T056 [P] [US1] Implement owner-scoped conversations, messages and citations repositories in `lib/server/repos/conversations.ts` and `lib/server/repos/citations.ts`
- [x] T057 [US1] Implement `POST /api/chat` per contracts/chat-stream.md steps 1–10 (validate, 424 when no provider, retrieve, instructions, stream, persist citations and metadata, abort → `stopped`) in `app/api/chat/route.ts`
- [x] T058 [US1] Replace `useMockChat` with `useChat` + `DefaultChatTransport` (send only the newest message) behind the same `ChatController` interface in `lib/chat/use-persona-chat.ts`, and switch `components/studio-chat.tsx` to it
- [x] T059 [US1] Render the `source-document` and `data-retrieval` parts as a collapsed "Searched N sources" row in `components/chat/message-item.tsx`
- [x] T060 [US1] Show the "Not grounded in this persona's knowledge" badge from `metadata.grounded` and partial/failed/stopped states with Retry in `components/chat/message-item.tsx`
- [x] T061 [US1] Add "View whole document" (FR-011, clarification 2026-10-18): implement `GET /api/knowledge/sources/[sourceId]/versions/[version]/snapshot` and `getSourceSnapshot` in `app/api/knowledge/sources/[sourceId]/versions/[version]/snapshot/route.ts`, and a document viewer in the source panel that loads the snapshot for the citation's source version and scrolls to and highlights the cited passage (URL and file sources alike; still works after the source is removed) in `components/persona-context-panel.tsx`

**Checkpoint**: US1 works end to end with a real persona, document and model (or the mock provider).

---

## Phase 4: User Story 2 - Return to a conversation by its address (Priority: P1)

**Goal**: Every conversation, with its citations, reloads exactly from its URL in a new session.

**Independent Test**: Hold a cited conversation, copy the URL, open it in a new signed-in window: the transcript and every chip's passage load (quickstart V6, V7).

### Tests for User Story 2 (write first, must fail)

- [x] T062 [P] [US2] Integration test: a citation snapshot survives source deletion and replacement, and `getCitation` computes `status` `removed`/`changed` (FR-013, FR-014) in `tests/integration/citation-snapshot.test.ts`
- [x] T119 [P] [US2] Integration test: the snapshot route returns the captured text for a citation's source version after the source is replaced or removed, and 404s for another owner (FR-011, FR-014) in `tests/integration/source-snapshot.test.ts`
- [x] T063 [P] [US2] Integration test: a stopped stream is persisted once with `status: 'stopped'` and never duplicated on return in `tests/integration/chat-abort.test.ts`
- [x] T064 [P] [US2] E2E: reload and new-window restore, browser back/forward across library, editor and conversation (V6, V7, SC-009) in `tests/e2e/restore.spec.ts`

### Implementation for User Story 2

- [x] T065 [US2] Load the conversation and its persisted messages server-side and pass them as initial messages instead of the mock store in `app/(studio)/personas/[personaId]/chat/[conversationId]/page.tsx` and `components/studio-chat-route.tsx`
- [x] T066 [US2] Redirect to the latest conversation or create one with `createConversation` in `app/(studio)/personas/[personaId]/page.tsx` and `components/persona-redirect.tsx`
- [x] T067 [US2] Implement `createConversation`, `renameConversation`, `deleteConversation` and `getCitation` in `lib/server/actions/conversations.ts`
- [x] T068 [US2] Add rename and delete (with confirmation) to the conversation list, sourced from the server, in `components/chat/conversation-list.tsx`
- [x] T069 [US2] Open citations through `getCitation` so the panel shows the recomputed status (`removed` banner, `changed` banner with "View current") in `components/studio-chat.tsx`
- [x] T070 [US2] Preserve the transcript scroll position when the source panel closes (US1 scenario 3) in `components/chat/transcript.tsx`

**Checkpoint**: US1 + US2 together are the MVP.

---

## Phase 5: User Story 3 - Connect live tools with permissions and approvals (Priority: P2)

**Goal**: The owner connects an MCP source, sets per-tool permissions; read tools run automatically and are cited; write tools wait for an approval card and run at most once.

**R3 scope (spec clarification 2026-11-03)**: every tool call, read included, waits for an approval card and runs at most once after approval; a declined call stays declined. Only read tools can be enabled (`approval` or `off`; `auto` is not offered). Write and unknown tools are listed but locked `off` and never reach the model until the security review exists. Credentials stay encrypted server-side (`APP_ENCRYPTION_KEY`) and never reach the client. The fake MCP server is hand-written JSON-RPC over HTTP, so no new dependency is needed (plan.md, Implementation decisions 2026-11-03).

**Independent Test**: Connect the fake MCP server (one read, one unannotated write), allow the read tool, set the write tool to approval, ask for both. The read result is cited as `[T1]`, decline produces no side effect, approve runs exactly once (quickstart V10, V11).
_R3: the read tool is set to "needs approval"; the write tool can't be enabled. Approve runs the read tool once and cites `[T1]`, decline runs it 0 times, and a failing call shows its error._

### Tests for User Story 3 (write first, must fail; Principle IX)

- [x] T071 [P] [US3] Unit test: classification (`readOnlyHint` true → read, else write/unknown) and `toolApproval` policy (R3: every exposed tool → user-approval; write/unknown are never exposed; off → excluded; `auto` refused for every tool) in `tests/unit/mcp-policy.test.ts`
- [x] T072 [P] [US3] Integration test: concurrent approvals claim each `tool_calls` row once (approved → running), replay returns the stored result, stale `args_hash` returns 409 (FR-023, SC-004) in `tests/integration/tool-call-claim.test.ts`
- [x] T073 [P] [US3] Integration test: chat route with the fake MCP server covers R3: approved read + citation, decline (0 calls), approve (1 call), multiple pending approvals, a tool error, off and write/unknown tools not exposed, unreachable source → knowledge-only answer in `tests/integration/chat-tools.test.ts`
- [x] T074 [P] [US3] E2E: approval card decline, approve, and a tool error (V11; R3) in `tests/e2e/approvals.spec.ts`
- [x] T075 [P] [US3] Build the fake MCP server (`lookup_note` with `readOnlyHint`, unannotated `create_note`, call log) and a `mcp:fake` script in `tests/fake-mcp/server.ts`

### Implementation for User Story 3

- [x] T076 [US3] Lock the composer while any tool call in the conversation is pending, with the hint "Waiting for your approval" (round 2 deferral) in `components/chat/composer.tsx` and `components/studio-chat.tsx`
- [x] T077 [P] [US3] Implement owner-scoped tool sources, tools and tool-call repositories in `lib/server/repos/tools.ts` and `lib/server/repos/tool-calls.ts`
- [x] T078 [P] [US3] Implement the per-request MCP client factory (HTTP/SSE, `redirect: 'error'`, decrypted headers, closed in `onEnd`) in `lib/server/mcp/client.ts`
- [x] T079 [P] [US3] Implement classification and the `toolApproval` policy with `approvalDescriptor` in `lib/server/mcp/policy.ts`
- [x] T080 [P] [US3] Implement fingerprint baselines and drift detection in `lib/server/mcp/fingerprint.ts`
- [x] T081 [US3] Implement tool actions `addToolSource`, `updateToolSource`, `testToolSource`, `setToolPermission` (rejects `auto` for write/unknown; R3: rejects `auto` for every tool and anything but `off` for write/unknown), `acceptToolDrift`, `removeToolSource` in `lib/server/actions/tools.ts`
- [x] T082 [US3] G7: replace the mock Tools tab with Add server (URL, transport, auth header masked, never echoed), Test connection, per-tool read/write badge and permission select with Automatic disabled for write/unknown (R3: Automatic not offered; write/unknown locked Off with "Write tools wait for the security review"), drift and error states, in `components/studio-editor.tsx`
- [x] T083 [US3] Extend `POST /api/chat` with MCP tools, namespacing `{sourceSlug}__{toolName}`, `stopWhen: isStepCount(5)`, the approval resume path, the at-most-once execute wrapper and `tool_calls` persistence in `app/api/chat/route.ts`
- [x] T084 [US3] Map AI SDK tool parts (`approval-requested`, `approval-responded`, `output-available`, `output-error`, `output-denied`) onto the existing `ToolCall` view model and call `addToolApprovalResponse` instead of `lib/tool-calls.ts` mock transitions in `components/chat/tool-call-card.tsx` and `components/studio-chat-route.tsx`
- [x] T085 [US3] Show the decision time and "by you" from the persisted row, and a per-source error banner when a source is unreachable, in `components/chat/tool-call-card.tsx`
- [x] T086 [US3] Mark tool results as untrusted data in the instructions and keep boundaries non-overridable (edge case: "ignore your rules") in `lib/server/ai/instructions.ts`
- [x] T087 _(Done in R6 PR 4: the mock approval flow, its timers and its transition helpers are gone; `lib/tool-calls.ts` keeps only the `ToolDecision` type.)_ [US3] Remove `lib/tool-calls.ts` mock timers once T084 lands, keeping the pure transition helpers only if still used by tests, in `lib/tool-calls.ts` — _2026-11-03: kept open. Demo personas still use the mock approval flow, so the timers go with R6's mock removal._

**Checkpoint**: US3 works independently on top of US1.

---

## Phase 6: User Story 4 - Private memory the user controls (Priority: P2)

**Goal**: The persona proposes memories; each is stored only after the owner accepts it individually; accepted memories shape later conversations with that persona only.

**Independent Test**: In conversation A, state a preference and accept the proposal; conversation B applies it; delete it and conversation C does not (quickstart V12).

### Tests for User Story 4 (write first, must fail; Principle IX)

- [x] T088 [P] [US4] Unit test: memory state machine (proposed → accepted|rejected only, edit-and-accept, no bulk accept, conflict on re-decide) in `tests/unit/memory-states.test.ts`
- [x] T089 [P] [US4] Integration test: proposed and rejected memories never reach instructions; another persona never sees an accepted memory; deleted memory stops influencing replies (SC-005, SC-012) in `tests/integration/memory-isolation.test.ts`
- [x] T090 [P] [US4] E2E: accept a proposal, see it applied in a new conversation, delete it (V12) in `tests/e2e/memory.spec.ts`

### Implementation for User Story 4

- [x] T091 [P] [US4] Implement the owner-scoped memory repository (private scope only) in `lib/server/repos/memory.ts`
- [x] T092 [P] [US4] Implement the internal `propose_memory` tool (creates a `proposed` row with origin message and a "similar memory exists" flag) in `lib/server/ai/memory-tool.ts`
- [x] T093 [US4] Implement `decideMemoryProposal`, `editMemory`, `deleteMemory`, `listMemory` in `lib/server/actions/memory.ts`
- [x] T094 [US4] Register `propose_memory` and emit `data-memory-proposal` parts in `app/api/chat/route.ts`
- [x] T095 [US4] Add `MemoryProposalPartData` to `MessagePart` and render a proposal card (text, origin, Accept, Edit & accept, Reject, live-region announcement) in `lib/types.ts` and `components/chat/memory-proposal-card.tsx`
- [x] T096 [US4] G8: replace the single private-memory textarea with a list of accepted memories (origin, date, edit, delete) and pending proposals in `components/studio-editor.tsx`
- [x] T097 [US4] Show accepted memories from the server in the context panel Memory tab in `components/persona-context-panel.tsx`

**Checkpoint**: US4 works independently on top of US1.

---

## Phase 7: User Story 5 - Quick multi-character setup (Priority: P3)

**Goal**: Several personas created quickly, optionally imported, each isolated.

**Independent Test**: Create three personas with different documents in under five minutes; each cites only its own documents (quickstart V2, V8, V13).

### Tests for User Story 5 (write first, must fail)

- [x] T098 _(Done: `tests/unit/persona-import.test.ts`, plus the credential check against real stored secrets in `tests/integration/persona-portability.test.ts`, per the R5 brief.)_ [P] [US5] Unit test: persona.json import mapping reports imported and unsupported fields; export excludes memory unless opted in and never includes credentials in `tests/unit/persona-import.test.ts`
- [x] T099 [P] [US5] Integration test: retrieval for persona A never returns persona B's chunks (V8, SC-005) in `tests/integration/retrieval-isolation.test.ts`
- [x] T118 _(Done in `tests/integration/persona-portability.test.ts`; the no-rows and file-deletion checks already exist in `tests/integration/deletion.test.ts` from 009.)_ [P] [US5] Integration test: `deletePersona` refuses a wrong confirm name, and on success leaves no rows for that persona in any table and deletes every Blob under its prefixes, without touching another persona (FR-002) in `tests/integration/persona-delete.test.ts`
- [x] T120 [P] [US5] Unit test: version change summary (changed fields between a snapshot and its parent, `create` origin) in `tests/unit/version-summary.test.ts`
- [x] T121 [US5] Implement `listPersonaVersions` with the read-time change summary in `lib/server/actions/personas.ts` and `lib/server/repos/personas.ts`

### Implementation for User Story 5

- [x] T100 [P] [US5] Document the persona definition file format (identity, voice, values, boundaries, version) in `docs/persona-format.md`
- [x] T101 _(Built on 009's `deletePersona` (rows in one transaction, files queued and deleted after the commit) and 010's sign-in release; the new part is the typed-name check, in `lib/server/persona-service.ts`. Import is parse-then-review: memories and tool sources are listed as not imported, R5 owner decisions 2026-11-08.)_ [US5] Implement `importPersona` (parse only), `exportPersona`, and `deletePersona` as a hard delete (confirm name must match exactly; collect Blob paths under `knowledge/` and `snapshots/` for the persona, delete the persona row so conversations, messages, citations, sources, chunks, source versions, memory, tool sources and tools cascade, then delete the Blobs after commit) in `lib/server/actions/personas.ts`
- [x] T102 [US5] G9: add a name-only Quick create dialog reachable from the library and sidebar in `components/library/quick-create-dialog.tsx` and `components/persona-studio.tsx`
- [x] T103 [US5] G9: import review screen (imported vs unsupported fields), Export action, and a danger-zone section at the bottom of the editor with a Delete persona button that opens a confirmation dialog requiring the persona name to be typed, then calls `deletePersona` and returns to `/`, in `components/studio-editor.tsx`
- [x] T104 [US5] Add a read-only Versions tab (`?tab=versions`, added to `EditorTab` in `lib/types.ts`) that lists each saved version newest first with date, origin and a change summary from `listPersonaVersions`; no restore in phase 1 (FR-005), in `components/studio-editor.tsx`

**Checkpoint**: All user stories independently functional.

---

## Phase R11: Write tools behind approval (roadmap R11; FR-022, FR-023, SC-004)

**Gate**: the 009 write-tool review passed (`specs/009-security-hardening/reviews/write-tools.md`, 2026-11-07).

- [x] T122 [US3] Integration test `tests/integration/write-tools.test.ts` (009 P7). A write or unknown tool can be set to needs-approval, never automatic; every call shows a card; approve runs exactly once; a replay is refused; decline runs 0 times; two concurrent approvals run it at most once.
- [x] T123 [US3] Set `WRITE_TOOLS_REVIEWED = true` in `lib/server/mcp/policy.ts`. `tests/integration/write-tool-gate.test.ts` now ties the constant to the review record (true only while it says `passed`).
- [x] T124 [US3] Update the R3-era tests that encoded "write tools stay off" (`mcp-policy.test.ts`, `chat-tools.test.ts`, `tool-actions.test.ts`, `tests/e2e/tools.spec.ts`) to the R11 rule, keeping their checks that automatic is refused and that tools set to off are never offered.
- [x] T125 [US3] Tools tab: the tool DTO carries `allowedPermissions` from the policy; write and unknown tools offer "Needs approval" with a "Can change data" note (`components/tools-panel.tsx`, `lib/server/repos/tools.ts`).
- [x] T126 [US3] The approval card for a write call warns "This can change data in {source} … runs once" (`components/chat/tool-call-card.tsx`). Removal checks are logged in `specs/009-security-hardening/reviews/removal-checks.md`.

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Settings, accessibility, deploy, docs and cleanup across stories.

- [x] T105 _(Done in `lib/server/settings-service.ts`. The model list also includes Vercel AI Gateway language models when the Gateway is configured (owner request 2026-11-08: push-button Vercel deploys). Any OpenAI-compatible chat endpoint can be added too (`OPENAI_COMPATIBLE_BASE_URL`, optional `_API_KEY` and `_NAME`; owner request 2026-11-08): its `/models` are listed and its ids run as `openai-compatible:<model>`. `workspace_settings.default_chat_model` became nullable (migration 0006), so the deployment's `OLLAMA_MODEL` applies until the owner picks a model; a reply uses persona → workspace → deployment default.)_ [P] Implement settings actions `getSettings`, `listChatModels`, `setDefaultChatModel`, `testChatModel` in `lib/server/actions/settings.ts`
- [x] T106 _(UI in `components/settings-panel.tsx`; the page stays thin for the 009 owner-only sweep.)_ G10: real Settings page with provider status (configured/missing, never values), default model picker, per-persona override link and Test, plus an "Add a model key" banner when missing (FR-030, FR-031, V14) in `app/(studio)/settings/page.tsx`
- [x] T107 _(`components/model-picker.tsx` in the Soul tab.)_ [P] Add the per-persona chat model override to the Soul tab in `components/studio-editor.tsx`
- [x] T108 _(The viewer was already the real owner; the library's "Interactive preview · Mock data" footer was removed; Rooms and Soul evolution links, the New room button, the rooms section and evolution badges are hidden unless `workspace_settings.features` enables them.)_ [P] G10: replace the hardcoded viewer ("Jamie Davis"), "Mock preview" status and evolution counts with real or hidden values, and hide rooms/evolution behind `workspace_settings.features` in `components/studio-sidebar.tsx` and `components/studio-topbar.tsx`
- [x] T109 _(Kept the native range inputs, which are keyboard and screen-reader accessible, and added `aria-valuetext` ("80 of 100, warm") rather than swapping in the custom slider.)_ [P] G11: use `components/ui/slider.tsx` with `aria-valuetext` for tone sliders in `components/studio-editor.tsx`
- [x] T110 _(Live regions already existed for streaming and ingestion status. Fixed four colour-contrast failures (sidebar section labels, library footer, chat date line, composer footnote); portrait initials are drawn by CSS so labelled links and buttons pass WCAG 2.5.3; decorative portraits inside labelled controls; reduced motion verified (the a11y spec runs with it); no sideways scroll at 360 px is asserted on every checked page. R2 carry-over: the transcript keeps its position after closing the source panel on a narrow window too (`restore.spec.ts`).)_ [P] G11: polite live regions for streaming status and ingestion status changes, `prefers-reduced-motion`, 360 px layout checks in `app/globals.css` and `components/chat/transcript.tsx`
- [x] T111 _(`tests/e2e/a11y.spec.ts`: library, every editor tab, settings, chat and the source panel at desktop and 360 px, zero serious or critical; a keyboard-only run. Every other spec now also fails on serious violations. The e2e helper reuses the owner's session across specs, because 009's sign-in limit (10 per 5 minutes) is lower than the number of specs.)_ [P] E2E accessibility: axe on library, chat, editor and settings with zero serious/critical violations, plus a keyboard-only pass (SC-010, V15) in `tests/e2e/a11y.spec.ts`
- [x] T112 _(New `tests/integration/secrets-sweep.test.ts` covers deployment keys (Ollama, AI Gateway, OpenAI-compatible, Better Auth) across settings, model lists, a failed model test, a chat turn, an export, logs and model messages. It found one real leak: "Test this model" returned the provider's raw error text, which can echo a key; it is now redacted (removal check logged). Tool-source credentials are covered by 009 `secrets-in-logs`, 010 `oauth-secrets` and R5 `persona-portability`.)_ [P] Integration test: credentials never appear in action responses, exports, logs or model messages (FR-025) in `tests/integration/secrets.test.ts`
- [x] T113 _(`components/local-time.tsx`: the server renders UTC; the browser shows the viewer's zone, with UTC in the title. Used for message, approval and version times.)_ [P] Show message and approval times in the viewer's local time instead of UTC (round 2 deferral) in `components/chat/message-item.tsx` and `components/chat/tool-call-card.tsx`
- [x] T114 _(Trimmed, owner 2026-11-08: keep `lib/server/ai/mock-model.ts` for tests and `AI_PROVIDER=mock`, and keep the synthetic Sample personas behind `STUDIO_DEMO_DATA=1`; remove `lib/mock-chat.ts` and demo-only browser paths.)_ _(Done: `lib/mock-chat.ts` and the mock error helpers are removed; Sample personas open their stored conversation read-only, and sending explains that chatting needs a real persona.)_ Remove the mock layer once every consumer is wired: `lib/mock-chat.ts`, demo-only parts of `lib/mock-data.ts` (keep synthetic fixtures for tests), "Simulated chat" footnotes in `components/chat/composer.tsx`
- ~~T115~~ _(Moved to R12, owner 2026-11-08 on the R6 brief: R12 writes the public README with the button; not 001 scope, tracked under R12.)_ [P] Add the README "Deploy to Vercel" button with the minimum secrets (`OLLAMA_API_KEY`, `BETTER_AUTH_SECRET`, `APP_ENCRYPTION_KEY`) and Neon + Blob integrations, and note the `OLLAMA_CLOUD_API_KEY` alias, in `README.md`
- [x] T116 _(Rewritten in R6 PR 5: commands, stack, conventions and the owner's working rules.)_ [P] Update agent context (commands, stack, conventions) in `AGENTS.md`
- [x] T117 _(Done 2026-11-08 in #49: recorded in `checklists/r6-release-check.md` (not `validation.md`). V2–V6 and V16 live, V1 partial, CI evidence accepted by the owner for V7–V15; 010 verified. The timed deploy (SC-011) moved to R12, owner 2026-11-08.)_ Run quickstart.md V1–V16 and the deploy check (SC-011, under 15 minutes) and record results in `specs/001-grounded-persona-chat/checklists/validation.md`

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (Phase 1)**: no dependencies. T005 depends on T002; T010 before any `lib/server` work.
- **Foundational (Phase 2)**: depends on Setup. Blocks every user story. Order inside: T015 → T016 → T017; T018–T019 in parallel; T020 → T021 → T022 → T026; T027 → T029.
- **US1 (Phase 3)**: depends on Foundational. Ingestion (T041–T051) and chat (T052–T060) can proceed in parallel after T041; T057 needs T052–T056.
- **US2 (Phase 4)**: depends on T056–T058 from US1 (messages and citations must persist).
- **US3 (Phase 5)**: depends on T057 (chat route). Independent of US2 and US4.
- **US4 (Phase 6)**: depends on T057. Independent of US3 (touches the same route file, so sequence T083 and T094).
- **US5 (Phase 7)**: depends on T039 and T052. Independent of US3/US4.
- **Polish (Phase 8)**: T105–T108 can start after Foundational; T111, T114 and T117 come last.

### Within each story

- Tests first, failing, then implementation.
- Repositories → actions → route handlers → UI wiring.
- Shared files (`app/api/chat/route.ts`, `components/studio-editor.tsx`) are edited by one task at a time.

### Parallel opportunities

- All [P] Setup tasks (T002–T004, T006–T010).
- Foundational tests T011–T014 together; T017–T019, T023–T025, T028, T030–T031 together.
- After Foundational, US1 ingestion and US1 chat tracks in parallel; once T057 lands, US3, US4 and US5 can be staffed in parallel.

---

## Parallel Example: User Story 1

```bash
# Tests first, together:
Task: "T032 chunker unit test in tests/unit/chunk.test.ts"
Task: "T033 citation parser unit test in tests/unit/citations.test.ts"
Task: "T034 RRF unit test in tests/unit/rrf.test.ts"
Task: "T035 SSRF unit test in tests/unit/ssrf.test.ts"

# Independent modules, together:
Task: "T042 parsers in lib/server/ingestion/parse-*.ts"
Task: "T044 chunker in lib/server/ingestion/chunk.ts"
Task: "T052 retrieval in lib/server/ai/retrieval.ts"
Task: "T053 instructions in lib/server/ai/instructions.ts"
Task: "T054 citations in lib/server/ai/citations.ts"
```

## Parallel Example: User Story 3

```bash
Task: "T071 policy unit test in tests/unit/mcp-policy.test.ts"
Task: "T072 claim integration test in tests/integration/tool-call-claim.test.ts"
Task: "T075 fake MCP server in tests/fake-mcp/server.ts"
Task: "T078 MCP client in lib/server/mcp/client.ts"
Task: "T079 policy in lib/server/mcp/policy.ts"
Task: "T080 fingerprint in lib/server/mcp/fingerprint.ts"
```

---

## Implementation Strategy

### MVP first (US1 + US2)

1. Phase 1 Setup (T001–T010).
2. Phase 2 Foundational (T011–T031). Stop and verify owner scoping and sign-in.
3. Phase 3 US1 (T032–T061). Stop and run quickstart V2–V5.
4. Phase 4 US2 (T062–T070). Stop and run V6–V7. **This is the MVP**: one persona, its documents, durable cited answers.
5. Deploy to the `decision-crafters-projects` Vercel team and demo.

### Incremental delivery

1. MVP (above).
2. Add US3 tools and approvals → test V10–V11 → deploy.
3. Add US4 memory → test V12 → deploy.
4. Add US5 quick create and import/export → test V2, V8, V13 → deploy.
5. Polish (settings, a11y, Deploy Button) → V14–V16 and SC-011.

### Parallel team strategy

After Foundational: developer A takes US1 ingestion, developer B takes US1 chat. After T057: A → US3, B → US4, C → US5 + Settings.

---

## Notes

- **Out of scope (phase 2)**: room chat (`components/room-chat.tsx`) still uses its own single approval flag. Moving it to per-tool-call approval cards belongs to phase 2 rooms. Keep the component hidden behind `features.rooms=false` (T108).
- **Env alias**: the box exposes the Ollama key as `OLLAMA_CLOUD_API_KEY`; the spec and constitution name `OLLAMA_API_KEY`. T018 accepts both (`OLLAMA_API_KEY` wins), T007 and T115 document the mapping.
- **Clarifications 2026-10-18**: T118–T121 were added after the first numbering (IDs kept stable), so they sit inside their story phases out of numeric order.
- **Package manager**: pnpm is the package manager of record; never commit `package-lock.json`.
- Commit after each task or logical group; stop at each checkpoint to validate the story on its own.

---

## FR-to-Task Coverage

| FR      | Tasks                              |
| ------- | ---------------------------------- |
| FR-001  | T039, T040, T102                   |
| FR-002  | T015, T101, T103, T118             |
| FR-003  | T011, T027, T099, T089             |
| FR-004  | T039, T053, T086                   |
| FR-005  | T039, T104, T120, T121             |
| FR-006  | T098, T100, T101, T103             |
| FR-007  | T035, T042, T043, T049, T050, T051 |
| FR-008  | T036, T046, T050, T051             |
| FR-009  | T052, T053, T037                   |
| FR-010  | T033, T054, T057, T037             |
| FR-011  | T038, T046, T061, T069, T119       |
| FR-012  | T037, T053, T060                   |
| FR-013  | T054, T056, T062                   |
| FR-014  | T062, T067, T069                   |
| FR-015  | T066, T067, T068                   |
| FR-016  | T057, T058, T063                   |
| FR-017  | T064, T065, T066                   |
| FR-018  | T056, T065, T072, T085             |
| FR-019  | T078, T081, T082                   |
| FR-020  | T071, T079, T082                   |
| FR-021  | T071, T079, T081, T082, T073       |
| FR-022  | T074, T076, T083, T084             |
| FR-023  | T072, T083, T084                   |
| FR-024  | T073, T083, T084                   |
| FR-025  | T014, T019, T081, T112             |
| FR-026  | T088, T092, T093, T094, T095       |
| FR-027  | T089, T093, T096                   |
| FR-028  | T089, T091, T097                   |
| FR-029  | T012, T020, T022, T024, T025, T026 |
| FR-029a | T011, T015, T027                   |
| FR-030  | T018, T105, T106, T107             |
| FR-031  | T013, T057, T106                   |
| FR-032  | T076, T095, T109, T110, T111       |
