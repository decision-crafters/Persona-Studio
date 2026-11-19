# 007 spike: Vercel Workflow SDK as the durable run engine (T001)

**Date**: 2026-11-17 · **Branch**: `spike/007-workflow` (throwaway; only this file lands) · **Task**: T001 (research R1)

## Versions and environment

- `workflow@5.3.0`, `@ai-sdk/workflow@2.0.94`, `@workflow/vitest@5.0.7`, `@workflow/world-postgres@5.1.0` (owner-approved pins). Transitively: `@workflow/core@5.3.0`, `@workflow/world-local@5.2.0`, `@workflow/builders@5.0.7`.
- App: `ai@7.0.149`, `@ai-sdk/openai-compatible@3.0.76`, `@ai-sdk/mcp@2.0.82`, `@vercel/queue@0.8.0`. `@ai-sdk/workflow` brings its own `ai@7.0.162` and `@ai-sdk/provider-utils@5.0.74`.
- Node 22.13.0, macOS arm64, Vitest 5.0.5, pnpm 12.3.4.
- pnpm skipped the build scripts for `@swc/core` and `cbor-extract`. **No effect seen**: the SWC transform ran (the platform binary `@swc/core-darwin-arm64` is a normal dependency), and the event log was written and read back (CBOR/devalue). `pnpm approve-builds` was not run.
- Postgres: a temporary PostgreSQL 14.24 cluster (`initdb` under the session scratchpad, TCP only on `127.0.0.1:55432`, trust auth, database `world`). Stopped after the checks. No other database was touched and Docker was not used.
- No live model call; no API keys were read or used. Provider tests use a dummy, non-secret literal key against a local fake server.

Spike code (not to be merged): `spike/007-workflow/`

| File                                         | Purpose                                                                                |
| -------------------------------------------- | -------------------------------------------------------------------------------------- |
| `vitest.spike.config.ts`                     | Vitest config with `workflow()` (run from the repo root)                               |
| `agent.integration.test.ts`                  | Checks 1, 2, 3 and 5 (Local World)                                                     |
| `workflows/agent.ts`                         | Workflows for checks 1–3                                                               |
| `workflows/model-ref.ts`                     | `ModelRef`: a serializable model reference resolved in the model step                  |
| `workflows/restart.ts`, `workflows/steps.ts` | Check 4 workflow, counter steps                                                        |
| `fake-openai.ts`                             | Fake OpenAI-compatible `/chat/completions` server                                      |
| `scripts/driver.mts`, `scripts/restart.sh`   | Standalone World host and kill/restart harness (checks 4, 5)                           |
| `scripts/resolve-hook.mjs`                   | Node resolve hook for the standalone driver (works around the version conflicts below) |
| `scripts/grep-event-log.mjs`                 | Decodes Local World payloads (base64, gzip) and searches them                          |

Commands:

```bash
# from the repo root
node_modules/.bin/vitest run --config spike/007-workflow/vitest.spike.config.ts --reporter=verbose --silent=false
bash spike/007-workflow/scripts/restart.sh local
WORKFLOW_POSTGRES_URL=postgres://spike@127.0.0.1:55432/world node_modules/.bin/bootstrap
WORKFLOW_POSTGRES_URL=postgres://spike@127.0.0.1:55432/world bash spike/007-workflow/scripts/restart.sh postgres
# check 5: WorkflowAgent run on the Postgres World
(cd spike/007-workflow && WORKFLOW_POSTGRES_URL=... AI_PROVIDER=mock SPIKE_AI_162=1 \
  node --import ./scripts/resolve-hook.mjs --import tsx scripts/driver.mts postgres agent)
```

Final Vitest run: **6 passed (6)**, 4 s.

## Results

| #   | Check                                                                   | Result                                                                                                                             |
| --- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `WorkflowAgent` with the app's models                                   | **Pass with conditions**. Works through a serializable model reference; fails with a raw mock or provider instance (details below) |
| 2   | MCP tool from a `"use step"` tool, client opened and closed in the step | **Pass** (fake MCP server, 2026-11-17; real Tavily through the owner's OAuth source, 2026-11-19)                                   |
| 3   | `needsApproval` suspends and resumes exactly once                       | **Pass**                                                                                                                           |
| 4   | Forced restart doesn't repeat a completed step                          | **Pass** (Local World and Postgres World)                                                                                          |
| 5   | Local World in tests; Postgres World against a real Postgres            | **Pass** (with the version workarounds below)                                                                                      |
| 6   | Tavily `readOnlyHint`                                                   | **Already answered** 2026-11-15 (research R1, R2): yes                                                                             |
| 7   | `tavily_research` returns within the call, with page addresses          | **Pass** (owner's account, chat path, 2026-11-17; see below)                                                                       |
| 8   | `firecrawl_agent` start and poll from steps                             | **Pass** (2026-11-19): started with `maxCredits: 50` from a step, polled from steps across a durable `sleep`, completed            |
| 9   | Tavily header format; 010 OAuth for Tavily or Firecrawl                 | **Pass: OAuth, no key needed** (see below)                                                                                         |

### Check 1: WorkflowAgent and models (Pass with conditions)

Test: `agent.integration.test.ts` › "check 1".

- **1a: `createMockChatModel()` passed directly: fails.** The model call runs in the durable step `doStreamStep`, so the model is a step argument and must be serializable. `MockLanguageModelV4` is not:
  `SerializationError: Failed to serialize step arguments at path ".args[1]"` (`DevalueError: Cannot stringify arbitrary non-POJOs`). Run status `failed`.
- **1b: `ModelRef` + the app's `getChatModel()`: passes.** `ModelRef` (`workflows/model-ref.ts`) implements `LanguageModelV4` with `WORKFLOW_SERIALIZE`/`WORKFLOW_DESERIALIZE` and serializes to `{ id }` only. Its `doStream` calls a `resolveModel(id)` step function that runs `await getChatModel(...)` inside the model step (Node, env access). With `AI_PROVIDER=mock`, `getChatModel` returned `createMockChatModel()`, and the run completed with the mock's reply ("My knowledge doesn't cover that yet…"). Checks 2 and 3 use the same pattern to resolve the repo's `scriptedModel` (`tests/integration/scripted-model.ts`).
- **1c: a provider instance built in the workflow fails, and it would leak the key.** The test built `createOllamaChatModel()` (`@ai-sdk/openai-compatible`) with a dummy key, pointed at a fake server.
  - `OpenAICompatibleChatLanguageModel` does implement `WORKFLOW_SERIALIZE`, so the workflow side serialized it.
  - The step side could not rebuild it: `Class "class//@ai-sdk/openai-compatible@3.0.76//OpenAICompatibleChatLanguageModel" not found. Make sure the class is registered with registerSerializationClass.` The run failed and the fake server got 0 requests. The class is registered only when the bundler includes the provider package in the step bundle. This test build did not include it; a `withWorkflow` Next build might.
  - **Security finding:** the provider's serializer (`serializeModelOptions`) resolves `config.headers()` into plain data. The decoded event log contained the dummy key with `Bearer` in 2 files: the `step_created` event and the step's `input` for `doStreamStep`. Found with `scripts/grep-event-log.mjs`; payloads are base64 and, when large, gzip. Any provider instance passed to `WorkflowAgent` therefore writes its API key into the workflow event log in plaintext. That is `.workflow-data/` locally, and Postgres tables under the Postgres World. This breaks the rule that secrets stay out of logs, DTOs and stored data (AGENTS.md "Secrets"; 009). Its custom `fetch` (the 009 guard) is also dropped, because functions aren't serializable.
- **Decision for later tasks:** don't pass provider instances or raw mocks. Pass a serializable model reference holding the model id (and, later, the owner id). The reference resolves `getChatModel()` inside the model step. `getChatModel()` can stay async and keep reading settings from the DB. The mock and scripted models work in tests through the same reference.
- **Duplicate `ai` (7.0.149 in the app, 7.0.162 in `@ai-sdk/workflow`)**: it causes both type and runtime problems.
  - **Types**: `tsc` rejects tools built with the app's `tool()` in `WorkflowAgent({ tools })`: `Property '[schemaSymbol]' is missing in type 'Schema<…>' but required in type 'Schema<never>'`, at `workflows/agent.ts` lines 53 and 98. The symbol is the same at runtime (`Symbol.for("vercel.ai.schema")`), but each copy declares its own `unique symbol` type. `pnpm typecheck` would fail.
  - **Runtime**: the generated step bundle imports `filterActiveTools` from `ai` but leaves `ai` external. Loaded from the app, that resolves to `ai@7.0.149`, which does not export it (`typeof filterActiveTools === "undefined"` in 7.0.149, `"function"` in 7.0.162). Under plain Node, every run failed to start: `SyntaxError: The requested module 'ai' does not provide an export named 'filterActiveTools'`, retried forever and stuck in `pending`. Under Vitest (Vite module runner) the named import silently became `undefined`, and the tested paths happened not to call it, so the tests passed. That masked the problem.
  - The standalone checks (4, 5-Postgres) pass only with `SPIKE_AI_162=1`, a resolve hook that points every `ai` import at 7.0.162. That emulates "the app is on `ai@7.0.162`".
  - **Mock and tools across copies at runtime**: the app's `MockLanguageModelV4` (7.0.149) driven by `@ai-sdk/workflow`'s 7.0.162 code, and tools from the app's `tool()`, both worked (checks 1b, 2, 3).
  - **Required before PR2:** align `ai` to the exact version `@ai-sdk/workflow` pins (today 7.0.162), with `@ai-sdk/openai-compatible`, `@ai-sdk/mcp` and `@ai-sdk/react` on matching releases, so there is one copy. This is an upgrade and needs owner approval.

### Check 2: MCP tool in a step (Pass, mechanism; real Tavily pending owner key)

Test: `agent.integration.test.ts` › "check 2".

- Setup:
  - The `lookup_note` tool's `execute` (workflow side) calls `mcpLookupStep(url, title)`, a `"use step"` function.
  - The step does `openMcpClient()` (`lib/server/mcp/client.ts`, with its SSRF guard and `guardedToolFetch`), then `callToolWithTimeout()`, then `client.close()` in `finally`.
  - The server is `startFakeMcpServer()` in-process. The model is the scripted model through `ModelRef`.
- Result:
  - Run `completed`, with 1 `lookup_note` call on the fake server.
  - The tool result carried "The harbor ferry leaves at 07:40…", and the model answered after the tool result.
  - Requests: `POST /mcp, GET /mcp, POST /mcp, GET /mcp, POST /mcp, GET /mcp, POST /mcp` (initialize, list, call; the client was closed in the step).
- The MCP client is created and closed within the step, so nothing non-serializable crosses a step boundary.
- `lib/server/mcp/client.ts` imports `server-only`. It loaded inside the step in this test harness. In Next.js it relies on the `react-server` condition, so check that again under `withWorkflow`.
- **Real Tavily: pending owner key.** The same step with a Tavily `tool_sources` row (encrypted auth header) has not been run.
- ~~This check is **provisionally passing**: the mechanism is proven and only the real-key run remains.~~
- **Live run (2026-11-19): Pass.** See "Checks 2 and 8, live" below.

### Check 3: `needsApproval` (Pass)

Tests: `agent.integration.test.ts` › "check 3" (approve and deny).

- Pattern (`workflows/agent.ts` › `check3Approval`):
  1. `agent.stream()` returns with a `tool-approval-request` and does not run the tool.
  2. The workflow then awaits `createHook({ token: "approval:<runId>" })`.
  3. On resume, it appends a `tool-approval-response` and calls `agent.stream()` again.
- Approve:
  - While waiting, the run status was `running` with **0** executions (counter file).
  - After `resumeHook(..., { approved: true })` the run `completed` with **1** execution (`{"ok":true,"line":"delete:temp.txt"}`).
  - A second `resumeHook` on the same token was refused: `HookNotFoundError: Hook not found`. The count stayed at 1.
- Deny: the tool result was `execution-denied`, with **0** executions.
- **Note:** "suspends" here means the agent returns the request and the workflow waits on a hook. The approval secret (`experimental_toolApprovalSecret`) was not configured (R11: unused in 007).
- The hook token must be authenticated by the owner-only action that calls `resumeHook`. The docs warn that anyone who knows the token can resume.

### Check 4: restart doesn't repeat a completed step (Pass)

Harness: `scripts/restart.sh` with `scripts/driver.mts`. `@workflow/vitest` clears data on setup and disables recovery, so a real process restart can't be simulated there.

The driver hosts a World in-process the way `setupWorkflowTests()` does, but without `clear()` and with recovery on:

- Local: `recoverActiveRuns: true`.
- Postgres: `world.start()` re-enqueues active runs; `jobLockStaleSeconds: 5`.

Workflow `restartWorkflow` runs three steps: `searchStep` → `slowReadStep` (hangs 120 s on its first attempt) → `noteStep`. Each step body appends `<step>:<pid>` to a log file.

Run:

1. Process 1 starts the run.
2. The harness waits for `read-start`, then sends **SIGKILL** to process 1.
3. Process 2 starts the World again and awaits `getRun(runId).returnValue`.

| World    | Process 1 log before kill          | After restart                                                          | Counts                                         |
| -------- | ---------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------- |
| Local    | `search:54045`, `read-start:54045` | `read-start:54119`, `read-end:54119`, `note:54119`; status `completed` | search=**1**, read-start=2, read-end=1, note=1 |
| Postgres | `search:54262`, `read-start:54262` | `read-start:54365`, `read-end:54365`, `note:54365`; status `completed` | search=**1**, read-start=2, read-end=1, note=1 |

- The completed `searchStep` was replayed from the event log and not executed again (SC-005).
- The step that was **interrupted mid-body** ran again, which is the documented at-least-once behavior. 007's steps must be idempotent for that case: claim budgets in the DB and key `research_steps` rows by step id (R5, R6).

### Check 5: Worlds (Pass, with workarounds)

- **Local World in tests**: `@workflow/vitest` runs the whole suite in-process (6/6 pass, about 4 s). Data in `spike/007-workflow/.workflow-data`, removed afterwards.
- **Postgres World against a real Postgres**:
  - `bootstrap` (from `@workflow/world-postgres`) ran the migrations: "Database schema created successfully".
  - The restart run (check 4) completed on it.
  - The check-1b `WorkflowAgent` run completed on it (`status completed`, mock reply).
  - `select status, count(*) from workflow.workflow_runs` returned `completed|2`.
- **Blocking conflict found, `@vercel/queue`:**
  - The app pins `@vercel/queue ^0.8.0` (ingestion). `@workflow/world-local`, `world-postgres` and `world-vercel` all need **0.10.0**.
  - The generated bundle inlines the Worlds but leaves `@vercel/queue` external, so it resolved the app's 0.8.0. Every delivery failed and retried forever: `SyntaxError: The requested module '@vercel/queue' does not provide an export named 'ConcurrencyCoalescedPendingError'`.
  - Spike workarounds without installing: in Vitest, a `resolve.alias` plus `server.deps.inline: [/@workflow\/vitest/]` (`vitest.spike.config.ts`); in the standalone driver, a Node resolve hook.
  - **Real fix:** move the app to `@vercel/queue@0.10.x` (check `lib/server/queue.ts` against 0.10's API) before PR1/PR2. Needs owner approval.

### Checks 7 and 9 with the owner's accounts (2026-11-17)

Run by the lead agent in the owner's local dev app (persona "Research Spike"), through the
chat path rather than a workflow step.

- **Check 9 (Pass).** Both services connected through 010's OAuth sign-in with no pasted
  key: Tavily at `https://mcp.tavily.com/mcp/` (granted `openid offline_access`, 5 tools,
  all classified Read) and Firecrawl at `https://mcp.firecrawl.dev/v2/mcp-oauth` (granted
  `firecrawl:global`; its research tools are Read, and crawl, interact, monitor and
  feedback tools are Write and locked off). The API-key header format was therefore not
  needed. Tavily's docs also accept a `tavilyApiKey` query parameter; 007 should not use
  it, because the key would sit in the stored server URL.
- **Check 7 (Pass).** One `tavily_research` call (`model: mini`), approved in chat,
  returned a finished answer within the call (under about 30 s) plus 4 source page
  addresses. No polling was needed.
- **Check 8 (not run).** The model sent `firecrawl_agent` with `maxCredits` empty twice;
  both calls were declined so no uncapped job ran. Next: start and poll from spike code
  with `maxCredits` set explicitly, through the owner's OAuth connection.
- **Observation for T061.** Firecrawl's tool descriptions contain instruction-like text
  aimed at the model (for example "Check /library/skills first …"). Descriptions are
  shown to the owner and fingerprinted (001/010), but research runs add untrusted text;
  the planted-instruction row should cover tool descriptions too.

## Checks 2 and 8, live (2026-11-19)

These ran from spike code on a new throwaway branch, `spike/007-checks-2-8`. The four
packages were reinstalled at the same pins, which the owner approved again on 2026-11-19.
`ai` resolves to a single copy, 7.0.162, since #107, so the earlier resolve hook and the
`@vercel/queue` alias are no longer needed (`SPIKE_NO_QUEUE_ALIAS=1`).

- **Setup:** the owner's local dev database, with the "Research Spike" persona's Tavily and
  Firecrawl sources (010 OAuth). Workflow arguments carry ids only (owner, source). Each
  step opens the source with `openSourceClient()`, which also refreshes the token, calls
  one tool with `callToolWithTimeout()`, and closes the client in `finally`.
- **Check 2: Pass.** One `tavily_search` (3 results), run from a step, returned 3 page
  addresses; the run completed.
- **Check 8: Pass.**
  - One step called `firecrawl_agent` with `maxCredits: 50`, `effort: low` and one public
    page with `strictConstrainToURLs`. It returned a job id at once.
  - The workflow then slept 10 s (a durable `sleep`), and a second step called
    `firecrawl_agent_status({ id })`, which answered `completed`. Total about 12 s.
  - Starting and polling from separate steps works, so no step waits on a long job.
  - **Note:** `firecrawl_agent` defaults to 2,500 credits when `maxCredits` is omitted, so
    007 must always set it.
  - `firecrawl_agent_status` is marked `readOnlyHint: true`.
- **Tokens stay out of the event log.** A scan decrypted the four OAuth tokens (two access,
  two refresh) in memory and searched all 28 Local World files, raw, base64-decoded and
  gunzipped. 0 files contained a token. A positive control (a page address from check 2's
  result) was found in 6 files, so the scan works. This supports the plan's rule of passing
  ids, not clients or credentials, into workflows (003 RR6, the 007 credentials row).

## Status (2026-11-17)

- The spike code stayed on the throwaway branch `spike/007-workflow`; only this file lands
  (PR0). T001 stays open until check 2 (real Tavily, from a step) and check 8 (Firecrawl
  agent, with an explicit credit cap) run.
- 007 is paused by the owner's sequencing (#104, roadmap 1.21.0): Rooms (002) comes
  first. Resume from conditions 3 and 4 below.

## Recommendation: **GO, with conditions** (check 2 confirmed live on 2026-11-19)

Per the tasks.md rule (no-go if 1, 2, 4 or 5 fails):

- Checks 1, 3, 4 and 5 passed when run.
- Check 2 passed with the fake MCP server and, on 2026-11-19, against real Tavily through the owner's OAuth source. Check 8 passed on 2026-11-19.
- Check 1 passes only with the model-reference pattern.
- Checks 1 and 5 pass only with the dependency versions aligned. Both alignments are package upgrades that need the owner's approval.

If the owner declines the upgrades, this becomes a **no-go**: the engine cannot run in the app with today's `ai@7.0.149` and `@vercel/queue@0.8.0`.

Conditions before T003 / PR2:

1. **Align `ai`** to the exact version `@ai-sdk/workflow` depends on (today `7.0.162`), with matching `@ai-sdk/*` packages, so there is one copy. **Approved by the owner 2026-11-17; done in #107** (`ai` 7.0.162, `@ai-sdk/mcp` 2.0.90, `@ai-sdk/openai-compatible` 3.0.84, `@ai-sdk/react` 4.0.166, pinned exact).
2. **Upgrade `@vercel/queue` to 0.10.x** (the Worlds' version) and re-test ingestion. **Approved 2026-11-17; done in #107** (0.10.0; `send` and `handleCallback` keep compatible signatures; integration and e2e suites pass).
3. **Never pass a provider instance (or a raw mock) to `WorkflowAgent`.** Use a serializable model reference resolved by `getChatModel()` in the model step (1b). Add a threat-model row: "provider credentials in the workflow event log". Test it with the event-log grep, and do a removal check that passes an instance and sees the key appear.
4. ~~Run check 2 against real Tavily (through the owner's OAuth connection, now available) and check 8 from steps with an explicit credit cap.~~ **Done 2026-11-19:** both pass (see "Checks 2 and 8, live"). Checks 7 and 9 passed on 2026-11-17.

## Notes for later tasks

- **`getChatModel()`**: resolve it inside the model step through a `ModelRef`-style class, as `{ id }` (plus `ownerId` once settings come from the DB). It can stay async. The reference must stay in a file the SWC plugin compiles, so the class gets registered. `@workflow/serde` is not a direct dependency; the spike used the identical `Symbol.for("workflow-serialize")` values. Importing `@workflow/serde` properly would add a dependency.
- **Node-only code**: anything a workflow file imports is bundled into the sandbox. The build fails fast with `WorkflowBuildError: Workflow bundle cannot run in the workflow sandbox` (seen for `node:crypto` via `scripted-model.ts`). Keep Node imports inside `"use step"` bodies (dynamic `import()`), as `model-ref.ts` does.
- **Workflow ids depend on `process.cwd()`**: the Vitest transform derives ids from the process cwd, and the builder from its `cwd` option. A mismatch gave `WorkflowNotRegisteredError`. Keep the workflow Vitest project at the repo root (R13's `workflow` project in the root `vitest.config.mts`).
- **Vitest can hide missing named exports**: the Vite module runner turned the missing `ai` export into `undefined` instead of failing. A plain-Node smoke run (like `scripts/driver.mts`) catches what Vitest doesn't. Consider one in CI for the run engine.
- **Event log contents**: step inputs and outputs are stored (base64, gzip when large) in `.workflow-data/` or the Postgres World tables. Anything passed to a step is persisted: never pass secrets, decrypted headers or provider instances as step arguments. Decrypt inside the step, as `openMcpClient()` already does.
- **Postgres World**:
  - Needs `world.start()` at server boot (`instrumentation.ts`) and `bootstrap` migrations on deploy (and on every `@workflow/world-postgres` upgrade).
  - Graphile warns when `maxPoolSize` (10) is below `concurrency` (50).
  - Set `WORKFLOW_POSTGRES_JOB_LOCK_STALE_SECONDS` when more than one process shares the database.
  - Its tables live in a `workflow` schema in the same database, which affects backups and the owner's data export.
- **`next.config.mjs` / `withWorkflow`**: not touched in this spike, and **not verified**. Open questions for T003:
  - Does the Next build resolve `ai` and `@vercel/queue` to the right copies? The same external-import issue may apply.
  - Does `server-only` in `lib/server/mcp/client.ts` load in step bundles?
  - Is `/.well-known/workflow/*` excluded from `proxy.ts`?
  - Is the flow route kept off the owner-only route sweep's "must require owner" list, or explicitly allowed?
- **Generated artifacts**: running the Workflow tooling added `/.swc` to the root `.gitignore` and wrote `.swc/`, `.workflow-data/` and `.workflow-vitest/`. The spike reverted and removed these. PR1 should ignore `.workflow-data/`, `.workflow-vitest/` and `.swc/` on purpose.
- **Skipped build scripts** (`@swc/core`, `cbor-extract`): no observed effect on the transform, the bundling or the event log.
