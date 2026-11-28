# Research: Landing demo

Decisions for [plan.md](./plan.md). Each entry gives the decision, why, and the alternatives considered.

## R1 — The sandbox's model: a scripted demo model, not the test mock

- **Decision:** add `lib/server/demo/demo-model.ts`, a small, deterministic object implementing the AI SDK's `LanguageModelV4` interface directly (`doGenerate` and `doStream`).
  - It picks passages with the demo search (R2) and answers with their markers, or says its sources don't cover the question.
  - On the tool question, it emits one `learn_search` tool call. After a tool result, it answers from it with marker `[T1]`; after a decline or an error, it says it couldn't check.
  - It calls no provider and costs no tokens.
- **Built (PR1, 2026-11-28):** the demo model is a plain deterministic function, `demoReply()`, not a `LanguageModelV4`. The sandbox writes the studio's UI message parts itself (`createUIMessageStream`), so it needs no model interface or tool loop, and it imports nothing from `ai` or `ai/test`. Same behaviour, fewer moving parts.
- **Why:** the spec's FR-008 and SC-004 say "the mock model only", meaning no token cost (Q15). But the test mock (`lib/server/ai/mock-model.ts`) uses `ai/test`. It is refused on Vercel production and kept out of production code paths (009 FR-027, threat row P8). The sandbox has to run in production, so it needs its own scripted model with the same zero-cost property. It doesn't widen what P8 protects: the demo model is only ever used by the sandbox, never by `getChatModel`.
- **Spec impact:** FR-008 and SC-004 now read "a scripted demo model (no model provider, no token cost)". The test mock stays test-only. The page labels the replies as scripted, synthetic demo content.
- **Alternatives:**
  - _Allow the test mock in production when the demo is on:_ weakens P8. Rejected.
  - _A real model with a small budget:_ out of scope (Q15).

## R2 — The persona's documents and search

- **Decision:** synthetic Markdown documents in `lib/server/demo/content/` (about 4 files, 20–40 passages) describe a fictional product, "Lanternfly Notes", so the docs guide has something to be a guide to.
  - They are split into passages by heading when the module loads.
  - Passages are scored by term overlap (BM25-style, with stop words removed). The top 3 above a threshold become the citations, `[1]` to `[3]`.
  - There's no database and no embeddings.
  - The tool covers real Microsoft documentation, so one suggested question ("How do I … in Azure?") naturally leads to a lookup.
- **Why:** it costs nothing, gives the same result on every instance, and can't reach owner knowledge (FR-010).
- **Alternatives:**
  - _Seed a demo persona into the owner's database:_ mixes demo and owner data, which FR-010 forbids. Rejected.
  - _Embeddings:_ need a provider call per question. Rejected.

## R3 — Conversation state: in the visitor's browser

- **Decision:** the client keeps the conversation in memory, not in `localStorage`. Each request sends the last 12 messages as text only.
  - Each message is at most 8,000 characters, the studio limit (FR-014). The request body is at most 64 KB.
  - The server validates the request, answers, and stores nothing.
  - Reloading the page clears the conversation (US2 scenario 5).
- **Why:** nothing to store or delete, nothing to leak between visitors (FR-011).
- **Alternatives:**
  - _Server-side visits with a TTL:_ stores visitor text. Rejected.
  - _`sessionStorage`:_ would survive a reload, which the spec rules out.

## R4 — Approving the tool without storing anything

- **Decision:** when the demo model asks for `learn_search`, the server returns an approval request carrying a token: `base64url(payload).base64url(HMAC-SHA256)`.
  - The payload holds the tool name, a hash of the arguments, the visitor key (R6) and an expiry (10 minutes).
  - The signing key is derived from `APP_ENCRYPTION_KEY` with HKDF and the label `persona-studio/demo-approval/v1`, so there is no new secret.
  - The client sends the token back with `approved: true` or `false`. The server checks the signature, the expiry, the visitor, and that the arguments match before running anything.
  - A replayed token runs the lookup again, but every run counts against the lookup limits. The tool is read-only.
  - The visitor binding only holds when visitor IPs are known (on Vercel, or with `DEMO_TRUST_FORWARDED_FOR=1`). Otherwise every visitor shares the key `untrusted`, so a token works for any visitor; the signature, arguments and expiry checks still apply (analyze U2).
- **Why:** constitution IV needs the visitor's decision before the call runs. FR-011 rules out storing a pending call.
- **Alternatives:**
  - _Store pending calls:_ stores visitor data. Rejected.
  - _Trust a client flag:_ a forged "approved" with any arguments could run anything. Rejected.

## R5 — The tool: Microsoft Learn's MCP server, search only

- **Decision:** the endpoint is `https://learn.microsoft.com/api/mcp` (Streamable HTTP, no account). It was checked on 2026-11-25 on the server's public repository; its endpoint and terms are rechecked when building.
  - Only `microsoft_docs_search` is offered, with one argument, `query`, at most 200 characters. It appears to the model as `learn_search`.
  - The other tools aren't offered. `microsoft_docs_fetch` takes any URL, and `microsoft_code_sample_search` isn't needed.
  - The client is opened through the existing `guardedToolFetch`, which gives fresh DNS checks, pinned addresses and no redirects. A demo allow-list holds exactly one host, `learn.microsoft.com`, and anything else is refused before connecting.
  - The call has a 10 s timeout and no retries.
  - The result is cut to the top 3 items of at most 1,000 characters each, and treated as untrusted data, as studio tool results are.
  - The fake MCP server (`tests/fake-mcp`) stands in for it in tests, through a test-only URL override that is refused on Vercel production, like the loopback rule (009 O6).
- **Alternatives:** none needed (clarified Q1: no backup server).

## R6 — Recognising a visitor: a daily-salted IP hash

- **Decision:** `visitorKey = hex(HMAC-SHA256(daySalt, ip))`, with `daySalt = HKDF(APP_ENCRYPTION_KEY, "persona-studio/demo-visitor/v1", UTC date)`.
  - The raw IP is never stored or logged, and keys from different days can't be linked.
  - The IP comes from the first `x-forwarded-for` entry on Vercel, where the platform sets it.
  - Elsewhere, the header is trusted only when `DEMO_TRUST_FORWARDED_FOR=1`. Otherwise every visitor shares the key `"untrusted"`, so the per-visitor limit acts as a second total limit (documented).
  - No cookie is set.
- **Why:** clarified Q3.
- **Alternatives:** a cookie or both, as considered in clarify.

## R7 — The limits

- **Decision:** a new table, `demo_rate_counters (key, action, window_start, count)`, with the same conditional upsert as `consumeRateLimit`. The shared fixed-window logic is moved into a helper that both use.

  | Key         | Action         | Window      | Default limit | Env                           |
  | ----------- | -------------- | ----------- | ------------- | ----------------------------- |
  | visitor key | `demo_message` | 1 hour      | 20            | `DEMO_RATE_MESSAGES_PER_HOUR` |
  | visitor key | `demo_lookup`  | 1 hour      | 5             | `DEMO_RATE_LOOKUPS_PER_HOUR`  |
  | `all`       | `demo_message` | 1 day (UTC) | 500           | `DEMO_RATE_MESSAGES_PER_DAY`  |
  | `all`       | `demo_lookup`  | 1 day (UTC) | 100           | `DEMO_RATE_LOOKUPS_PER_DAY`   |
  - The total is checked first. When it's used up, the reply is "The demo is busy. Try again later." without charging the visitor.
  - When the visitor's limit is used up, the reply is "You've reached the demo's limit. Try again in N min."
  - A lookup is charged when it is approved, before the call. Answering an approval card is not a new message: it charges the lookup limits only, and only when approved (analyze A1). A decline charges nothing.
  - On each write, rows of that action older than two windows are deleted for any key (analyze U1).

- **Why `rate_limit_counters` isn't reused:** it's keyed by `owner_id` (a foreign key to the owner). Demo counters belong to no owner, and keeping them apart keeps the owner-scoped table and its sweep unchanged.

## R8 — The switch

- **Decision:** the switch is `workspace_settings.features.demo` (a boolean, default `false` in code; no migration). It is read per request with no cache, so a change applies on the next request. `/try` and `/api/demo/chat` find it through `getDeploymentOwnerId()`.
  - The owner changes it in Settings with `setDemoEnabled` (`withOwner`, zod).
  - The setting's text says that the sandbox is public, uses scripted replies, and makes outbound lookups to Microsoft Learn.
- **Why:** clarified Q4. `features` already holds the rooms switch.

## R9 — `/try`, a public page

- **Decision:** `app/try/page.tsx` is a server page.
  - When the switch is on, it renders the sandbox client.
  - When it's off, or no owner exists yet, it shows "The demo isn't available right now." with a link home (clarified Q5).
  - `proxy.ts` adds `try` to its excluded paths. The route sweep lists `/try` and `/api/demo/chat` as public, each with a reason and its own tests.
  - The page uses the studio's message rendering (`message-item`, `tool-call-card`). The citation panel shows the passage from the citation part itself, so it needs no `getCitation` call.

## R10 — The landing page

- **Decision:** the landing page becomes dynamic so that it can read the switch.
  - The hero gets a **Try it** button when the switch is on.
  - A "See it work" section holds the video.
  - When `NEXT_PUBLIC_REPO_URL` is set to an `https://github.com/…` address, a Deploy section shows `https://vercel.com/new/clone?repository-url=<url>` and the line "You'll need a Vercel account and a model provider key." This replaces the constant `repoUrl = null` (#187, #215).
  - Any other value is ignored.

## R11 — Keeping owner data out of reach

- **Decision:**
  - **Imports:** an ESLint `no-restricted-imports` rule for `lib/server/demo/**` and the demo route blocks owner-scoped modules: repos, chat, knowledge, memory, tool-service, the MCP policy and settings-service writes. Only `switch.ts` may import the workspace settings read and `getDeploymentOwnerId`.
  - **Tests:** a unit test parses the import graph. An integration test seeds an owner with personas, knowledge, memory and tools, runs a full sandbox session, and checks that none of it appears and that no owner table changed.

## R12 — Threat rows (planned, closed in PR4)

| Row | Threat                                            | Control                                                                  | Test                             |
| --- | ------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------- |
| DM1 | Anonymous cost abuse                              | Scripted model (no tokens), per-visitor and total limits                 | demo-chat limits                 |
| DM2 | Outbound requests to other hosts (SSRF)           | One allow-listed host, `guardedToolFetch`, search tool only              | demo learn-tool host refusal     |
| DM3 | Owner data reached from the sandbox               | Import rule, no owner-scoped reads                                       | demo isolation test              |
| DM4 | A forged or altered approval                      | HMAC token bound to the arguments, visitor and expiry                    | approval-token tamper tests      |
| DM5 | Visitor privacy                                   | Daily-salted IP hash; no raw IP, cookie or conversation stored           | visitor-key and no-storage tests |
| DM6 | Prompt injection through messages or tool results | Scripted model ignores instructions; tool output cut and treated as data | injection replies test           |
| DM7 | The test mock reaching production via the demo    | The demo model doesn't import `ai/test`; the P8 check still passes       | build check, import test         |
| DM8 | The sandbox exposed by default                    | Off by default; refused when off                                         | switch tests                     |

## R13 — The video

- **Decision:** `pnpm demo:record` runs `scripts/record-demo.ts` with `playwright.demo.config.ts`.
  - It sets 1280×720 recording, `video: "on"` and `AI_PROVIDER=mock`, and starts the app on a fresh PGlite seeded with three synthetic personas, documents and a room.
  - It walks the six moments of US1 with fixed pauses.
  - It writes `public/demo/demo.webm` (VP8, Playwright's format) and `public/demo/poster.png`.
- **No conversion step:** an MP4 would need ffmpeg, a new dependency, so there is none. Browsers that can't play WebM see the poster and the text description.
- **On the page:** the video is `muted loop playsInline`. It autoplays only when `prefers-reduced-motion` isn't set, and has a visible pause/play button.
- **Size:** at most 4 MB, enforced by a unit test.
