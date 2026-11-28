# Quickstart: validating the landing demo

**Setup:**

- **Prerequisites:** `pnpm install`, then `pnpm dev`, or the e2e build (`pnpm test:e2e`) with `AI_PROVIDER=mock`.
- **Tool server:** the e2e and integration tests point the demo's tool at the fake MCP server (`pnpm mcp:fake`) through the test-only override (R5).
- **Contracts:** [demo-chat.md](./contracts/demo-chat.md), [try-page.md](./contracts/try-page.md), [video.md](./contracts/video.md).

| #   | Scenario                      | Steps                                                                                                              | Expected                                                                                                  |
| --- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| D1  | Off by default                | New deployment; open `/try`; `POST /api/demo/chat`                                                                 | "The demo isn't available right now"; `404 demo_off`; no Try it button on `/`                             |
| D2  | Switch on                     | Settings → Public demo → on; reload `/`                                                                            | Try it button shown; `/try` shows the persona, the Demo label and 3–4 suggested questions                 |
| D3  | Cited answer (SC-001, SC-002) | Click a suggested question                                                                                         | Answer with `[1]`; the chip opens the passage highlighted; under 30 s from landing                        |
| D4  | Not covered                   | Ask "What's the capital of France?"                                                                                | "My sources don't cover that"; no citation                                                                |
| D5  | Tool approve                  | Ask the tool question; approve                                                                                     | Card names "Search Microsoft Learn" and the query; result shown; answer cites `[T1]`                      |
| D6  | Tool decline                  | Ask the tool question; decline                                                                                     | Nothing runs (fake server log is empty); persona says it didn't look it up                                |
| D7  | Tool failure                  | Stop the fake server; approve                                                                                      | Card shows the failure; persona says it couldn't check; chat still works                                  |
| D8  | Nothing kept (FR-011)         | Chat, reload                                                                                                       | Conversation gone; database has no new rows except `demo_rate_counters`                                   |
| D9  | Visitor limit (SC-005)        | 21 messages within an hour (or `DEMO_RATE_MESSAGES_PER_HOUR=2`)                                                    | 21st refused with "You've reached the demo's limit…" and `Retry-After`                                    |
| D10 | Total limit                   | `DEMO_RATE_MESSAGES_PER_DAY=1`; two visitors                                                                       | Second refused with "The demo is busy. Try again later."                                                  |
| D11 | Isolation (SC-003)            | Owner has personas, knowledge, memory and tools; run D3–D6                                                         | Nothing of the owner's appears; owner tables unchanged (integration test)                                 |
| D12 | Forged approval               | Change the token's query, or replay it from another IP (with IPs known: on Vercel or `DEMO_TRUST_FORWARDED_FOR=1`) | `400 approval_invalid`; nothing runs                                                                      |
| D13 | Accessibility (SC-006)        | e2e axe on `/`, `/try` (on and off) at desktop and 360 px                                                          | No serious or critical violations                                                                         |
| D14 | Video (SC-007)                | `pnpm demo:record`; open `/`; set reduced motion                                                                   | 30–45 s webm ≤ 4 MB and poster written; no autoplay with reduced motion; pause works; description present |
| D15 | Deploy CTA                    | Unset, then set `NEXT_PUBLIC_REPO_URL=https://github.com/example/persona-studio`                                   | No deploy or repo link; then the Deploy section with the Vercel clone link                                |
