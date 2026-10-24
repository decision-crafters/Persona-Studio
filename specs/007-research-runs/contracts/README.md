# Contracts: Research Runs (007)

Interfaces 007 adds to the app. 001's cross-cutting rules apply unchanged
(`specs/001-grounded-persona-chat/contracts/README.md`): owner session on everything,
ids resolved with `ownerId` (`404` for anything else), zod validation, `ActionResult<T>`,
the same error codes, and no secret ever returned.

| File                                     | Covers                                                                 |
| ---------------------------------------- | ---------------------------------------------------------------------- |
| [server-actions.md](./server-actions.md) | Start, stop, list, read and delete runs; decide source proposals       |
| [http-routes.md](./http-routes.md)       | Live progress stream for a run; the Workflow runtime's own routes      |
| [run-engine.md](./run-engine.md)         | The workflow, its steps and tools, budgets, stop and failure semantics |
| [research-types.ts](./research-types.ts) | Type-only contract for the DTOs and stream events the UI consumes      |

New UI routes (pages, not APIs):

- `/personas/[personaId]/research`: the persona's runs, newest first (US3)
- `/personas/[personaId]/research/[runId]`: one run, with its steps, brief and proposals (US1, US2)

Both pages have stable addresses (001 FR-017).
