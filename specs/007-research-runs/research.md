# Research: Research Runs (007)

**Status**: pre-plan research, 2026-10-24. Feeds `/speckit-plan`. R1 and R2 are decided
by the owner and recorded in `ROADMAP.md` (C-10, C-08).

## R1. Durable runs: build in 007 or wait for 003? (roadmap Q6)

**Question.** A research run takes many steps (search, read, note), must survive a server
restart without repeating finished steps (FR-004, SC-005), must be stoppable (FR-007), shows
progress (FR-003), and must pause for the owner whenever a write tool needs approval (FR-002).
Roadmap entry 003 (persona-to-persona runs) needs the same thing. Which one builds it?

**Options.**

|                            | A. Vercel Workflow SDK + AI SDK `WorkflowAgent`                                                           | B. Hand-rolled step loop on Vercel Queues                     |
| -------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Already in repo            | No (new dependency and Next.js plugin)                                                                    | Yes: `@vercel/queue` drives ingestion (`lib/server/queue.ts`) |
| Resume after restart       | Built in: each step's result is recorded and replayed                                                     | Build it: persist each step, make every step idempotent       |
| Approval pause             | Built in: a tool with `needsApproval` suspends the run until the owner answers, even days later           | Build it: stop the loop, store state, re-enqueue on decision  |
| Progress stream            | Built in: `getWritable()`, namespaced streams, resume from an index                                       | Build it: poll Postgres or add SSE                            |
| Stop a run                 | Built in: cancel a run                                                                                    | Build it: a cancelled flag checked each step                  |
| Fits constitution          | Reference stack already names "durable workflows for multi-persona runs; queues for ingestion"            | Fits Principle VII; no new dependency                         |
| Self-hosting (Principle I) | Postgres World (`@workflow/world-postgres`, set with `WORKFLOW_TARGET_WORLD`); Local World in dev         | Same as ingestion today                                       |
| Testing                    | `@workflow/vitest` runs workflows in-process; `vi.mock()` does not work inside workflow integration tests | Existing Vitest + PGlite setup                                |

**Decision (owner, 2026-10-24; roadmap C-10): A, built in 007 as a shared persona-run engine, with a short spike first.**
007 gets research sooner and doesn't wait for 003. 003 then becomes "several personas on
the same engine" (child workflows started from a parent run). Option B means re-building
replay, approval waits, streaming and cancel by hand, and every one of them is a trust
boundary that Constitution IX requires tests for.

**Spike before committing (first task of the 007 plan, time-boxed to one day).** Prove, in a
throwaway branch:

1. `WorkflowAgent` runs with the project's Ollama model through `@ai-sdk/openai-compatible`
   (not an AI Gateway model string, per Principle VI), inside the workflow sandbox.
2. A Tavily tool source connected over MCP works inside `"use step"` tools, with the
   per-request MCP client from 001 (T078) opened and closed within each step.
3. A write tool with `needsApproval` suspends the run, and the approval card from 001 (R3)
   resumes it exactly once.
4. The run survives a forced restart without repeating a completed search.
5. It runs on the Postgres World against the same database, and in tests on PGlite or a
   local Postgres.

If any of 1–5 fails, fall back to option B for 007 and keep the decision open for 003.

**Risks to check during the plan.**

- Release status: one community thread says Vercel Workflow went GA recently; no official
  announcement was found. The Postgres World's maturity and the Vercel-hosted pricing were
  not confirmed. Check the official docs and pricing page before the plan.
- The test setup mocks `server-only` with `vi.mock`, which does not apply inside workflow
  integration tests (step dependencies are bundled by esbuild). Keep run logic in plain
  functions tested directly, and keep workflow tests thin.
- Approval signing: guides mention `experimental_toolApprovalSecret` (a new secret). If
  required, it adds a deployment secret, which Principle II asks us to justify; prefer
  reusing `APP_ENCRYPTION_KEY` if the API allows.
- Must depend on R3 (live tools, `toolApproval` policy, MCP client factory) landing first.

**Sources.**
[Workflow worlds](https://app.unpkg.com/workflow@5.2.0/files/docs/configuration/worlds.mdx) ·
[Deploying Workflow](https://app.unpkg.com/workflow@5.2.0/files/docs/deploying.mdx) ·
[useworkflow.dev deploying](https://useworkflow.dev/docs/deploying) ·
[Self-host question (Railway)](https://station.railway.com/questions/is-it-possible-to-selfhost-vercel-workfl-854eaa0d) ·
[What is WorkflowAgent](https://vercel.com/kb/guide/what-is-workflowagent) ·
[DurableAgent to WorkflowAgent](https://vercel.com/kb/guide/durableagent-to-workflowagent) ·
[Agent approval workflow guide](https://vercel.com/kb/guide/agent-approval-workflow-stack-guide) ·
[AI SDK 7 WorkflowAgent docs](https://app.unpkg.com/ai@7.0.22/files/docs/03-agents/07-workflow-agent.mdx) ·
[Human in the loop cookbook](https://app.unpkg.com/workflow@5.2.0/files/docs/cookbook/agent-patterns/human-in-the-loop.mdx)

## R2. Web search vendor (roadmap Q5, resolved)

Tavily, chosen by the owner on 2026-10-24 (roadmap C-08). Connected as an encrypted MCP
tool source, not a deployment secret. Confirm current free-tier limits on tavily.com
during the plan.
