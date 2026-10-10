# Queue Messages

## Topic `knowledge-ingest`

**Producer**: `lib/server/queue.ts#enqueueIngest`, which calls `send('knowledge-ingest', payload)` from `@vercel/queue`. When `INGESTION_MODE=inline`, the same payload is passed to `ingestSource()` through `after()`.

```ts
type KnowledgeIngestMessage = {
  v: 1;                 // payload schema version
  ownerId: string;
  personaId: string;
  sourceId: string;
  sourceVersion: number; // version at enqueue time
  reason: 'upload' | 'url_add' | 'retry' | 'refresh' | 'replace';
};
```

**Consumer**: `app/api/queues/knowledge-ingest/route.ts` (`handleCallback`).

Semantics (at-least-once delivery):

1. Load the source by `(ownerId, sourceId)`. If it is missing, `deleted`, or `source.version !== sourceVersion`, **ack and drop** (a stale message).
2. Set `status='processing'`.
3. Fetch the content: Blob `get()` for uploads, or the guarded fetch for URLs.
4. Parse with the parser for the source kind (unpdf, markdown, text, or readability), then chunk.
5. Embed with `embedMany` when `EMBEDDING_MODEL !== 'none'`. If embedding fails, keep the chunks with `embedding=NULL` and log a warning. Retrieval falls back to full-text search only.
6. In **one transaction**, delete the chunks for `(sourceId, sourceVersion)`, insert the new chunks, and set `status='ready'` and `passage_count`.
7. Deterministic failures (unsupported or encrypted PDF, no text, a 4xx on the URL, too large) set `status='failed'` with a user-readable `error` and **ack** without retrying. Transient failures (5xx, timeout, DB error) **throw** so the queue retries. When `metadata.deliveryCount >= maxDeliveries`, the consumer sets `failed` ("Processing kept failing; try again") and acks.

Limits: `KNOWLEDGE_MAX_FILE_MB` (20), `KNOWLEDGE_MAX_CHUNKS` (2000), `INLINE_MAX_PAGES` (200, inline mode only).
