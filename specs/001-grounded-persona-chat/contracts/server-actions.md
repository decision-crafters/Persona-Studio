# Server Actions (`'use server'`)

These live in `app/(studio)/**/actions.ts` and `lib/server/actions/*`. Each one:

1. calls `requireOwner()`,
2. parses its input with zod,
3. calls owner-scoped repositories,
4. calls `revalidatePath` on the affected routes, and
5. returns `ActionResult<T>` (see [README.md](./README.md)).

## Personas

| Action                               | Input                                                                                                                                      | Output                                                               | Notes                                                                                                                                                                                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createPersona`                      | `{ name: string(1..80); identity?: string(..140); voiceGuide?: string(..2000) }`                                                           | `{ id, slug }`                                                       | Picks the next unused preset avatar and accent, applies the default boundaries, and writes `persona_versions` v1 (`origin:'create'`). Used by Quick create (FR-001, SC-001)                                                                    |
| `updatePersona`                      | `{ id; patch: Partial<{ name, identity, backstory, values[], voiceGuide, warmth, directness, avatar, accent, boundaries[], chatModel }> }` | `{ id, version }`                                                    | Writes a new immutable version (`origin:'user_edit'`) only when an identity field changed (FR-005)                                                                                                                                             |
| `deletePersona`                      | `{ id; confirmName: string }`                                                                                                              | `{ id }`                                                             | `confirmName` must equal the name exactly, otherwise `invalid_input`. Hard delete: collects Blob paths, deletes the persona row in one transaction (cascade per data-model.md), then deletes the Blobs after commit. Redirects to `/` (FR-002) |
| `listPersonaVersions` _(RSC helper)_ | `{ personaId }`                                                                                                                            | `PersonaVersionDTO[]`                                                | `{ id, version, origin, note?, createdAt, summary: string, changedFields: string[] }`, newest first. Read-only; there is no restore action in phase 1 (FR-005)                                                                                 |
| `importPersona`                      | `{ json: string(..256KB) }`                                                                                                                | `{ draft: PersonaDraft; imported: string[]; unsupported: string[] }` | Parses only, without saving. The UI shows a review screen, then calls `createPersona`/`updatePersona` (FR-006)                                                                                                                                 |
| `exportPersona`                      | `{ id; includeMemory?: boolean=false }`                                                                                                    | `{ filename, json }`                                                 | Never includes credentials or tool-source secrets. Memory is included only when the owner opts in                                                                                                                                              |

## Knowledge (clarification 2: files plus URLs only)

| Action                                | Input                                                             | Output                           | Notes                                                                                                   |
| ------------------------------------- | ----------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `registerUploadedSource`              | `{ personaId; blobPathname; title; contentType: 'application/pdf' | 'text/plain'                     | 'text/markdown'; size }`                                                                                | `{ sourceId, status:'queued' }` | Checks that `blobPathname` starts with `knowledge/{ownerId}/{personaId}/`. Inserts the source and enqueues `knowledge-ingest`, or runs it inline through `after()` |
| `addUrlSource`                        | `{ personaId; url: https URL }`                                   | `{ sourceId, status:'queued' }`  | Runs the SSRF guard. Refuses workspace hosts with code `invalid_input` and the hint `'use_tool_source'` |
| `retrySource`                         | `{ sourceId }`                                                    | `{ status:'queued', version }`   | Allowed only when `failed`                                                                              |
| `refreshUrlSource`                    | `{ sourceId }`                                                    | `{ status:'queued', version }`   | Allowed only for `kind:'url'`. The manual refresh replaces continuous sync                              |
| `replaceSource`                       | `{ sourceId; blobPathname; size }`                                | `{ status:'queued', version }`   | Bumps the version. Old citations keep their snapshots                                                   |
| `removeSource`                        | `{ sourceId }`                                                    | `{ sourceId }`                   | Sets status `deleted`, removes chunks, and schedules Blob deletion                                      |
| `getSourceSnapshot` _(route helper)_  | `{ sourceId; version }`                                           | `{ text, title, kind, version }` | Backs the snapshot route in http-routes.md (FR-011)                                                     |
| `listSources` _(read helper for RSC)_ | `{ personaId }`                                                   | `KnowledgeSourceDTO[]`           | `{ id, kind, title, status, error?, passageCount, version, createdAt, lastFetchedAt? }`                 |

## Tool sources (MCP)

| Action              | Input                                                                       | Output                                      | Notes                                                                                    |
| ------------------- | --------------------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `addToolSource`     | `{ personaId; name; url; transport:'http'                                   | 'sse'; authHeaderName?; authHeaderValue? }` | `{ id }`                                                                                 | Encrypts the header value. The response never echoes it                                          |
| `updateToolSource`  | `{ id; patch: { name?, url?, transport?, enabled?, authHeaderValue?: string | null } }`                                   | `{ id }`                                                                                 | `null` clears the stored secret                                                                  |
| `testToolSource`    | `{ id }`                                                                    | `{ status:'connected'                       | 'error'; tools: ToolDTO[]; error? }`                                                     | Connects, lists tools, stores annotations and fingerprint baselines, and sets the derived `kind` |
| `setToolPermission` | `{ toolId; permission:'auto'                                                | 'approval'                                  | 'off' }`                                                                                 | `{ toolId, permission }`                                                                         | Rejects `auto` for `write`/`unknown` with `invalid_input` (FR-021). **R3 (2026-11-03):** rejects `auto` for every tool, and anything but `off` for `write`/`unknown` |
| `acceptToolDrift`   | `{ toolId }`                                                                | `{ toolId }`                                | The owner re-reviews a changed definition. This resets the baseline and clears `drifted` |
| `removeToolSource`  | `{ id }`                                                                    | `{ id }`                                    |                                                                                          |

`ToolDTO = { id, name, description, kind:'read'|'write'|'unknown', permission, drifted:boolean, annotations:{ readOnlyHint?, destructiveHint? } }`
`ToolSourceDTO = { id, name, url, transport, status, lastError?, lastCheckedAt?, enabled, hasAuthHeader:boolean }`

## Memory (clarification 1: individually approved)

| Action                      | Input                                | Output                                             | Notes                                       |
| --------------------------- | ------------------------------------ | -------------------------------------------------- | ------------------------------------------- |
| `decideMemoryProposal`      | `{ memoryId; decision:'accept'       | 'reject'; text?: string(1..500) }`                 | `{ id, status }`                            | Requires `status==='proposed'`, otherwise `conflict`. `text` is allowed only with `accept` (Edit & accept). Sets `decided_at` |
| `editMemory`                | `{ memoryId; text: string(1..500) }` | `{ id }`                                           | Requires `status==='accepted'`              |
| `deleteMemory`              | `{ memoryId }`                       | `{ id }`                                           | Takes effect for all later replies (FR-027) |
| `listMemory` _(RSC helper)_ | `{ personaId }`                      | `{ proposed: MemoryDTO[]; accepted: MemoryDTO[] }` |                                             |

There is **no** bulk-accept action, by design.

## Conversations

| Action                             | Input                          | Output                                                                       |
| ---------------------------------- | ------------------------------ | ---------------------------------------------------------------------------- |
| `createConversation`               | `{ personaId }`                | `{ id }` (the chat page then navigates to `/personas/[personaId]/chat/[id]`) |
| `renameConversation`               | `{ id; title: string(1..80) }` | `{ id }`                                                                     |
| `deleteConversation`               | `{ id }`                       | `{ id }`                                                                     |
| `getCitation` _(RSC/route helper)_ | `{ citationId }`               | `CitationDTO` (see `ui-message-types.ts`) with computed `status`             |

## Settings

| Action                | Input                                    | Output                                                | Notes                                                                                                                                                               |
| --------------------- | ---------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getSettings`         | `{}`                                     | `{ defaultChatModel; providers: { ollama:'configured' | 'missing'; gateway:'oidc'                                                                                                                                           | 'key' | 'missing' }; embeddings:'gateway' | 'openai-compatible' | 'none'; ingestion:'queue' | 'inline' }` | Reports whether keys are present, never their values |
| `listChatModels`      | `{}`                                     | `{ id: string; label: string }[]`                     | Calls `GET https://ollama.com/api/tags` (public), cached for 1 h                                                                                                    |
| `setDefaultChatModel` | `{ model: string /* provider:model */ }` | `{ model }`                                           |                                                                                                                                                                     |
| `testChatModel`       | `{ model? }`                             | `{ ok:boolean; latencyMs?; error? }`                  | Sends a short `generateText` request with `maxOutputTokens: 256` (reasoning models such as gpt-oss spend their first tokens thinking, so one token returns no text) |
