# MCP Tool Contract: Save to Notion (011 US5)

All Notion calls go through `openSourceClient()` (`lib/server/mcp/oauth/sign-in.ts`) and `callToolWithTimeout()` (`lib/server/mcp/client.ts`, `maxRetries: 0`, redirect-refusing pinned fetch).

## Recognition (Q12 — no hard-coded URLs)

Mirroring `lib/server/drive/recognize.ts`:

```ts
export const NOTION_REQUIRED_TOOLS = [
  "notion-search",
  "notion-fetch",
  "notion-create-pages",
] as const;
```

A `tool_sources` row is recognized as a Notion source when its discovered `tools` table contains all three tool names (regardless of server URL, so `https://mcp.notion.com/mcp`, custom proxies, and `tests/fake-mcp/server.ts` in Notion mode work identically).

## Pre-call safety checks (C-11, DR10 pattern)

Before `prepareNotionExport` or `confirmNotionExport`:

1. `toolSource` belongs to `(ownerId, personaId)` (or `ownerId` if workspace-scoped per Clarification 3) and `enabled === true`.
2. `notion-create-pages` exists on the source, `drifted === false`, and `permission !== "off"` (`approval` only — write tools cannot be `auto` in `lib/server/mcp/policy.ts`).
3. Live fingerprint / connection health is verified when opening the client; `SignInNeededError` maps to `sign_in_needed` ("Sign in again in the Tools tab").

## Tool calls

### 1. Search parent pages/databases (`searchNotionParents`)

Calls `notion-search` (read-only):

- **Arguments**: `{ query: string, page_size?: number }` (bounded query length ≤ 200 chars; omits user lookup).
- **Rate limit**: `tool_execution`.
- **Output validation**: zod schema extracting `{ id, title, url?, type? }` from returned results; ignores unexpected fields and logs no raw Notion page bodies.

### 2. Create page (`confirmNotionExport`)

Calls `notion-create-pages` **at most once** (`prepared → creating` conditional update; never retried):

- **Content binding**: Reads bytes from `artifact_notion_exports.content_blob_path`, recomputes SHA-256, and aborts (`conflict`) if it differs from `artifact_notion_exports.content_hash`.
- **Arguments**:
  ```json
  {
    "pages": [
      {
        "parent": { "page_id": "<optional chosen parentId>" },
        "properties": { "title": "<owner-confirmed title>" },
        "content": "<exact Markdown + Sources section>"
      }
    ]
  }
  ```
  _(If `parentId` is null/omitted, omit `parent` so Notion creates a private/top-level page as supported by `notion-create-pages`; if `parent` kind is `database` or `teamspace`, pass `database_id` / `data_source_id` / `teamspace_id` per live check L3.)_
- **Never calls**: `notion-update-page`, delete, or move tools.
- **Output validation**: Extracts created page `id` and `url` (must validate as `https://` before storing into `created_page_url`).
- **On failure**: Records `status = 'failed'` and a sanitized error message; never retries automatically.
