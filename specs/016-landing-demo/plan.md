# Implementation Plan: Landing demo

**Branch**: `spec/016-plan` | **Date**: 2026-11-25 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `specs/016-landing-demo/spec.md` (clarified 2026-11-25, 5 answers)

## Summary

This plan adds three things to the public landing page:

- a short, silent demo video;
- a no-signup **Try it** sandbox on its own page, `/try`;
- a Deploy with Vercel call to action, shown only once the public repository address is set.

**The sandbox:**

- **Model:** a production-safe **scripted demo model** (`lib/server/demo/`). It answers from one synthetic docs-guide persona's documents, which ship with the app and are searched in memory. It costs nothing in tokens and calls no model provider. The test mock model stays out of production (009 P8); research R1 explains why the spec's "mock model" becomes this demo model.
- **Endpoint:** one public route, `POST /api/demo/chat`. The visitor's browser holds the conversation and sends it with each message, and the server stores nothing about it.
- **Tool:** one read-only lookup, `microsoft_docs_search` on Microsoft Learn's MCP server. It runs only after the visitor approves its card. The approval travels as a signed, short-lived token, so the server needs no record of it.
- **Limits:** a new counters table keyed by a daily-salted IP hash, plus a total key. Per visitor: 20 messages and 5 lookups an hour. In total: 500 messages and 100 lookups a day.
- **Switch:** a Settings switch, off by default, stored in `workspace_settings.features.demo`.
- **Isolation:** the sandbox's code can read nothing of the owner's except that switch. An import rule and tests enforce it.

**The video** is recorded with one command (`pnpm demo:record`), a Playwright script that runs against the mock model with seeded synthetic data. The page shows it with a poster image, a pause control and a text description, and doesn't autoplay when the visitor prefers reduced motion.

## Technical Context

**Language/Version**: TypeScript 5, Node.js 24 (as the app)

**Primary Dependencies**: no new dependencies. Existing ones used:

- Next.js 16 (App Router, route handlers), AI SDK 7 (`streamText`, `createUIMessageStreamResponse`, `tool`, the `LanguageModelV4` interface from `@ai-sdk/provider` via `ai`);
- `@ai-sdk/mcp` (through the existing `guardedToolFetch`);
- Drizzle, zod, Vitest, Playwright (including its video recording, for the demo video).

**Storage**: Postgres (Neon; PGlite in development and tests).

- One new table, `demo_rate_counters` ([data-model.md](./data-model.md)), in one migration.
- The switch adds a `demo` key to the existing `workspace_settings.features` JSON. That's a code default, so no migration is needed.
- No conversation, message, IP address or approval is stored.

**Testing**:

- **Unit:** the demo model's replies (a cited answer, "not covered", the tool call, the answer after a tool result, a decline, a tool failure); the in-memory search; the visitor key (daily salt, no raw IP); the approval token (sign, verify, expiry, tampering, wrong visitor).
- **Integration:** `/api/demo/chat`:
  - refused when the switch is off;
  - both limits and their two messages;
  - size limits;
  - approval forgery refused;
  - the tool limited to one host and one tool;
  - no owner data read or written (SC-003), with a seeded owner whose data must not appear;
  - nothing stored after a visit.
- **Route sweep:** `/api/demo/chat` and `/try` listed as public with reasons.
- **E2E:**
  - `/try` with the switch on: a suggested question, a citation, the approval card against the fake MCP server, decline, reload;
  - `/try` with the switch off;
  - the landing page's video controls and Deploy visibility;
  - axe at desktop and 360 px.

**Target Platform**: Vercel (Fluid compute) and self-hosting, as the app.

**Project Type**: a web application (features inside the existing Next.js app) plus a Playwright recording script.

**Performance Goals**:

- a cited answer within 30 seconds of arriving (SC-001); the scripted model answers in well under a second;
- a tool lookup times out after 10 s;
- the video is 30–45 s and at most 4 MB.

**Constraints**:

- **Public:** no account, and no personal data kept.
- **Isolation:** nothing of the owner's is reachable (FR-010).
- **Outbound:** one allow-listed host, `learn.microsoft.com`, through the 009 guards.
- **Content:** synthetic only (C-13, constitution V).
- **Default:** off on new deployments (FR-013).

**Scale/Scope**: one demo persona and one tool. Up to 500 messages and 100 lookups a day in total.

## Constitution Check

_GATE: passes before Phase 0; re-checked after Phase 1._

| Principle                                  | How the plan meets it                                                                                                                                            |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Independent open source governance      | No new dependency. The demo persona and its documents are synthetic and ship with the public engine.                                                             |
| II. Solo-user-first simplicity             | No visitor accounts. One persona, one tool, one switch, off by default.                                                                                          |
| III. Grounded by default                   | The demo model answers only from the demo documents, with citations. When the documents don't cover a question, it says so. The tool result is cited (T1).       |
| IV. The user approves every lasting change | The one tool call stops at an approval card, and a declined call never runs. Nothing lasting changes: no memory, persona or schedule writes, and nothing stored. |
| V. Privacy boundary                        | No owner data is reachable (import rule and tests). Visitors are counted by a daily-salted IP hash; no raw IP, cookie or conversation is stored.                 |
| VI. Provider-agnostic models               | No provider is used. The scripted demo model is labelled as a demo.                                                                                              |
| VII. Serverless-friendly, durable state    | Stateless requests. The only durable state is the counters, in Postgres, shared across instances.                                                                |
| VIII. Accessible by default                | Keyboard operable, axe at desktop and 360 px, reduced motion (no autoplay), a pause control and a text description for the video.                                |
| IX. Tested behaviour at trust boundaries   | Threat rows DM1–DM8, each with a test and a removal check, before the switch is turned on in production (FR-017).                                                |

**Result:** passes. There are no violations, so Complexity Tracking stays empty.

**Re-check after Phase 1:** passes. The design adds one public route, one public page and one table. Each sits on a boundary covered by a threat row ([research.md](./research.md) R12).

## Project Structure

### Documentation (this feature)

```text
specs/016-landing-demo/
├── plan.md              # this file
├── research.md          # R1–R13: decisions
├── data-model.md        # demo_rate_counters, the switch, the demo content
├── quickstart.md        # D1–D15 validation scenarios
├── contracts/
│   ├── demo-chat.md     # POST /api/demo/chat
│   ├── try-page.md      # /try, the landing entry, the Settings switch
│   └── video.md         # pnpm demo:record and the landing video
└── checklists/requirements.md
```

### Source Code (repository root)

```text
lib/server/demo/                 # the sandbox: imports nothing owner-scoped (R11)
├── content/                     # synthetic docs-guide documents (Markdown) and persona
├── persona.ts                   # name, instructions, suggested questions
├── search.ts                    # in-memory passage search over content/
├── demo-model.ts                # scripted replies, a plain function (production-safe, R1)
├── learn-tool.ts                # microsoft_docs_search via guardedToolFetch (R5)
├── approval-token.ts            # HMAC-signed approval tokens (R4)
├── visitor.ts                   # daily-salted IP hash (R6)
├── limits.ts                    # demo counters: per visitor and total (R7)
├── switch.ts                    # reads workspace_settings.features.demo (R8)
└── handle-demo-chat.ts          # the request pipeline
app/api/demo/chat/route.ts       # thin public route
app/try/page.tsx                 # the public sandbox page (R9)
components/demo/                 # sandbox chat UI, reusing message-item and the tool card
components/landing-page.tsx      # Try it entry, video section, Deploy CTA (R10)
components/settings/demo-switch.tsx
lib/server/actions/settings.ts   # setDemoEnabled (withOwner)
lib/server/db/schema.ts          # demo_rate_counters
drizzle/0023_demo_sandbox.sql
proxy.ts                         # /try added to the public paths
scripts/record-demo.ts + playwright.demo.config.ts   # pnpm demo:record (R13)
public/demo/                     # demo.webm, poster.png
tests/unit/demo-*.test.ts
tests/integration/demo-chat.test.ts, route-sweep.test.ts
tests/e2e/try-sandbox.spec.ts, landing-demo.spec.ts
```

**Structure decision:** all of the sandbox's server code lives in `lib/server/demo/`. An ESLint `no-restricted-imports` rule keeps owner-scoped modules out of it: `lib/server/repos/**`, `lib/server/chat/**`, `knowledge`, `memory`, `tool-service` and `mcp/policy`. A unit test checks the import graph too.

**PR slices:**

- **PR1:** the sandbox server (US2 core). Content, search, the demo model, the limits, the visitor key, the switch (server side and the `setDemoEnabled` action, which refuses to turn the demo on in Vercel production until PR4), `/api/demo/chat` without the tool, and the migration. Off by default.
- **PR2:** the `/try` page, the tool with its approval token, the Settings switch UI, the proxy change, and the e2e tests.
- **PR3:** the video script and assets, the landing video section, the Try it entry, and the Deploy CTA (US1, US3).
- **PR4:** threat rows DM1–DM8 with removal checks; then the production guard on `setDemoEnabled` is removed, so the sandbox can be turned on in production only once its threat record is closed (FR-017; analyze C1); the docs, and the quickstart record.

## Complexity Tracking

No constitution violations to justify.
