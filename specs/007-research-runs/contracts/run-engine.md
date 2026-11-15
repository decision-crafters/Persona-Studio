# Run Engine Contract: `researchWorkflow(runId)`

`lib/server/runs/research/workflow.ts`, `"use workflow"`. It does orchestration only.
Every database, Blob, MCP, fetch and model call happens in a `"use step"` function in
`lib/server/runs/research/steps.ts`. Each step is a plain function that integration tests
call directly (research R13).

## Normative order

1. **`beginRun(runId)`** (step): load the run, mark it `running`, set `started_at`.
   It returns `{ personaId, question, scopeNote, searchTool: { id, name, inputSchema }, limits }`.
   A run that isn't `queued` returns `{ skip: true }`, and the workflow ends (start is
   idempotent).
2. **`findSources(runId)`** (step, only when `finder_tool_id` is set; US5, research R14).
   Claim `finder_used` once (a replay returns the recorded result). Open the MCP client,
   call the finder with the question and scope note, and for an async finder poll its
   status tool with a durable sleep and backoff for at most 5 minutes. Extract the `https`
   URLs from the result, normalize and deduplicate them, drop private, internal and
   non-HTTPS addresses (`assertPublicHttpsUrl`), and keep at most `max_pages`. Write one
   `finder` step `{toolName, urlCount}`. **The report text is discarded.** On failure,
   timeout or no URLs, write a `finder` step with the reason and continue with search
   alone. It returns `{ suggestedUrls }`, which go into the agent's first message as
   untrusted "suggested pages".
3. **Build the agent** (workflow code): a `WorkflowAgent` with
   - `model`: `getChatModel(persona.chatModel ?? default)` (001 providers; the mock model
     when `AI_PROVIDER=mock`);
   - `instructions`: `buildResearchInstructions({ persona, question, scopeNote, limits })`.
     It contains the persona's soul and boundaries, an untrusted-data framing, a note
     that limits are enforced by the system, and the rule that facts must come from notes;
   - `tools`: exactly the three below;
   - `stopWhen`: `[isStepCount(maxSearches + maxPages + 12), lastToolResultSaysStop]`.
4. **`agent.stream({ messages: [question], writable: getWritable({ namespace: 'agent' }) })`**.
   The agent stream is internal; it isn't exposed to the UI in v1.
5. **`composeBrief(runId, { incomplete })`** (step). It turns the accepted notes into
   numbered passages, generates the brief, runs `buildCitations()`, writes
   `research_briefs` and `research_citations`, and creates `source_proposals` (one per
   cited page, deduplicated against the persona's knowledge). `incomplete` is true if the
   run stopped or hit a limit.
6. **`finishRun(runId, status)`** (step): `complete` or `stopped`, `finished_at`, and a
   final `progress` event.

A `FatalError` anywhere goes to **`failRun(runId, error)`** (step). It sets status
`failed` with a user-readable `error`, then composes an incomplete brief from any notes
so far (FR-007's "keep findings", also for failures).

## Tools

All three `execute` functions are steps. Each first checks `stop_requested` and returns
`{ stopped: true }` if it is set.

| Tool        | Input                                                                    | Behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Output to the model                                                                                                                                              |
| ----------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `search`    | the search tool's own input schema (from `beginRun`, via `jsonSchema()`) | Claim one search (research R6). Then open the MCP client for the tool's source (001 `lib/server/mcp/client.ts`), call the tool, close the client. Write a `search` step                                                                                                                                                                                                                                                                                                                                                                                                                                        | normalized `{ results: [{ url, title, snippet }] }`, wrapped as untrusted, or `{ limitReached: true }`                                                           |
| `read_page` | `{ url }`                                                                | If the normalized URL was already captured in this run, return it without claiming budget. Otherwise claim one page, then `fetchUrlDocument()` (SSRF guard, Readability), store the snapshot in Blob, insert `research_pages`, and write a `read` step. A fetch failure writes a `skip` step with its reason and does not refund the claim. **US5:** with a `reader_tool_id`, a page the built-in reader skipped is read with that tool (after the public-HTTPS check) under the same claim, captured with `fetched_via = 'reader_tool'`, and logged as a `read` step `{via: 'reader_tool'}` instead of a skip | `{ pageId, title, text }` (text truncated for the model; the full snapshot is stored), wrapped as untrusted, or `{ skipped, reason }` / `{ limitReached: true }` |
| `take_note` | `{ pageId; quote; note? }`                                               | Verify that `quote` occurs verbatim (whitespace-normalized) in that page's snapshot (research R7). If so, upsert the `research_notes` row (id `{runId}:{toolCallId}`) and write a `note` step                                                                                                                                                                                                                                                                                                                                                                                                                  | `{ noteId }` or `{ rejected: 'quote not found in page' }`                                                                                                        |

## Budgets (FR-009, SC-004)

- `searches_used` and `pages_used` change only through conditional updates that fail at
  the limit (data-model.md CHECKs back them up).
- The first refused claim writes one `limit` step and sets `limit_reached`.
- A step that is retried after a crash re-runs its claim. To avoid charging twice, the claim
  is keyed by the tool call: a `research_steps` row with id `{runId}:{toolCallId}` that
  already exists means the claim was made, and the step returns its recorded result
  instead.

## Progress events (`progress` namespace)

Every step that writes a `research_steps` row also writes one `ResearchStreamEvent` with
the same `seq`. `progressIndex` in `ResearchRunDTO` is the count of persisted steps, so the
stream resumes exactly after them (http-routes.md).

## Stop (FR-007)

1. `stopResearchRun` sets `stop_requested`.
2. The next tool step returns `{ stopped: true }`, and `lastToolResultSaysStop` ends the
   loop. The workflow then runs `composeBrief(…, { incomplete: true })` and
   `finishRun('stopped')`.
3. If the run is not terminal 60 s after the request (for example while the model call is
   slow), the action cancels the workflow run through the World. It marks the run
   `stopped`, writes a `stop` step, and composes the brief from existing notes in a
   one-off step outside the cancelled workflow.

## Failures (US4 scenario 2, edge cases)

| Situation                                                            | Handling                                                                                           |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Search returns 429                                                   | `RetryableError`, `retryAfter` from the response or 30 s; the claim is kept (one search attempt)   |
| Search source 401/402/403, quota, or unreachable after retries       | `FatalError` → `failRun` with `error = 'The search tool "<source name>" is unavailable: <reason>'` |
| Page fetch refused by the SSRF guard, paywall, timeout, non-HTML/PDF | `skip` step; the run continues                                                                     |
| Model provider error                                                 | Step retry (Workflow default 3); then `FatalError` → `failRun`                                     |
| Owner closes the browser                                             | Nothing changes; the run continues server-side (FR-004)                                            |
| Search tool or its source deleted or drifted mid-run                 | `search` returns a fatal error naming the tool; findings kept                                      |
