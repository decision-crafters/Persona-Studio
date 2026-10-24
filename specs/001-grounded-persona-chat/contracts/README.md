# Contracts: Grounded Persona Chat (Phase 1)

These are the interfaces the app exposes to its own UI and to the platform: route handlers, server actions, the chat stream, and queue messages. There is no public third-party API in phase 1.

| File                                         | Covers                                                                   |
| -------------------------------------------- | ------------------------------------------------------------------------ |
| [http-routes.md](./http-routes.md)           | Route handlers under `app/api/**`                                        |
| [server-actions.md](./server-actions.md)     | Next.js Server Functions (`'use server'`) used by forms and buttons      |
| [chat-stream.md](./chat-stream.md)           | `POST /api/chat`: request, UI message stream, approval and citation flow |
| [ui-message-types.ts](./ui-message-types.ts) | Type-only contract for `UIMessage` metadata, data parts, and tool parts  |
| [queue-messages.md](./queue-messages.md)     | `knowledge-ingest` topic payload and consumer semantics                  |

## Cross-cutting rules

1. **Auth**: every contract except `GET|POST /api/auth/*`, the first-run `/setup` page, and the private queue consumer requires the owner session. Server code calls `requireOwner()` (Better Auth `auth.api.getSession({ headers })`) and gets back `ownerId`. A missing or invalid session returns `401 { error: { code: 'unauthorized' } }` from routes, and `{ ok:false, error:{ code:'unauthorized' } }` from actions (SC-013). `proxy.ts` only redirects page requests that lack a session cookie. It is never the authorization boundary.
2. **Scoping**: every id in a request is resolved with `ownerId`. Ids that don't belong to the owner return `404 not_found`, never `403`, so their existence is not leaked.
3. **Validation**: every input is parsed with zod 4. A failure returns `400 { error: { code:'invalid_input', issues:[…] } }`, or `{ ok:false, error:{ code:'invalid_input', issues } }` from actions.
4. **Action result shape**: `type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: ErrorCode; message: string; issues?: unknown } }`.
5. **Error codes**: `unauthorized`, `not_found`, `invalid_input`, `conflict`, `limit_exceeded`, `provider_unavailable`, `provider_not_configured`, `tool_source_unreachable`, `internal`.
6. **Secrets**: no contract ever returns a secret value. Tool-source credentials come back only as `{ hasAuthHeader: boolean }` (FR-025).
7. **Ids**: opaque strings. Clients must not parse them.
