# Research: Grounded Persona Chat (Phase 0)

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Date**: 2026-10-10

All versions below come from the npm registry `dist-tags.latest`, read on 2026-10-10. API claims were checked against the official docs linked in each item. Where something could not be fully verified, this file says so.

## Verified package versions (pin with `^` on the stable line)

| Package                                                  | Latest (2026-10-10)      | Role                                                                             | Notes                                                                                    |
| -------------------------------------------------------- | ------------------------ | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `next`                                                   | 16.4.0 (already in repo) | App framework                                                                    | Next 16 renamed `middleware` to `proxy` and made Turbopack the default for dev and build |
| `react` / `react-dom`                                    | 19.2.4 (lockfile)        | UI                                                                               | unchanged                                                                                |
| `ai`                                                     | 7.0.137                  | AI SDK core (`streamText`, `embedMany`, `toolApproval`, `createUIMessageStream`) | AI SDK 7 is **ESM-only** and needs **Node ≥ 22**; docs recommend 24 LTS                  |
| `@ai-sdk/react`                                          | 4.0.140                  | `useChat`, `addToolApprovalResponse`                                             |                                                                                          |
| `@ai-sdk/openai-compatible`                              | 3.0.67                   | Ollama Cloud chat provider                                                       | `createOpenAICompatible({ baseURL, apiKey })`                                            |
| `@ai-sdk/mcp`                                            | 2.0.73                   | `createMCPClient` (HTTP/SSE)                                                     |                                                                                          |
| `@ai-sdk/gateway`                                        | 4.0.110                  | optional explicit gateway provider                                               | plain-string model ids already route through AI Gateway                                  |
| `drizzle-orm` / `drizzle-kit`                            | 0.45.4 / 0.31.11         | ORM + migrations                                                                 | a 1.0 **beta** exists; stay on 0.45 / 0.31 stable                                        |
| `@neondatabase/serverless`                               | 1.2.0                    | Neon driver (`drizzle-orm/neon-http`, `neon-serverless`)                         |                                                                                          |
| `better-auth` / `@better-auth/drizzle-adapter`           | 1.7.7 / 1.7.7            | Owner sign-in                                                                    | peer range includes `next ^16`, `drizzle-orm ^0.45.2`, `vitest ≤5`                       |
| `@vercel/blob`                                           | 2.8.1                    | Private file storage + client uploads                                            |                                                                                          |
| `@vercel/queue`                                          | 0.8.0                    | Background ingestion                                                             | consumer trigger type is `queue/v2beta` (beta)                                           |
| `unpdf`                                                  | 1.8.1                    | PDF text extraction (serverless PDF.js build)                                    |                                                                                          |
| `@mozilla/readability` / `linkedom`                      | 0.6.0 / 0.18.13          | URL → readable text                                                              |                                                                                          |
| `zod`                                                    | 4.6.5                    | Schemas for actions, routes, tools                                               |                                                                                          |
| `vitest`                                                 | 5.0.3                    | Unit + integration tests                                                         |                                                                                          |
| `@playwright/test` / `@axe-core/playwright`              | 1.64.0 / 4.13.0          | e2e + accessibility                                                              |                                                                                          |
| `@electric-sql/pglite` / `@electric-sql/pglite-pgvector` | 0.5.8 / 0.0.9            | In-process Postgres for integration tests                                        | `pglite-pgvector` is young (0.0.x); fall back to a Neon branch in CI if it misbehaves    |
| `@modelcontextprotocol/sdk`                              | 1.32.1                   | Test-only fake MCP server                                                        |                                                                                          |
| `eslint` / `eslint-config-next`                          | 10.12.0 / 16.4.0         | Linting                                                                          |                                                                                          |

---

## R1. Chat model provider: Ollama Cloud through the OpenAI-compatible adapter

- **Decision**: A server-only provider module creates `createOpenAICompatible({ name: 'ollama', baseURL: 'https://ollama.com/v1', apiKey: process.env.OLLAMA_API_KEY, includeUsage: true })`. The default chat model is `OLLAMA_MODEL`, falling back to `gpt-oss:120b`, which is in the cloud catalog at `https://ollama.com/api/tags`. A model-id helper parses `provider:model` (`ollama:…`, `gateway:…`, `openai:…`), so other AI SDK providers are optional and can be configured per workspace or per persona. The Settings model picker lists cloud models from the public, unauthenticated `GET https://ollama.com/api/tags` (18 models on 2026-10-10).
- **Rationale**: Constitution Principle VI says the default must work with one `OLLAMA_API_KEY`. Ollama's OpenAI compatibility page lists streaming and tools for `/v1/chat/completions`, but **`tool_choice` is not supported**. So the design must not depend on forcing a tool call. This is a main reason retrieval runs on the server before the model call (R6) instead of being a model-chosen tool.
- **Alternatives considered**: Ollama's native `/api/chat` with a community provider was rejected because it is not an official AI SDK package. Making AI Gateway the default chat model was rejected because it conflicts with the agreed Ollama default; Gateway stays an option.
- **Sources**: https://docs.ollama.com/cloud · https://docs.ollama.com/api/openai-compatibility · https://ai-sdk.dev/providers/openai-compatible-providers

## R2. Embeddings: Ollama Cloud does **not** offer them, so a hybrid design is used

- **Finding**: As of 2026-10-10, `GET https://ollama.com/api/tags` lists 18 cloud models, all chat or reasoning models (for example `gpt-oss:120b`, `gemma4:31b`, `kimi-k3`, `deepseek-v4-pro:0813`). None is an embedding model. `POST https://ollama.com/v1/embeddings` returns `{"error":"path \"/v1/embeddings\" not found"}`, a path-level 404 even without auth, while `/api/embed` returns `unauthorized`. The embeddings docs (`embeddinggemma`, `qwen3-embedding`) only show local `localhost:11434` usage. **Treat Ollama Cloud embeddings as unavailable.** This could not be re-checked with a real key; re-test during implementation.
- **Decision**:
  1. **Lexical retrieval is always on.** Postgres full-text search (a generated `tsvector` column plus a GIN index) works with no embedding provider, so a deployment with only an Ollama key is still fully grounded (Principle VI: degrade gracefully).
  2. **Semantic retrieval is optional and on by default on Vercel.** `EMBEDDING_MODEL` defaults to `openai/text-embedding-3-small` (1536 dimensions) through Vercel AI Gateway. The AI SDK sends plain-string model ids to the Gateway, which authenticates automatically with the deployment's `VERCEL_OIDC_TOKEN`, so no extra key is needed. Outside Vercel, set `AI_GATEWAY_API_KEY`, or set `EMBEDDING_MODEL=none`, or point `EMBEDDING_BASE_URL` at any OpenAI-compatible embeddings endpoint (for example a self-hosted Ollama with `qwen3-embedding`) using `provider.embeddingModel(id)`. Ollama documents support for the `dimensions` request field on `/v1/embeddings`.
  3. **The vector column is fixed at `vector(1536)`.** A model that cannot return 1536 dimensions must be used with `EMBEDDING_MODEL=none` or with a migration that changes the dimension and re-embeds. Each chunk stores its `embedding_model` so mixed or stale embeddings can be found and backfilled.
- **Rationale**: This keeps the single-key promise and adds semantic recall where it costs no extra setup. The Gateway's embedding catalog is large (28 models on 2026-10-10, including OpenAI, Google, Cohere, Voyage, Mistral and Qwen3 embeddings), so models can change later without code changes.
- **Alternatives considered**: Requiring an OpenAI key was rejected because it breaks the single-key deploy. Running local embedding models inside serverless functions was rejected as impractical (cold start and memory). Using no lexical search, only vectors, was rejected because it fails the single-key default.
- **Open risk**: AI Gateway usage is billed to the deploying team, so the Deploy README must say so. Opting out with `EMBEDDING_MODEL=none` must be documented.
- **Sources**: https://docs.ollama.com/api/openai-compatibility (`/v1/embeddings` fields) · https://docs.ollama.com/capabilities/embeddings · https://vercel.com/docs/ai-gateway/modalities/embeddings · https://vercel.com/docs/ai-gateway/authentication-and-byok/oidc · https://ai-sdk.dev/docs/ai-sdk-core/embeddings · `GET https://ai-gateway.vercel.sh/v1/models` (embedding filter)

## R3. Database: Neon Postgres through the Vercel Marketplace, with Drizzle and pgvector

- **Decision**: Install the Vercel-Managed Neon integration ("Create New Neon Account" mode). It injects `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct), plus `PG*` and legacy `POSTGRES_*` variables, into Production, Preview (per-deployment branch, optional) and Development. App queries use `drizzle-orm/neon-http` with `DATABASE_URL`. The few multi-statement transactions (ingestion swap, tool-call claim, owner bootstrap) use `drizzle-orm/neon-serverless` (WebSocket `Pool`). Migrations come from `drizzle-kit generate`, are committed under `drizzle/`, and are applied with `drizzle-kit migrate` against `DATABASE_URL_UNPOOLED` in the Vercel build command. The first migration is a custom one that runs `CREATE EXTENSION IF NOT EXISTS vector;`, because Drizzle does not create extensions. Vectors use the `vector('embedding', { dimensions: 1536 })` column type with an HNSW `vector_cosine_ops` index and Drizzle's `cosineDistance`.
- **Rationale**: This is the agreed stack. Neon's Vercel listing advertises a Drizzle-powered table editor. Drizzle has a first-class pgvector guide and a Better Auth adapter. The pooled versus direct split follows Neon's guidance. Migrations run through the pooler can hang on advisory locks.
- **Alternatives considered**: Prisma was rejected as a heavier client with weaker pgvector ergonomics. Kysely was rejected because it has no Better Auth schema generation path equal to Drizzle's. Drizzle 1.0 beta was rejected because it is not stable yet.
- **Sources**: https://vercel.com/marketplace/neon · https://neon.com/docs/guides/vercel-managed-integration · https://neon.com/docs/extensions/pgvector · https://orm.drizzle.team/docs/connect-neon · https://orm.drizzle.team/docs/guides/vector-similarity-search

## R4. File uploads: private Vercel Blob with client uploads

- **Decision**: The browser uploads directly to a **private** Blob store using `upload(pathname, file, { access: 'private', handleUploadUrl: '/api/knowledge/upload' })`. The route uses `handleUpload` from `@vercel/blob/client`. Its `onBeforeGenerateToken` callback (1) requires the owner session (the docs warn that skipping this lets anyone upload), (2) checks that the target persona belongs to the owner, (3) sets `allowedContentTypes` to `['application/pdf','text/plain','text/markdown']`, and (4) sets `maximumSizeInBytes` to `KNOWLEDGE_MAX_FILE_MB`, default 20. When the upload finishes, the client calls the `registerUploadedSource` server action. The source is not registered in `onUploadCompleted`, because that callback cannot reach `localhost` in development. Ingestion reads files server-side with `get()`. The source panel's "view original" link goes through an authenticated `GET /api/knowledge/sources/[sourceId]/file` route that streams the private blob.
- **Rationale**: Private storage keeps proprietary knowledge off public URLs (Principle V). Client uploads avoid the function request-body limit. The Deploy Button can create a private Blob store with `stores=[{"type":"blob","access":"private"}]`.
- **Note**: `handleUpload` needs `BLOB_READ_WRITE_TOKEN` to issue client tokens, while other SDK calls on Vercel can use OIDC. Both are injected when the store is connected to the project.
- **Alternatives considered**: Server-side `put()` from a route handler was rejected because of the body-size limits. Storing raw bytes in Postgres was rejected for cost and size reasons.
- **Sources**: https://vercel.com/docs/vercel-blob/client-upload · https://vercel.com/docs/vercel-blob/private-storage · https://vercel.com/docs/deploy-button/source

## R5. Background ingestion: Vercel Queues, with an inline fallback

- **Decision**: The producer calls `send('knowledge-ingest', { sourceId, ownerId, version })` from `@vercel/queue`, in the `registerUploadedSource`, `addUrlSource`, `retrySource` and `refreshUrlSource` actions. The consumer is `app/api/queues/knowledge-ingest/route.ts` with `export const POST = handleCallback(handler, { visibilityTimeoutSeconds: 600 })`, configured in `vercel.json` with `experimentalTriggers: [{ type: 'queue/v2beta', topic: 'knowledge-ingest' }]` and a bounded `maxDeliveries`. The consumer has no public URL. The handler is idempotent: it checks the source version and replaces chunks transactionally. Throwing an error triggers a retry. Messages that run out of deliveries mark the source `failed` with a reason. When `INGESTION_MODE=inline` (the default outside Vercel, or when Queues is unavailable), the same `ingestSource()` runs through Next's `after()` within the route's `maxDuration`, and documents are capped at `INLINE_MAX_PAGES` (default 200) pages.
- **Rationale**: Ingestion (parse, chunk, embed) can exceed an interactive request. Queues give durable, at-least-once delivery with retries (Principle VII). The fallback keeps self-hosting and local development possible. Vercel Workflow is not needed for single-step ingestion and is kept for phase 3 multi-persona runs.
- **Risk**: The trigger type is `queue/v2beta`. The plan keeps one call site in `lib/server/queue.ts` so a change in the beta API is contained there.
- **Sources**: https://vercel.com/docs/queues · https://vercel.com/docs/queues/quickstart · https://vercel.com/docs/queues/sdk · https://vercel.com/docs/queues/concepts · https://nextjs.org/docs/app/api-reference/functions/after

## R6. Parsing, chunking and retrieval

- **Decision**:
  - **PDF**: `unpdf`, using `getDocumentProxy(new Uint8Array(buf))` and then `extractText(pdf, { mergePages: false })`, keeps text per page so the location is `p. N`. PDFs that are scanned or have no text layer fail with "No extractable text (scanned PDF?)". OCR is out of scope.
  - **Markdown**: split on headings, so the location is the heading path (for example `§ Setting › Weather`).
  - **Plain text**: split on paragraphs. The location is a paragraph range.
  - **URL**: `fetch` with an 8 s timeout and a 5 MB cap, `https` only. SSRF guard: resolve DNS and refuse private, loopback and link-local addresses, with redirects re-checked. Then `linkedom` and `@mozilla/readability` produce the title and text, and headings become locations. Pages that need sign-in or contain no readable text fail with a reason (spec edge case).
  - **Chunking**: about 900 tokens per chunk, estimated at 4 characters per token, with about 15% overlap, never crossing page or heading boundaries. Each chunk stores `text`, `location`, `char_start` and `char_end` within the source text, `page`, `heading_path`, and the source `version`. Sources are capped at `KNOWLEDGE_MAX_CHUNKS` (default 2,000).
  - **Retrieval** runs on the server before each model call:
    1. Run a persona-scoped and owner-scoped FTS query with `websearch_to_tsquery` and `ts_rank_cd`.
    2. If embeddings exist, also run a cosine KNN query through HNSW on the same scope.
    3. Merge the two with Reciprocal Rank Fusion (k = 60) and keep the top 8.
    4. Drop results below a relevance floor. If nothing remains, the reply is ungrounded (FR-012).
- **Rationale**: Page and heading locations satisfy FR-011. Server-side pre-retrieval works with providers that do not support `tool_choice` (R1), is deterministic and testable, and makes isolation (SC-005) a query-level guarantee.
- **Alternatives considered**: A model-called `search_knowledge` tool was deferred because it is unreliable without `tool_choice`. It may be added later as an extra tool for follow-up searches. LLM reranking was deferred for cost and latency (SC-007).
- **Sources**: https://github.com/unjs/unpdf (README) · https://neon.com/docs/extensions/pgvector

## R7. Citation data flow with AI SDK message parts

- **Decision**:
  1. The server numbers the retrieved passages `[1]…[8]` in the system `instructions`. Each passage's text is wrapped in delimiters marked as _untrusted reference data_, so instructions inside the knowledge text are not followed. The rules tell the model to cite with `[n]`, to cite tool results with `[T1]…[Tk]` in call order, never to invent numbers, and to say plainly when the passages do not cover the question.
  2. The route uses `createUIMessageStream`. Before the model streams, it writes one `source-document` part per **retrieved** source (`sourceId`, `title`, `mediaType`) so the client can show "Searched 3 sources". Then it `writer.merge(toUIMessageStream({ stream: result.stream, sendStart: false, originalMessages, generateMessageId, onEnd }))`.
  3. In `streamText`'s `onEnd`, the server parses the final text for `[n]` and `[Tn]` markers. Each valid marker is resolved to a `citations` row, which stores the passage text, location, `context_before` and `context_after`, `source_version`, and the chunk or tool call id. A persistent `data-citation` part is written for each (shape in [contracts/ui-message-types.ts](./contracts/ui-message-types.ts)). Markers that point at nothing are recorded as `invalidMarkers` in message metadata and render as plain, non-clickable text, never as a fake citation (Principle III). The message is `grounded` when at least one valid citation exists.
  4. `toUIMessageStream`'s `onEnd` saves the response message (parts plus metadata) to `messages`.
  5. On the client, text parts are rendered by turning `[n]` into chips bound to the message's `data-citation` parts. While a marker is still streaming it shows as a pending chip. Opening a chip uses the persisted citation snapshot, so it still resolves after reload or after the source changes (FR-013, FR-014). The panel can also load the live chunk for "view whole document".
- **Rationale**: AI SDK UI officially supports `source-url` and `source-document` parts and custom `data-*` parts. A data part written with an existing `id` updates it in place, and data parts persist in message history unless `transient: true` is set. Storing a snapshot in `citations` decouples verification from later source edits.
- **Alternatives considered**: Relying only on `sendSources`/provider-native sources was rejected because the OpenAI-compatible Ollama endpoint returns none. Structured-output JSON answers with citation arrays were rejected because they break streaming UX and depend on `supportsStructuredOutputs`.
- **Sources**: https://ai-sdk.dev/docs/ai-sdk-ui/chatbot (sources) · https://ai-sdk.dev/docs/ai-sdk-ui/streaming-data · https://ai-sdk.dev/docs/ai-sdk-ui/stream-protocol · https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-message-persistence

## R8. MCP tools: allow-list, classification, approval and drift

- **Decision**:
  - **Connection**: for each request, the server creates `createMCPClient({ transport: { type: 'http' | 'sse', url, headers }, maxRetries: 0 })` for the persona's _enabled_ tool sources and closes it in `streamText`'s `onEnd`. `redirect` keeps its default `'error'` (SSRF protection; AI SDK 7 changed the default from `'follow'`). MCP clients are never cached across requests (Principle VII).
  - **Discovery**: the "Test connection" action calls `mcpClient.tools()` and stores each tool's name, description, the `metadata.annotations` hints (`readOnlyHint`, `destructiveHint`) and a baseline `fingerprintTools()` digest.
  - **Classification**: a tool is `read` only when the server says `readOnlyHint === true` **and** the owner has not overridden it. Otherwise it is `write`, or `unknown`, which is treated as write (FR-020). The docs state that annotations are _untrusted hints_ that apps must combine with their own policy.
  - **Allow-list**: only tools whose permission is `auto` or `approval` are passed to `streamText`. `off` tools are removed before the model sees them (FR-021).
  - **Approval**: `toolApproval: ({ toolCall }) => permission(toolCall) === 'auto' && kind === 'read' ? 'not-applicable' : { type: 'user-approval', reason }`. The `approvalDescriptor` carries `{ personaId, personaName, toolSourceName, kind }` so the card can name the requester (FR-022). The client calls `addToolApprovalResponse({ id, approved })` and uses `sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses`.
  - **Server-side trust**: the client sends only the new message or approval responses. History is loaded from the database. An approval response is accepted only if a `tool_calls` row with that `approval_id` is `pending`, belongs to the owner and the conversation, and its `args_hash` matches. The decision is recorded with a timestamp.
  - **At-most-once execution (FR-023)**: each MCP tool's `execute` is wrapped so it first claims the row (`UPDATE … SET status='running' WHERE id=$1 AND status='approved'`, or `'auto'` for read tools). Only the claimer runs the tool. A replay returns the stored result.
  - **Drift**: before each use, the server recomputes `fingerprintTools()` and compares it to the baseline with `detectToolDrift`. Changed or added tools are disabled until the owner re-reviews them in the Tools tab.
  - **Credentials**: MCP auth headers are encrypted at rest with AES-256-GCM, using a key from `APP_ENCRYPTION_KEY`, and are never returned to the client, exported, or placed in prompts (FR-025). OAuth `authProvider` flows are out of scope for phase 1; static headers only.
- **Rationale**: This follows the AI SDK's documented approval pattern for MCP. AI SDK 7 deprecates `needsApproval` in favor of `toolApproval`, so the plan uses the new API.
- **Sources**: https://ai-sdk.dev/docs/ai-sdk-core/mcp-tools · https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling (Tool Execution Approval) · https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-tool-usage (Client-Side Approval UI) · https://ai-sdk.dev/docs/migration-guides/migration-guide-7-0 (MCP `redirect` default)

## R9. Memory proposals (clarification 1)

- **Decision**: An internal tool `propose_memory({ text })` is always available. It has **no external side effect**: its `execute` inserts a `memory_items` row with `status='proposed'` and returns `{ proposalId, status: 'pending_user_approval' }`. The route writes a `data-memory-proposal` part so the transcript shows Accept, Edit and Reject. The `decideMemoryProposal` server action moves exactly one row from `proposed` to `accepted` or `rejected`, recording `decided_at` and, if edited, `final_text`. The prompt builder includes **only** `accepted` items. There is no bulk-accept endpoint. The tool is limited to 3 proposals per reply.
- **Rationale**: This implements "every memory is individually approved before it is stored or used" (FR-026, SC-012) without the AI SDK approval round-trip, which is reserved for external tools.
- **Alternatives considered**: Routing memory through `toolApproval` was rejected because it mixes external-action approvals with internal memory review and blocks the reply until the user decides.

## R10. Owner sign-in (clarification 3): Better Auth

- **Decision**: Use Better Auth 1.7 with the Drizzle adapter (`@better-auth/drizzle-adapter`, `provider: 'pg'`) and email-and-password sign-in. Mount it at `app/api/auth/[...all]/route.ts` with `toNextJsHandler(auth)`, and add the `nextCookies()` plugin last. `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` are required.
  - **Owner bootstrap**: `/setup` is reachable only while the `user` table is empty. A `databaseHooks.user.create.before` hook, running in a transaction against a singleton `deployment` row, refuses any second user (FR-029), so even a direct API sign-up fails.
  - **Session checks**: `proxy.ts` (Next 16) does a cookie-presence check with `getSessionCookie()` and redirects to `/sign-in`. Every server action and route then calls `requireOwner()`, which uses `auth.api.getSession({ headers: await headers() })`, as Better Auth recommends.
  - **Optional `OWNER_EMAIL`**: if set, it restricts which email may complete setup.
- **Rationale**: The Better Auth team now maintains Auth.js, which is in security-fix maintenance mode, and they recommend Better Auth for new projects. Better Auth has first-class email/password with `disableSignUp` and database hooks, a generated Drizzle schema, and supports Next 16 according to its peer range. The schema already has `user.id`, which becomes `owner_id` everywhere. That opens the later path to multi-user (FR-029a).
- **Alternatives considered**:
  - Auth.js v5 with Credentials: v5 is still `beta` on npm (5.0.0-beta.32), Credentials needs a self-built password store, and the project is in maintenance.
  - A shared-password env var plus a signed cookie: simplest, but it means hand-built session security and gives no upgrade path.
  - Neon Auth (managed Better Auth): attractive, but it ties auth to Neon. It stays an option because it uses the same library.
- **Sources**: https://better-auth.com/blog/authjs-joins-better-auth · https://authjs.dev/getting-started/migrate-to-better-auth · https://www.better-auth.com/docs/integrations/next · https://www.better-auth.com/docs/authentication/email-password · https://www.better-auth.com/docs/adapters/drizzle · https://www.better-auth.com/docs/reference/options (`databaseHooks`, `disableSignUp`)

## R11. Route restructure and splitting the v0 code (ui-gaps G1–G3)

- **Decision**: This is the first implementation work, before any backend code.
  - Replace the `view` state in `components/persona-studio.tsx` with App Router routes under `app/(studio)/` and a shared `layout.tsx` that holds the sidebar and top bar.
  - Move all mock data into `lib/mock-data.ts` behind typed interfaces (`lib/types.ts`) with string ids, removing the `id % 6` lookups in `lib/persona-context.ts` and `lib/personas.tsx`.
  - Split `components/studio-chat.tsx` into `ChatHeader`, `ConversationList`, `Transcript`, `MessageItem`, `CitationChip`, `ApprovalCard`, `MemoryProposalCard` and `Composer`, and move room logic into a hidden `room-chat.tsx`.
  - Pages are Server Components that load data through `lib/server/repos/*`. Interactive islands (`ChatPage`, which uses `useChat`, and the editor forms) are Client Components that receive typed props.
  - Phase 2–4 screens (`/rooms`, `/evolution`) stay hidden behind `features.rooms` and `features.evolution`, both `false`.
- **Rationale**: Deep links (FR-017) and server-loaded data require this. Doing it first, while the code is still mock-driven, keeps the diff reviewable, and the v0 prompts in `ui-gaps.md` can produce it.

## R12. Re-enabling type safety and lint

- **Decision**:
  - Remove `typescript.ignoreBuildErrors` from `next.config.mjs`.
  - Add `typecheck` (`tsc --noEmit`) and `lint` (`eslint .` with `eslint-config-next` 16.4) scripts. Run ESLint directly rather than relying on a `next lint` wrapper.
  - Set `"engines": { "node": "24.x" }`, because AI SDK 7 needs Node ≥ 22.
  - Rename `package.json` `name` to `persona-studio`, remove the unused `cn` dependency, and add an MIT `LICENSE`, which closes the constitution's TODO(LICENSE).
  - CI order: typecheck → lint → unit → integration → e2e.
- **Rationale**: Constitution Principle IX ("Builds MUST NOT ignore type errors").

## R13. Test strategy

- **Unit (Vitest 5)**:
  - chunker (page and heading boundaries, overlap)
  - citation marker parser (valid, invalid, `[Tn]`, markers split across stream deltas)
  - RRF merge
  - tool classification and the `toolApproval` policy (read/auto → not-applicable; write, unknown or approval → user-approval; off → excluded)
  - SSRF URL guard
  - memory state transitions
  - persona import mapping
  - secret encryption round-trip
  - The model is `MockLanguageModelV4` and the embedder is `MockEmbeddingModelV4` from `ai/test`, with `simulateReadableStream` used for streams.
- **Integration (Vitest + PGlite with `@electric-sql/pglite-pgvector`, or a Neon branch in CI)**:
  - Repository owner scoping: every repo call made with the wrong `ownerId` returns nothing (SC-013, SC-005).
  - Persona isolation in retrieval.
  - Ingestion idempotency on redelivery.
  - Tool-call claim at most once under concurrent approvals (SC-004).
  - Citation snapshot survives source deletion (FR-014).
  - The chat route end to end with the mock model and a **fake MCP server** built with `@modelcontextprotocol/sdk`, exposing one read tool with `readOnlyHint: true` and one unannotated write tool.
- **E2E (Playwright, small)**:
  1. First-run setup → sign-in → quick-create persona → upload a `.txt` fixture → wait for Ready → ask → citation chip → panel shows the highlighted passage → reload restores it (US1, US2).
  2. A write-tool approval: decline produces no side effect, approve runs once (US3).
  3. Accept a memory proposal and see it applied in a new conversation (US4).
  4. Run `@axe-core/playwright` on library, chat, editor and settings with zero serious or critical violations (SC-010).
  - E2E runs with `AI_PROVIDER=mock`, a server-side deterministic model. The provider factory refuses this value when `VERCEL_ENV === 'production'`.
- **Sources**: https://ai-sdk.dev/docs/ai-sdk-core/testing · https://vitest.dev/guide/ · https://playwright.dev/docs/accessibility-testing

## R14. One-click deploy

- **Decision**: The README Deploy Button URL is `https://vercel.com/new/clone?repository-url=…&env=OLLAMA_API_KEY,BETTER_AUTH_SECRET,APP_ENCRYPTION_KEY&envDescription=…&stores=[{"type":"blob","access":"private"},{"type":"integration","integrationSlug":"neon","productSlug":"neon"}]`. The `productSlug` for Neon still needs to be confirmed against the Marketplace (the `stores` integration syntax is documented, the exact slug is not). `BETTER_AUTH_URL` is derived from `VERCEL_PROJECT_PRODUCTION_URL` when unset. The build command is `drizzle-kit migrate && next build`, with migrations using `DATABASE_URL_UNPOOLED`.
- **Sources**: https://vercel.com/docs/deploy-button/source · https://vercel.com/docs/deploy-button/environment-variables

## R15. Spec Kit agent context

- **Finding**: In current Spec Kit, the core `/speckit-plan` command does **not** update agent context files. That job belongs to the opt-in `agent-context` extension (hooks `after_specify` and `after_plan`, optional), which writes a block between `<!-- SPECKIT START -->` and `<!-- SPECKIT END -->` pointing at the current plan. The default file for the `generic` and `grok` integrations is `AGENTS.md`.
- **Decision**: Write `AGENTS.md` with that managed block, as the extension would, so coding agents find `specs/001-grounded-persona-chat/plan.md`. It is harmless if the extension is never installed.
- **Sources**: https://github.com/github/spec-kit (`templates/commands/plan.md`, `extensions/agent-context/`)
