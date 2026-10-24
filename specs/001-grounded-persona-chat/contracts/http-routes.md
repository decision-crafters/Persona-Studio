# Route Handlers (`app/api/**`)

All handlers run on the Node.js runtime. Set `maxDuration` explicitly where noted, within the plan's limits (https://vercel.com/docs/functions/configuring-functions/duration).

## `GET|POST /api/auth/[...all]`

- Handler: `export const { GET, POST } = toNextJsHandler(auth)` (Better Auth).
- Endpoints used: `sign-up/email` (only works while the `deployment` row has no owner, enforced by the `databaseHooks.user.create.before` hook; otherwise `403`), `sign-in/email`, `sign-out`, `get-session`.
- Contract tests: a second sign-up fails even when the client calls the API directly (FR-029).

## `POST /api/chat`

- Full contract in [chat-stream.md](./chat-stream.md). `maxDuration = 60` (raise it on paid plans if multi-step tool use needs more).

## `POST /api/knowledge/upload`

- Purpose: issue a client-upload token for private Vercel Blob (`handleUpload` from `@vercel/blob/client`).
- Body: `HandleUploadBody` (Blob SDK protocol). `clientPayload` = JSON `{ personaId: string }`.
- `onBeforeGenerateToken(pathname, clientPayload)`:
  - `requireOwner()`, and check that the persona belongs to the owner.
  - `pathname` must match `knowledge/{ownerId}/{personaId}/{uuid}-{safeName}`.
  - returns `{ allowedContentTypes: ['application/pdf','text/plain','text/markdown'], maximumSizeInBytes: KNOWLEDGE_MAX_FILE_MB*1024*1024, addRandomSuffix: false, tokenPayload: JSON.stringify({ ownerId, personaId }) }`.
- `onUploadCompleted`: logs only. Registration happens in the `registerUploadedSource` action, so local development works.
- Responses: `200` JSON per the Blob protocol. `401` / `404` / `400` follow the cross-cutting rules.

## `GET /api/knowledge/sources/[sourceId]/file`

- Purpose: "View original" for an uploaded source. It streams a private blob after authorizing the request.
- `200` streams the file bytes with `Content-Type` from the blob, `Content-Disposition: inline`, and `Cache-Control: private, no-store`. Returns `404` if the source isn't the owner's or has no blob.

## `GET /api/knowledge/sources/[sourceId]/versions/[version]/snapshot`

- Purpose: "View whole document" (FR-011, clarification 2026-10-18). Streams the extracted-text snapshot for that source version, for URL and file sources alike.
- `200` `text/plain; charset=utf-8`, `Cache-Control: private, no-store`. Optional `?citationId=` is checked to belong to the same source and owner; the client uses the citation's location to highlight the passage.
- `404` if the source or version isn't the owner's or has no snapshot. Works after the source is removed (`status='deleted'`), so old citations still open.

## `POST /api/queues/knowledge-ingest` _(private consumer)_

- `export const POST = handleCallback(ingestHandler, { visibilityTimeoutSeconds: 600 })`, configured in `vercel.json` as `experimentalTriggers: [{ type: 'queue/v2beta', topic: 'knowledge-ingest', maxDeliveries: 5 }]`.
- It has no public URL, and only Vercel's queue infrastructure invokes it. Payload and semantics are in [queue-messages.md](./queue-messages.md).

## `GET /api/health`

- Public, so it is safe for uptime checks. Body: `{ ok: true, db: 'ok'|'error', chatProvider: 'configured'|'missing', embeddings: 'gateway'|'openai-compatible'|'none', ingestion: 'queue'|'inline' }`. It contains no secrets and no counts.
