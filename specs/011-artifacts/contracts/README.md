# Contracts: Artifacts (011)

- [artifact-types.ts](./artifact-types.ts): client-safe DTOs and chat UI data-part shapes (copied to `lib/artifacts/types.ts` and merged into `lib/chat/types.ts` during implementation).
- [server-actions.md](./server-actions.md): `'use server'` actions in `lib/server/actions/artifacts.ts` (all wrapped in `withOwner()`, returning `ActionResult<T>`), plus the internal persona proposal tools (`propose_artifact`, `propose_artifact_revision`).
- [http-routes.md](./http-routes.md): owner-authenticated upload and version-download Route Handlers under `app/api/artifacts/`.
- [notion-tools.md](./notion-tools.md): model-free Notion MCP recognition, parent search, and at-most-once `notion-create-pages` contract.
