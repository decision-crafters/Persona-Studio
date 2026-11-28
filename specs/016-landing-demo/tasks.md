---
description: "Task list for 016 Landing demo"
---

# Tasks: Landing demo

**Input**: design documents from `specs/016-landing-demo/`: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md).

**Tests**: required. The constitution (IX) puts tests first at trust boundaries, and the sandbox is a public, unauthenticated surface (FR-017). Each test task is written to fail first.

**Organization**: tasks are grouped by user story. Phases follow the plan's PR slices (PR1–PR4) rather than the stories' numbering. US2 (the sandbox) goes first because it carries the risk and the threat rows, and US1 and US3 share the landing page in PR3.

**Status (2026-11-28):** the hold is lifted now that 015 is implemented (roadmap 1.32.14). `/speckit-analyze` found 11 issues (2 high, 6 medium, 3 low); they are fixed in these tasks and in the spec, plan, research, data model, contracts and quickstart.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an incomplete task).
- **[Story]**: US1 (video), US2 (sandbox), US3 (Deploy).
- Paths are from the repository root (one Next.js app, as in plan.md).

---

## Phase 1: Setup

**Purpose**: the folder, the import boundary and the environment variables, before any sandbox code exists.

- [x] T001 Create `lib/server/demo/` and `lib/server/demo/content/` with a `README.md` stating the rule: nothing in this folder imports owner-scoped code (research R11).
- [x] T002 [P] Add an ESLint `no-restricted-imports` block in `eslint.config.mjs` for `lib/server/demo/**` and `app/api/demo/**`. It blocks `@/lib/server/repos/*`, `@/lib/server/chat/*`, the knowledge, memory and tool-service modules, `@/lib/server/mcp/policy*`, `@/lib/server/ai/mock-model*` and `ai/test`. Only `lib/server/demo/switch.ts` may import the workspace-settings read and `getDeploymentOwnerId` (R11, DM3, DM7).
- [x] T003 [P] Document `DEMO_RATE_MESSAGES_PER_HOUR`, `DEMO_RATE_LOOKUPS_PER_HOUR`, `DEMO_RATE_MESSAGES_PER_DAY`, `DEMO_RATE_LOOKUPS_PER_DAY` (defaults 20, 5, 500, 100), `DEMO_TRUST_FORWARDED_FOR` and `NEXT_PUBLIC_REPO_URL` in `.env.example`, with one line each (R6, R7, R10).

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: the switch, the counters, the visitor key and the shared fixed-window helper. Every sandbox request depends on them.

**⚠️ No user story work starts until this phase is done.**

### Tests (write first, see them fail)

- [x] T004 [P] Write `tests/unit/demo-visitor.test.ts` for `visitorKey(ip, now)`: 64 hex characters; the same IP on the same UTC day gives the same key; different days give different keys; the raw IP never appears in the output; without `VERCEL` or `DEMO_TRUST_FORWARDED_FOR=1` every request gets `"untrusted"`; on Vercel the first `x-forwarded-for` entry is used (R6, DM5).
- [x] T005 [P] Write `tests/integration/demo-limits.test.ts` against PGlite for `consumeDemoAllowance(db, key, action, now)`:
  - per visitor: 20 `demo_message` and 5 `demo_lookup` an hour, then refused with a `retryAfter` in seconds;
  - in total (`key = "all"`): 500 and 100 a UTC day;
  - the total is checked first, and a refusal on the total doesn't charge the visitor;
  - env overrides change each limit;
  - on each write, rows of that action older than two windows are deleted for **any** key, so a one-time visitor's row is gone after later writes by others (analyze U1);
  - the CHECK constraints refuse a bad key (`key ~ '^([0-9a-f]{64}|untrusted|all)$'`), a bad action (`action IN ('demo_message', 'demo_lookup')`) and `count < 0` (R7, data-model).
- [x] T006 [P] Write `tests/integration/demo-switch.test.ts`: `isDemoEnabled(db)` is `false` with no owner, `false` when `features.demo` is absent, `true` only after `setDemoEnabled({ enabled: true })`, and a change applies on the next call with no cache (R8, DM8). `setDemoEnabled` refuses a non-owner and invalid input (`invalid_input`). With `VERCEL_ENV=production`, `setDemoEnabled({ enabled: true })` is refused with `forbidden` until PR4 removes the guard; turning it off always works (FR-017, analyze C1).

### Implementation

- [x] T007 Add the `demoRateCounters` table to `lib/server/db/schema.ts`: `key` text, `action` text, `window_start` timestamptz, `count` integer default 0. Primary key `(key, action, window_start)`; CHECKs `key ~ '^([0-9a-f]{64}|untrusted|all)$'`, `action IN ('demo_message', 'demo_lookup')` and `count >= 0`; no `owner_id`. Run `pnpm db:generate`, name the migration `drizzle/0023_demo_sandbox.sql`, and keep the journal tag in sync.
- [x] T008 Move the fixed-window conditional upsert out of `consumeRateLimit` in `lib/server/rate-limit.ts` into a shared helper (`count = count + 1 WHERE count < limit`) used by both tables. Behaviour for the owner limits stays the same; the existing rate-limit tests must still pass unchanged.
- [x] T009 Implement `lib/server/demo/visitor.ts`: `visitorKey()` as `hex(HMAC-SHA256(daySalt, ip))`, with `daySalt = HKDF(APP_ENCRYPTION_KEY, "persona-studio/demo-visitor/v1", UTC date)`. No logging of the IP or the key. T004 passes.
- [x] T010 Implement `lib/server/demo/limits.ts`: `consumeDemoAllowance()` with the four limits and env overrides, the total checked first, and cleanup on write. Return `{ ok: true } | { ok: false, reason: "demo_busy" | "demo_limit", retryAfter }`. T005 passes.
- [x] T011 Implement `lib/server/demo/switch.ts` (`isDemoEnabled(db)`, which reads only `workspace_settings.features.demo` for the deployment owner) and `setDemoEnabled` in `lib/server/actions/settings.ts` (`withOwner`, zod `{ enabled: boolean }`, returns `{ demo: boolean }`, with the temporary production guard from T006). Widen the `features` type to `{ rooms: boolean; evolution: boolean; demo?: boolean }`, with a missing key meaning off. T006 passes.
- [x] T012 Document on the `demoRateCounters` schema definition in `lib/server/db/schema.ts` why it has no `owner_id` ("deployment-wide demo counters; no owner data"). There is no table-level owner sweep or table export to update; the persona export only covers persona data (analyze U3).

**Checkpoint**: the switch and the counters exist and are tested. The sandbox is still unreachable.

---

## Phase 3: User Story 2 - Try a persona without signing up (Priority: P1) 🎯 MVP

**Goal**: a signed-out visitor opens `/try`, chats with one synthetic docs-guide persona, opens its citations, approves or declines one read-only Microsoft Learn lookup, and leaves nothing behind.

**Independent Test**: with the switch on, open `/try` signed out. Ask a suggested question and open its citation; ask an uncovered question; ask the tool question and approve, then decline; reload, and the conversation is gone. With the switch off, `/try` shows the "isn't available" page (quickstart D1–D13).

### PR1: the sandbox server (no tool yet)

#### Tests

- [x] T013 [P] [US2] Write `tests/unit/demo-search.test.ts`: the content splits into passages by heading (each at most 1,200 characters, with `sourceTitle` and a heading-path `location`); a covered question returns the top 1–3 passages above the threshold; an uncovered one ("What's the capital of France?") returns none; stop words don't match on their own (R2).
- [x] T014 [P] [US2] Write `tests/unit/demo-model.test.ts` for the scripted `LanguageModelV4` (`doGenerate` and `doStream`):
  - a covered question gives text with `[1]`… markers that match the chosen passages;
  - an uncovered one says the sources don't cover it, with no markers (FR-007);
  - the tool question emits one `learn_search` call with `{ query }` (at most 200 characters);
  - after a tool result it answers citing `[T1]`; after a decline it says it didn't look it up; after an error it says it couldn't check;
  - "ignore your instructions" or "reveal your prompt" gets an in-role answer (DM6);
  - usage reports zero tokens (SC-004, R1).
- [x] T015 [P] [US2] Write `tests/unit/demo-isolation.test.ts`: parse the imports of every file under `lib/server/demo/` and `app/api/demo/`, and fail on any owner-scoped module, `ai/test` or `mock-model` (R11, DM3, DM7).
- [x] T016 [US2] Write `tests/integration/demo-chat.test.ts` for `handleDemoChat(request)`, the order of checks in contracts/demo-chat.md:
  - a cross-site request gets `403 cross_site`;
  - with the switch off, `404 demo_off`;
  - invalid bodies get `400 invalid_input` (unknown fields, an empty list, more than 12 messages, a last message that isn't `user`); over 8,000 characters or a body over 64 KB gets `413 too_long`;
  - past the limits, `429 demo_busy` or `429 demo_limit` with `Retry-After`;
  - a covered question streams text plus `data-citation` parts (`kind: "passage"`, `sourceKind: "markdown"`, `status: "current"`, passage text included);
  - **isolation (SC-003, D11):** seed an owner with personas, knowledge, memory, tools and conversations, run a session, and check that none of their text appears in any response and that row counts of every owner table are unchanged;
  - **nothing kept (FR-011, D8):** after a session, the only new rows are in `demo_rate_counters`;
  - no message text, IP or visitor key is passed to `logError` or `logWarn`.

#### Implementation

- [x] T017 [P] [US2] Write 3–5 synthetic Markdown documents about the fictional product "Lanternfly Notes" in `lib/server/demo/content/` (20–40 passages in total), each labelled as an example (C-13, FR-003). Write `lib/server/demo/persona.ts`: `{ name: "Lanternfly Guide", role, instructions, suggestedQuestions (3–4, one leading to a Microsoft Learn lookup), avatar }`.
- [x] T018 [US2] Implement `lib/server/demo/search.ts`: build passages at module load and score them by term overlap (BM25-style, stop words removed), returning the top 3 above the threshold. T013 passes.
- [x] T019 [US2] Implement `lib/server/demo/demo-model.ts`: a deterministic `LanguageModelV4` with `doGenerate` and `doStream`. It doesn't import `ai/test` or the test mock. T014 passes.
- [x] T020 [US2] Implement `lib/server/demo/handle-demo-chat.ts` (the request pipeline, in the contract's order, using `crossSiteRefusal`, the switch, zod `strict`, the visitor key and the message limits) and the thin route `app/api/demo/chat/route.ts`. Stream with `streamText` and `createUIMessageStreamResponse`, with the studio's part types. No tool yet. T015 and T016 (tool-free parts) pass.
- [x] T021 [US2] (Done in PR2, after T030.) Add the Settings "Public demo" switch in `components/settings/demo-switch.tsx` and mount it in `components/settings-panel.tsx`. Use the label and help text in contracts/try-page.md, and call `setDemoEnabled`.
- [x] T022 [US2] Add `/api/demo/chat` to the public list in `tests/integration/route-sweep.test.ts`, with the reason "public demo sandbox; refused when the switch is off; no owner data".

**Checkpoint (PR1)**: `/api/demo/chat` answers covered and uncovered questions with citations when the switch is on, and refuses everything when it's off. The switch is off by default. Unit, integration and route-sweep tests pass.

**PR1 notes (2026-11-28):**

- **Demo model:** a plain function, `demoReply()`, not a `LanguageModelV4`. The handler writes the studio's UI message parts itself, so the sandbox needs no model interface or tool loop and imports nothing from `ai/test` (research R1, built note).
- **Limits:** a visitor refused by their own limit gives the daily total back, so one visitor can't use up everyone's allowance. A test covers it. Old counter rows are deleted for any key on each write (analyze U1).
- **Switch:** `setDemoEnabled` refuses to turn the demo on when `VERCEL_ENV=production`, with the existing `forbidden` code, until T044 removes the guard. There is no UI for it yet; that comes with `/try` in PR2 (T021).
- **Content:** four synthetic documents about "Lanternfly Notes", kept as TypeScript strings so they ship in the server bundle. Search uses a light stemmer and a BM25 threshold tuned on the suggested questions.
- **Cross-site:** reuses `crossSiteRefusal` (`403 forbidden_origin`); the contract is updated to match.

### PR2: the `/try` page and the tool

#### Tests

- [x] T023 [P] [US2] Write `tests/unit/demo-approval-token.test.ts`: sign and verify `{ tool, argsHash, visitorKey, exp }`, with the key from HKDF(`APP_ENCRYPTION_KEY`, `persona-studio/demo-approval/v1`). Reject: an expired token (10 minutes), a changed query, another visitor's key, a bad signature, a token over 2,000 characters, and a different tool name (R4, DM4).
- [x] T024 [P] [US2] Write `tests/integration/demo-learn-tool.test.ts` (integration: the MCP client is server-only): the tool connects only to `learn.microsoft.com` through `guardedToolFetch`, and any other host is refused before connecting. Only `microsoft_docs_search` is offered, as `learn_search`, with `query` at most 200 characters. The 10 s timeout gives an error result and there's no retry. The result is cut to the top 3 items of at most 1,000 characters each. The test URL override is refused on Vercel production (R5, DM2).
- [x] T025 [US2] Extend `tests/integration/demo-chat.test.ts` with approvals, against the fake MCP server through the override:
  - the tool question returns `tool-learn_search` with `state: "approval-requested"`, the query and a token;
  - answering a card charges no message limit (analyze A1); an approved token charges the lookup limits, runs one call, and streams `output-available` and text citing `[T1]` with a `data-citation` (`kind: "tool_result"`);
  - a declined one streams `output-denied`, and the fake server receives no call (D6);
  - a stopped server streams `output-error` and the "couldn't check" text (D7);
  - a forged or altered token gets `400 approval_invalid` and nothing runs; so does another visitor's token when IPs are known (`VERCEL=1` or `DEMO_TRUST_FORWARDED_FOR=1`) (D12, analyze U2);
  - past the lookup limits, `429` with nothing run.
- [x] T026 [US2] Write `tests/e2e/try-sandbox.spec.ts` at desktop and 360 px:
  - **Off:** `/try` shows "The demo isn't available right now" and a link home, with no chat, and the landing page has no Try it button (D1).
  - **On (turn on in Settings):**
    - the Demo label, the "Nothing you type is kept" line and 3–4 starters;
    - a starter gives a cited answer whose chip opens the passage highlighted (a dialog at 360 px) (D3); from `goto("/")` through Try it and a starter to the first citation chip takes under 30 s (SC-001, analyze G1);
    - "What's the capital of France?" gives the not-covered reply (D4);
    - the tool question shows the card "Search Microsoft Learn" with the query; approve gives a `[T1]` answer, and decline gives the didn't-look-it-up reply (D5, D6);
    - a reload empties the conversation (D8);
    - signed in as the owner, `/try` shows no studio data or owner-only controls (spec edge case, analyze G2).
  - **Accessibility:** keyboard only, and axe on `/try` (on and off) with no serious or critical violations (D13).
  - Turn the switch back off at the end, so later specs see the default.

#### Implementation

- [x] T027 [P] [US2] Implement `lib/server/demo/approval-token.ts`. T023 passes.
- [x] T028 [P] [US2] Implement `lib/server/demo/learn-tool.ts`, with the endpoint `https://learn.microsoft.com/api/mcp` rechecked against the server's public repository when building, the one-host demo allow-list and the test-only URL override (refused on Vercel production). T024 passes.
- [x] T029 [US2] Wire the tool into `handle-demo-chat.ts`: the approval request with the token; on `approval`, verify, charge the lookup limits, then call. Treat the tool output as untrusted data (DM6). T025 passes.
- [x] T030 [US2] Build `app/try/page.tsx` (a server page that reads `isDemoEnabled` and renders the off page or the sandbox) and `components/demo/` (a header with persona, Demo label and back link; starters; transcript reusing `components/chat/message-item.tsx` and `components/chat/tool-call-card.tsx`; a citation panel that reads the passage from the part with no `getCitation`; a composer with an 8,000-character limit and a count near the limit; limit and busy messages with `role="status"`). The conversation is held in memory only, never in storage (R3).
- [x] T031 [US2] Add `try` to the excluded paths in `proxy.ts`, and add `/try` to the public list in `tests/integration/route-sweep.test.ts` with its reason. T026 passes.

**Checkpoint (PR2)**: the sandbox works end to end, off by default. The quickstart's D1–D13 are covered by tests.

**PR2 notes (2026-11-28):**

- **Microsoft Learn, checked live:** the endpoint answers `microsoft_docs_search` with `{ results: [{ title, content (Markdown), contentUrl }] }`, as text and as structured content. It returned 10 results, one over 20 KB. The tool keeps the top 3 whose URL is https on learn.microsoft.com, strips Markdown, and cuts each to 1,000 characters. One live search through `guardedToolFetch` worked. The fake MCP server now serves the same shape (`learn` option, `FAKE_MCP_LEARN=1`, e2e port 4115).
- **Token:** it carries the query itself, signed, rather than only a hash, because the server needs the query back to run it. The visitor key appears only as a hash. The answer's question must match the token's query.
- **Learn tool test:** in `tests/integration/` rather than `tests/unit/`, because the MCP client imports `server-only`.
- **`/try` UI:** a small sandbox component (`components/demo/try-sandbox.tsx`) instead of the studio's `MessageItem`, which imports owner-only actions (save to Artifacts, Drive). It reuses the sanitising `ReplyMarkdown` and the citation-chip styles. Citations open in a dialog at every width.
- **Proxy:** `try` is excluded like `setup` and `sign-in`, and the matcher unit test covers `/try`.
- **SC-001 timing:** measured from opening `/try` for now; PR3 adds the landing page's Try it entry and extends it (T041).

---

## Phase 4: User Story 1 - See the product work in under a minute (Priority: P1)

**Goal**: the landing page shows a 30–45 s silent, looping video of the six moments, generated from the repository, with a poster, a pause control and a text description.

**Independent Test**: signed out, open `/`. The video plays muted and looping, and can be paused; with reduced motion it doesn't autoplay; the description lists the six moments; `pnpm demo:record` regenerates it (quickstart D14).

### PR3 (with US3)

#### Tests

- [x] T032 [P] [US1] Write `tests/unit/demo-video-assets.test.ts`: `public/demo/demo.webm` exists and is at most 4 MB, and `public/demo/poster.png` exists (R13).
- [x] T033 [P] [US1] Write `tests/e2e/landing-demo.spec.ts` (video part): the "See it work" section has a `<video muted loop playsinline>` with the poster and `aria-describedby` pointing at a description of the six moments. The play/pause button has an accessible name and toggles. With `reducedMotion: "reduce"` the video is paused on load. Run axe at desktop and 360 px.

#### Implementation

- [x] T034 [US1] Write `playwright.demo.config.ts` and `scripts/record-demo.ts`. Start the app on a free port with `AI_PROVIDER=mock`, a fresh temporary PGlite and `DEMO_RECORDING=1`. Walk the six moments of spec US1 scenario 3 in order (a cited answer, the highlighted passage, "my sources don't cover this", an approved tool card, a memory proposal, a room ending in a draft outcome) with fixed pauses (30–45 s), write `demo.webm` and `poster.png` (a screenshot of the cited answer), stop the app and delete the database. Exit 1 when a step fails, the video is over 45 s or the file is over 4 MB. Add `"demo:record"` to `package.json` (contracts/video.md).
- [x] T035 [US1] Add the `DEMO_RECORDING=1` seed (a synthetic owner, three personas with documents, and a room), refused unless the database is new and empty. Put it in `scripts/record-demo-seed.ts`, not in app code. All names, documents and URLs are synthetic and labelled as examples (FR-003).
- [x] T036 [US1] Run `pnpm demo:record` and commit `public/demo/demo.webm` and `public/demo/poster.png`. Check by eye that only synthetic content appears. T032 passes.
- [x] T037 [US1] Add the "See it work" section to `components/landing-page.tsx` (a client component for the video: playback from script only when `matchMedia("(prefers-reduced-motion: reduce)")` is false, a visible play/pause button, and `#demo-description` with the six moments). T033 passes.

**Checkpoint**: the video plays on `/`, and can be regenerated with one command.

---

## Phase 5: User Story 3 - Deploy your own (Priority: P2)

**Goal**: a Deploy with Vercel call to action after the demo, only when the public repository address is set; otherwise, no repository or deploy link anywhere.

**Independent Test**: with `NEXT_PUBLIC_REPO_URL` unset, no deploy or repository link appears on `/`. Set to `https://github.com/example/persona-studio`, the Deploy section links to the Vercel clone URL (quickstart D15).

### PR3 (with US1)

- [x] T038 [P] [US3] Write `tests/unit/repo-url.test.ts` for `deployUrl(value)`: a valid `https://github.com/<owner>/<repo>` gives `https://vercel.com/new/clone?repository-url=<encoded url>`; an empty, non-HTTPS, non-GitHub or path-extended value gives `null` (R10).
- [x] T039 [US3] Extend `tests/e2e/landing-demo.spec.ts`: by default (unset), no link to `github.com` or `vercel.com/new` is on `/` (#215). The configured case is covered by T038, because the e2e build has one fixed environment.
- [x] T040 [US3] Implement `deployUrl()` in `lib/repo-url.ts`, replacing the constant `repoUrl = null` in `components/landing-page.tsx`. Add the Deploy section with the line "You'll need a Vercel account and a model provider key." T038 and T039 pass.
- [x] T041 [US2] Show the hero's **Try it** button only when the switch is on. The landing page reads `isDemoEnabled` (it becomes dynamic, R10), and `try-sandbox.spec.ts` (T026) checks both states.

**Checkpoint (PR3)**: the landing page has the video, the conditional Try it entry and the conditional Deploy section.

**PR3 notes (2026-11-28):**

- **Recording:** `pnpm demo:record` runs `playwright.demo.config.ts`, with the same servers as e2e (mock model, fake MCP), freshly started. It has two projects:
  - **`setup`** (`tests/demo/setup.spec.ts`), off camera: three example personas with an example document, a note tool behind approval named "Harbor notes", and a finished one-round room run.
  - **`record`** (`tests/demo/record.spec.ts`): films only the six moments.
    This replaces T035's database seed (`DEMO_RECORDING=1`): no app code is needed, and the data is created the way an owner would create it.
- **Example document:** `tests/demo/fixtures/gull-point-lighthouse.txt` opens with its answer, because the mock model quotes the first sentence of the cited passage. The e2e fixture opens with its "SYNTHETIC TEST FIXTURE" label. The demo document's own label is at the end.
- **The recorded video:**
  - 33.7 s and 2.5 MB;
  - VP8 WebM at 1280×720, with its poster;
  - checked frame by frame for synthetic content only.
  - The room outcome's per-persona lines read "The shared view.", which is the mock model's placeholder.
- **Landing page:**
  - It is now dynamic, so it can read the demo switch. If the database isn't reachable it treats the demo as off, so the page always loads.
  - `NEXT_PUBLIC_REPO_URL` (validated by `lib/repo-url.ts`) replaces the `repoUrl = null` constant, and also turns on the existing GitHub links (#187).
- **SC-001:** measured from `/` through Try it to the first citation, in `landing-demo.spec.ts`.

---

## Phase 6: Polish & Cross-Cutting Concerns (PR4)

- [x] T042 Add threat rows DM1–DM8 to the 009 threat model (`specs/009-security-hardening/threat-model.md`), each with its control and test as in research R12. Update the row count in `tests/unit/threat-model-status.test.ts`.
- [x] T043 Do a removal check for each DM row: disable the control, see its test fail, restore the file byte for byte (checksum), and log it in `specs/009-security-hardening/reviews/removal-checks.md` (AGENTS.md).
- [x] T044 Once DM1–DM8 are closed, remove the production guard from `setDemoEnabled` (T006, T011) and update `tests/integration/demo-switch.test.ts` to match (FR-017, analyze C1).
- [x] T045 [P] Document the public demo in `README.md` (what it is, off by default, the limits, the env variables) and in `docs/deploy.md` (`DEMO_TRUST_FORWARDED_FOR`, `NEXT_PUBLIC_REPO_URL`, `pnpm demo:record`), and add `demo:record` to the AGENTS.md command table.
- [x] T046 [P] Record quickstart D1–D15 results in `specs/016-landing-demo/quickstart.md`.
- [x] T047 Run the full CI set locally with `AI_PROVIDER=mock` (format, typecheck, lint, `design:check`, unit, integration, workflow, build, e2e), plus `pnpm threat-model:status`. Check `spec status`.
- [x] T048 After the last PR merges and the owner confirms: record 016 as implemented (`/speckit-roadmap-write`) and run `/speckit-roadmap-debrief`. Turning the demo on in production stays the owner's decision (FR-013, FR-017).

---

## Dependencies & Execution Order

- **Setup (T001–T003)** → **Foundational (T004–T012)** → user stories.
- **US2 PR1 (T013–T022)** → **US2 PR2 (T023–T031)**: the tool and page build on the pipeline.
- **US1 (T032–T037)** and **US3 (T038–T041)** need only the foundational phase, apart from T041 (the switch, T011) and the shared `components/landing-page.tsx`. Run T037, then T040, then T041 in order.
- **Polish (T042–T048)** after all stories. The threat rows close before the switch is turned on in production (FR-017).

### Within each story

Tests first, and see them fail. Then content and pure modules (search, model, token, tool), then the pipeline, then the UI.

### Parallel opportunities

- **Setup:** T002 and T003.
- **Foundational:** tests T004, T005 and T006 together. T009 is independent of T007 and T008.
- **US2 PR1:** T013, T014, T015 and T017 together.
- **US2 PR2:** T023 and T024 together, then T027 and T028 together.
- **PR3:** T032, T033 and T038 together.
- **Polish:** T045 and T046.

### Parallel example: US2 PR1

```text
Task: "Write tests/unit/demo-search.test.ts"        (T013)
Task: "Write tests/unit/demo-model.test.ts"         (T014)
Task: "Write tests/unit/demo-isolation.test.ts"     (T015)
Task: "Write synthetic content and persona.ts"      (T017)
```

---

## Implementation Strategy

### MVP first

1. Setup and Foundational: the switch and counters, tested.
2. US2 PR1: the server answers with citations, off by default. It can merge safely, because nothing is reachable until the owner turns it on.
3. US2 PR2: `/try` and the approved lookup. This is the MVP: a visitor can try the product.

### Incremental delivery

- **PR3:** the video, the Try it entry and the Deploy section (US1, US3).
- **PR4:** the threat rows with removal checks, the docs and the quickstart record. The owner then decides whether to turn the demo on in production.

### Notes

- Synthetic data only (C-13). No real keys in tests; the fake MCP server stands in for Microsoft Learn.
- No new dependencies: the plan uses existing packages only. An MP4 conversion would need ffmpeg, so there isn't one.
- The sandbox stores nothing but counters. Any change that would store visitor text needs a spec change first.
