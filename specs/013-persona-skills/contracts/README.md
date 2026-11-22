# Contracts: Persona Skills with Sandboxed Execution (013)

- [skill-types.ts](./skill-types.ts) — client-safe DTOs, copied to `lib/skills/types.ts` at implementation.
- [server-actions.md](./server-actions.md) — `'use server'` actions in `lib/server/actions/skills.ts`.
- [http-routes.md](./http-routes.md) — upload, download, and (if needed) log routes.
- [sandbox.md](./sandbox.md) — sandbox driver and `run_skill_command` contract; fake sandbox for tests.
- [github-tools.md](./github-tools.md) — recognizing a GitHub issue-write tool source (Q12) and at-most-once create.

Nothing in these contracts carries tokens, raw Blob keys, or provider credentials.
