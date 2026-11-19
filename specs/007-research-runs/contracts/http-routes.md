# Route Handlers: Research Runs

> **Not built (amended in PR4):** the run page polls the persisted run every 2 s instead;
> see research R5. This route is kept here as the design if live streaming is wanted later.

## `GET /api/research/runs/[runId]/stream?startIndex=N`

Live progress for one run.

- **Auth and scoping**: owner session; the run must belong to the owner, or `404`.
- **Response**: `text/event-stream`. Each event is one `ResearchStreamEvent`
  (`research-types.ts`), read from the workflow's `progress` namespace with
  `getRun(workflowRunId).getReadable({ namespace: 'progress', startIndex })`.
- **Resume**: the page first renders `getResearchRun()` from Postgres. It then connects
  with `startIndex` equal to the number of progress events already persisted
  (`ResearchRunDTO.progressIndex`), so no event is shown twice after a reload.
- **Terminal runs**: return `204 No Content`. The persisted state is complete.
- **Headers**: `Cache-Control: no-store`.
- **Runtime**: Node.js (`export const runtime = "nodejs"`). The handler may stay open as
  long as the platform allows; the client reconnects with the latest index when it drops.

The model's own text is not streamed to the owner in v1. Steps, notes and the final brief
are what the run page shows (FR-003).

## Workflow runtime routes

`withWorkflow()` in `next.config.mjs` adds the runtime's internal routes
(`/.well-known/workflow/…`). They are platform endpoints, not app contracts: the app
never calls them directly, and on Vercel they are invoked by the Workflow service. If a
proxy or `proxy.ts` matcher ever covers them, they must stay outside the owner-session
redirect.
