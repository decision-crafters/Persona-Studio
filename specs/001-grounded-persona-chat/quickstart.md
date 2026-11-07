# Quickstart & Validation: Grounded Persona Chat

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | Contracts: [contracts/](./contracts/) | Data: [data-model.md](./data-model.md)

This is a run and validation guide. It shows that phase 1 works end to end. It contains no implementation code.

## Prerequisites

- Node.js **24.x** (AI SDK 7 needs ≥ 22) and pnpm (the repo pins `packageManager: pnpm@12.3.4`)
- A Vercel account and the Vercel CLI (`vercel link`, `vercel env pull`)
- An Ollama Cloud API key: https://ollama.com (create a key, then set `OLLAMA_API_KEY`)
- On the Vercel project:
  - **Neon** (Vercel Marketplace, "Create New Neon Account"), which injects `DATABASE_URL` and `DATABASE_URL_UNPOOLED`
  - a **private Blob store**, which injects `BLOB_READ_WRITE_TOKEN` and `BLOB_STORE_ID`
  - optionally **Queues** (no setup beyond `vercel.json`)

## Environment (`.env.example`)

```dotenv
# --- Required ---
OLLAMA_API_KEY=                 # Ollama Cloud key (server only; never NEXT_PUBLIC_)
BETTER_AUTH_SECRET=             # openssl rand -base64 32
APP_ENCRYPTION_KEY=             # 32-byte base64; encrypts MCP auth headers at rest
DATABASE_URL=                   # Neon pooled (injected by the Vercel Neon integration)
DATABASE_URL_UNPOOLED=          # Neon direct; used by drizzle-kit migrate
BLOB_READ_WRITE_TOKEN=          # injected when a Blob store is connected; needed by handleUpload

# --- Recommended / defaults shown ---
BETTER_AUTH_URL=                # e.g. http://localhost:3000; on Vercel defaults from VERCEL_PROJECT_PRODUCTION_URL
OLLAMA_BASE_URL=https://ollama.com/v1
OLLAMA_MODEL=gpt-oss:120b       # any id from https://ollama.com/api/tags
OWNER_EMAIL=                    # optional: only this email may complete first-run setup

# --- Embeddings (Ollama Cloud offers none; see research R2) ---
EMBEDDING_MODEL=openai/text-embedding-3-small   # via Vercel AI Gateway; set "none" for full-text-only retrieval
AI_GATEWAY_API_KEY=             # only needed off-Vercel; on Vercel, VERCEL_OIDC_TOKEN is used automatically
EMBEDDING_BASE_URL=             # optional OpenAI-compatible embeddings endpoint instead of the Gateway
EMBEDDING_API_KEY=              # key for EMBEDDING_BASE_URL, if any

# --- Ingestion & limits ---
INGESTION_MODE=queue            # queue (Vercel Queues) | inline (Next after(); default off-Vercel)
KNOWLEDGE_MAX_FILE_MB=20
KNOWLEDGE_MAX_CHUNKS=2000
INLINE_MAX_PAGES=200

# --- Optional additional providers (AI SDK) ---
OPENAI_API_KEY=
ANTHROPIC_API_KEY=

# --- Test only (refused when VERCEL_ENV=production) ---
AI_PROVIDER=                    # "mock" for deterministic e2e runs
```

## Setup

```bash
git clone https://github.com/decision-crafters/Persona-Studio && cd Persona-Studio
pnpm install
vercel link && vercel env pull .env.local      # brings DATABASE_URL*, BLOB_*, VERCEL_OIDC_TOKEN
# add OLLAMA_API_KEY, BETTER_AUTH_SECRET, APP_ENCRYPTION_KEY to .env.local (or `vercel env add`)
pnpm db:migrate                                 # drizzle-kit migrate against DATABASE_URL_UNPOOLED (creates the vector extension first)
pnpm dev                                        # INGESTION_MODE=inline locally unless running `vercel dev`
```

Quality gates. All of them must pass. `ignoreBuildErrors` is removed in this feature.

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm test:integration && pnpm build
pnpm exec playwright install --with-deps && pnpm test:e2e   # runs with AI_PROVIDER=mock
```

## Validation scenarios

Run these against `pnpm dev`, using a real `OLLAMA_API_KEY` for the manual pass and `AI_PROVIDER=mock` for automated runs. Fixtures live in `tests/fixtures/`.

| #      | Story / requirement                | Steps                                                                                                                                                                                         | Expected                                                                                                                                                                                                                                                                                                                       |
| ------ | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| V1     | FR-029, SC-013                     | Open `/` on a fresh database, create the owner on `/setup`, then in a private window try to sign up again (UI or `POST /api/auth/sign-up/email`) and send an unauthenticated `POST /api/chat` | `/` redirects to `/setup`, and after setup you land on `/`. The second sign-up is refused. The unauthenticated chat request returns `401`                                                                                                                                                                                      |
| V2     | US1, FR-001, SC-001                | Quick create "Wren", name only. Repeat for "Ash" and "Juniper"                                                                                                                                | Three personas, each with a distinct avatar and accent, and empty knowledge, tools and memory. Under 2 minutes in total                                                                                                                                                                                                        |
| V3     | US1, FR-007/008                    | Wren → Knowledge → upload `tests/fixtures/lighthouse.txt` (it contains the fact "the lamp was relit in 1923")                                                                                 | Status goes Queued → Processing → Ready · N passages                                                                                                                                                                                                                                                                           |
| V4     | US1, FR-010/011                    | Chat with Wren: "When was the lamp relit?"                                                                                                                                                    | Streams an answer with `[1]`. Clicking the chip opens the panel with title, location and the highlighted passage, and focus moves to the passage. Closing returns focus to the chip                                                                                                                                            |
| V5     | US1, FR-012, SC-003                | Ask Wren "What is the capital of Peru?"                                                                                                                                                       | Says its knowledge doesn't cover this. No chips. "Not grounded" badge                                                                                                                                                                                                                                                          |
| V6     | US2, FR-017/018, SC-009            | Copy the conversation URL, reload, then open it in a new signed-in window                                                                                                                     | Same transcript. Every chip still opens the same passage                                                                                                                                                                                                                                                                       |
| V7     | FR-014                             | Remove `lighthouse.txt`, then open the V4 citation                                                                                                                                            | Shows the captured passage with the "source removed" banner                                                                                                                                                                                                                                                                    |
| V8     | US5, SC-005                        | Give Ash `tests/fixtures/orchard.md` and ask Ash the V4 question                                                                                                                              | Ash does not cite Wren's document                                                                                                                                                                                                                                                                                              |
| V9     | Clarification 2                    | Add the URL `https://www.notion.so/...` as knowledge                                                                                                                                          | Refused with the hint to connect it as a tool                                                                                                                                                                                                                                                                                  |
| V10    | US3, FR-019–021                    | Wren → Tools → add the fake MCP server (`pnpm mcp:fake`, `http://localhost:4010/mcp`) → Test                                                                                                  | Lists `lookup_note` (Read) and `create_note` (Unknown → Write). "Automatic" is disabled for `create_note`                                                                                                                                                                                                                      |
| V11    | US3, FR-022/023, SC-004            | Set `lookup_note` to Automatic and `create_note` to Needs approval. Ask "Look up note 7 and save a summary"                                                                                   | `lookup_note` runs and is cited as `[T1]`. The approval card names Wren, the tool, the source and the args. **Decline**: the fake server's call log shows 0 `create_note` calls. Repeat and **Approve**: exactly 1 call, even if you double-click                                                                              |
| V10-R3 | US3 (R3, C-11)                     | Run `pnpm mcp:fake`. Wren → Tools → Add server `http://localhost:4010/mcp` → Add and test                                                                                                     | `lookup_note` shows Read with only "Needs approval" / "Off"; `create_note` shows "Unknown · treated as write", locked Off. The header value shows as `••••••••` only                                                                                                                                                           |
| V11-R3 | US3 (R3, C-11), FR-022/023, SC-004 | Set `lookup_note` to Needs approval. Ask Wren `What does the note titled "Harbor schedule" say?`. Decline; ask again and Approve; then ask about `"Broken note"` and Approve                  | Each time a card names Wren, `lookup_note`, Fake notes and `title`; the composer is locked until you decide. Decline: 0 calls in the fake server log. Approve: 1 call, the reply cites `[T1]`, and the chip opens the result. Broken note: the card shows "Notes service is down." Reload: all three decisions are still shown |
| V12    | US4, FR-026, SC-012                | Tell Wren "I prefer three contrasting options."                                                                                                                                               | A memory proposal card appears and nothing is stored yet. Accept → the Memory tab lists it. A new conversation reflects the preference. Delete it → a newer conversation doesn't                                                                                                                                               |
| V13    | US5, FR-006                        | Export Wren, delete Juniper, import the file as a new persona                                                                                                                                 | The review lists imported and unsupported fields. The export contains no memory or credentials                                                                                                                                                                                                                                 |
| V14    | FR-031                             | Unset `OLLAMA_API_KEY` and reload chat                                                                                                                                                        | "Add a model key" banner linking to `/settings`. No crash                                                                                                                                                                                                                                                                      |
| V15    | SC-010, FR-032                     | `pnpm test:e2e --grep a11y` and a keyboard-only pass through V2–V4                                                                                                                            | 0 serious or critical axe violations. Everything is operable by keyboard                                                                                                                                                                                                                                                       |
| V16    | R2 lexical fallback                | Set `EMBEDDING_MODEL=none`, re-ingest the fixture, repeat V4                                                                                                                                  | Still cited (`data-retrieval.mode = 'lexical'`)                                                                                                                                                                                                                                                                                |

## Deploy check (SC-011)

Use the README "Deploy to Vercel" button. It sets `OLLAMA_API_KEY`, `BETTER_AUTH_SECRET` and `APP_ENCRYPTION_KEY` and provisions Neon plus a private Blob store. Open the deployment, complete V1, V3 and V4, and note the time from clicking Deploy to the first cited answer. The target is under 15 minutes.
