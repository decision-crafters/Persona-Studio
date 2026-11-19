# Research: Workspace Knowledge Sources, Google Drive first (006)

Phase 0 for [plan.md](./plan.md). Facts about Google's Drive MCP server come from Google's reference pages (checked 2026-11-15, listed under Sources). Facts about this codebase come from a read of `main` at `0690587`. Each decision lists what was rejected.

## Facts about Google's Drive MCP server

- **Endpoint and status.** `https://drivemcp.googleapis.com/mcp/v1`, Workspace Developer Preview (enrollment required; announced as a public developer preview on 2026-05-01). One secondary source shows `/mcp` without `/v1`. The URL is the owner's tool-source setting, never hard-coded.
- **Eight tools, all documented with parameters:**

  | Tool                    | Input                                                                                                      | Output                                                              | Annotations                                    |
  | ----------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------- |
  | `search_files`          | `query`, `pageToken`, `pageSize`, `excludeContentSnippets`                                                 | `files[]`, `nextPageToken`                                          | read-only                                      |
  | `get_file_metadata`     | `fileId`, `excludeContentSnippets`                                                                         | `File`                                                              | read-only                                      |
  | `read_file_content`     | `fileId`, `includeComments`                                                                                | `fileContent` (natural-language text), `textFormattingNotSupported` | read-only                                      |
  | `download_file_content` | `fileId`, `exportMimeType`                                                                                 | `{id, title, mimeType, content}` (base64)                           | read-only                                      |
  | `list_recent_files`     | `orderBy`, `pageToken`, `pageSize`                                                                         | `files[]`                                                           | read-only                                      |
  | `get_file_permissions`  | `fileId`                                                                                                   | `permissions[]`                                                     | read-only                                      |
  | `create_file`           | `title`, `parentId?`, `contentMimeType`, `textContent` or `base64Content`, `disableConversionToGoogleType` | the new `File`                                                      | not read-only, not destructive, not idempotent |
  | `copy_file`             | `fileId`, `title?`, `parentId?`                                                                            | the new `File`                                                      | same as `create_file`                          |

- **`File` shape:** `id`, `title`, `parentId` (one value), `mimeType`, `fileSize`, `description`, `fileExtension`, `contentSnippet`, `viewUrl`, `createdTime`, `modifiedTime`, `viewedByMeTime`, `sharedWithMeTime`, `owner`, `canAddChildren`. There is **no** `version`, `md5Checksum`, `headRevisionId`, `trashed` or `parents[]`.
- **Query language** (its own, not Drive's `q`): `title`, `fullText`, `mimeType`, `modifiedTime`, `createdTime`, `viewedByMeTime`, `parentId` (`=`, `!=`, `'root'`), `owner = 'me'`, `sharedWithMe`, with `and`, `or`, `not`, parentheses. A folder's children: `parentId = 'FOLDER_ID'`. No `trashed` term; whether trashed files are returned is undocumented.
- **`read_file_content`** returns text for Google Docs, Sheets and Slides, PDF, Word, Excel, PowerPoint, ODF and images. Google says the format may change and may be incomplete for very large files. No size limit is published.
- **`create_file`** converts supported content to a Google type by default (plain text becomes a Doc). Markdown, HTML and CSV conversion follows Drive's upload conversion but isn't listed on the page. It has no file-id input: it always creates a new file. Duplicate titles are allowed.
- **Scopes.** Read tools accept `drive.readonly` or `drive.file` (among others); `create_file` needs `drive` or `drive.file`. `drive.file` covers only files the app created or the user picked with Google Picker. `drive.readonly` reads everything the user can see but is a **restricted** scope: a public app needs Google's verification. The owner's own app (Testing mode or internal) is the expected setup here.
- **Quotas.** The MCP server allows 325,000 units a minute per project and 1,000,000 per user per project. Costs: metadata 5, search and recent 100, read and download 200, create and copy 50.
- **No change feed.** There's no `changes.list` or watch tool.

## R1. How Drive content is read: model-free calls to the owner's Drive tool source

- **Decision**: the server calls the Drive tools directly, without the model, through the persona's Drive tool source: `openSourceClient()` (`lib/server/mcp/oauth/sign-in.ts:470`, which already refreshes OAuth tokens outside a request), then `callToolWithTimeout()`, then `close()`. A new module `lib/server/drive/client.ts` wraps the five calls 006 uses (`search_files`, `get_file_metadata`, `read_file_content`, `create_file`, and `list_recent_files` for the picker's first view) and validates their results with zod.
  - Each call first checks that the tool row exists on that tool source, isn't drifted and isn't `off` (the owner turned it on), the same checks the chat path makes (`lib/server/chat/tools.ts:179-189`). A drifted or missing tool pauses Drive work (FR-011).
  - A Drive tool source is recognized by the tools it lists (`search_files`, `get_file_metadata`, `read_file_content`), not by its URL, so the product has no Drive preset (Q12).
  - Each call is charged to the `tool_execution` rate limit.
- **Rationale**: it reuses the owner's existing connection and sign-in (010) and the outbound guard (`guardedToolFetch`), needs no Google key in the product (FR-003), and is the only option that keeps indexing deterministic: the model never chooses what gets indexed.
- **Alternatives rejected**: letting the model call Drive tools to index (non-deterministic, costs model calls, and harder to bind to the owner's confirmation); calling the Drive REST API directly (a second Google integration with its own credentials and a preset, against Q12; kept only as a fallback if the MCP server is withdrawn).

## R2. Which text is indexed

- **Decision**: `read_file_content` for every supported type. Its text is stored as the version's file in Blob and ingested as a new source kind `drive` that parses like plain text. `download_file_content` isn't used for indexing.
  - Supported types (FR-004): Google Docs, PDF, plain text, Markdown, by `mimeType`. `textFormattingNotSupported` or an empty result marks the version `failed` with a reason.
  - Size: the stored text is held to 001's file limit; larger results fail with "too large", and nothing partial is indexed.
- **Rationale**: one call gives indexable text for all four types without a PDF parser on our side. Google warns the format may change, but we index it as plain text and never parse its structure.
- **Alternatives rejected**: `download_file_content` plus our parsers (needs per-type export choices, base64 handling, and the export list is undocumented).

## R3. Detecting changes, deletions and lost access

- **Decision**: compare `modifiedTime`.
  - **Single files:** `get_file_metadata(fileId)`. A newer `modifiedTime` → read and index a new version. "Not found" or "permission denied" → removed with reason "deleted or no longer shared".
  - **Folders:** `search_files("parentId = 'FOLDER_ID'")`, all pages, direct children only. A known file missing from the listing → removed ("moved out of the folder or deleted"). A new supported file → a pending addition (FR-010). A changed file → new version.
  - **Trash:** there's no `trashed` field. A trashed file in a folder is expected to drop out of the listing; for single files, the quickstart checks what `get_file_metadata` returns for a trashed file. If it still returns the file, the check also runs `search_files("title = '…' and parentId = '…'")`; if that's also inconclusive, trash is detected only for folder selections, and the guide says so.
  - **Live result (2026-11-19, L6):** `get_file_metadata` still returns a trashed file, now with `trashed: true` (the "no `trashed` field" above was wrong). Decision: a `trashed` flag removes the file with the reason "moved to the trash". A file missing from a folder listing gets one metadata call: trashed → "trashed", gone → "deleted or no longer shared", otherwise "moved out". A file also added on its own (or through another folder) keeps its other selections and is checked by itself. The `search_files` fallback isn't needed.
  - **Sign-in needed** (`sourceSignInError` → `SignInNeededError`), drift, or a missing tool source → the check pauses; nothing is removed (FR-011).
  - **Limits:** a 429 or quota error ends that check early, keeping what it did; the next check resumes (FR-017).
- **Rationale**: `modifiedTime` is the only change signal the server returns. A hash of `read_file_content` output would report false changes whenever Google changes the format.
- **Alternatives rejected**: content hashing (format drift); the Drive REST `changes.list` API (not available through MCP; would need a second integration).

## R4. When checks run

- **Decision**: a new step in 012's tick (`lib/server/schedules/tick.ts`), so no new route or secret.
  - Each persona with Drive sources and automatic checking on has `next_check_at`. The tick claims due personas with a compare-and-set on `next_check_at` (like `advanceNextRun`), at most `DRIVE_CHECKS_PER_TICK = 2` per tick, and gives each check a lease (`lease_until`, 4 minutes) so a crashed check is retried.
  - A check works through its selections with a time budget (60 s) and a cursor, so a large persona continues on the next tick instead of overrunning the tick's 300 s.
  - Next check: about 24 hours after the last complete one.
  - "Check now" calls the same function from a server action, charged to a new rate action `drive_check` (the rate-limit CHECK constraint needs a migration, as in `0008_webhook_test_rate_limit.sql`).
- **Rationale**: 012's tick already runs every 15 minutes, works on Vercel's Hobby plan and self-hosted, and has the claim and lease patterns.
- **Alternatives rejected**: a separate cron route (another allow-listed machine route and schedule); checking on page open (stale when nobody visits).

## R5. Storing Drive identity: a `drive` kind plus Drive tables

- **Decision**:
  - Add `drive` to `knowledge_source_kind`. A Drive source always has a `blob_path` (the latest text), so the existing CHECK `knowledge_sources_origin` holds unchanged (`kind <> 'url'` branch).
  - New table `drive_files` (1:1 with the source) holds the Drive identity: file id, tool source, title, MIME type, `view_url`, `modified_time`, `last_checked_at`, `removed_reason`.
  - Selections, their file memberships (FR-013), pending additions, checks and document creations get their own tables (data-model.md).
  - Removal keeps 001's semantics: the source becomes `deleted` (chunks removed, snapshots kept, D4). The Drive row keeps the reason, and the Knowledge panel shows removed Drive sources with it until the owner dismisses them.
- **Rationale**: keeps the knowledge pipeline, retrieval and citations unchanged for Drive text; Drive-specific state stays out of the generic table.
- **Alternatives rejected**: reusing kinds `text`, `pdf` or `markdown` with Drive columns on `knowledge_sources` (hides the origin, and every Drive-specific column would sit on every source).
- **Kind unions to update**: `SourceKind`/`kindForFile` (`repos/knowledge.ts:13-24`), `KnowledgeSource.kind` (`lib/types.ts:25`), `CitationPartData.sourceKind` and its zod schema (`lib/chat/types.ts:16,127`), `parseSource` (`ingestion/ingest.ts:36`), the refresh and replace guards (`knowledge-service.ts:207,236`), and the panel icons and buttons (`components/knowledge-panel.tsx`).

## R6. Citations link back to the file

- **Decision**: `getCitation` and `citationStatuses` join `drive_files` for Drive sources and add `sourceLink` (the file's `viewUrl`) to `CitationDTO`. The source panel shows "Open in Google Drive". `sourceVersion` and the existing `changed`/`removed` status already give FR-006's version and FR-008's "updated since" banner.
- **Rationale**: no change to the `citations` table; the link stays correct after renames.
- **Alternatives rejected**: copying the link into every citation row (goes stale on rename, and adds a column for one kind).

## R7. Adding files: confirmation and pending additions

- **Decision**:
  - The picker lists files through `list_recent_files` (first view) and `search_files` (search and folder browsing), marking unsupported types. Confirming creates the selection, then one source per supported file, each through 001's source limit (`maxSourcesPerPersona`, default 200) and `source_ingest` rate limit.
  - A folder selection previews direct children and refuses over 200 supported files (FR-012).
  - New files found by a check become `drive_pending_additions` rows (`pending`). The Knowledge panel lists them; confirming one or several creates sources; declining records the `modifiedTime`, and it is proposed again only if the file changes (FR-010).
  - A file in several selections has one source; it is removed only when no selection includes it (FR-013, a membership table).
- **Rationale**: every source traces to an owner confirmation (SC-002).

## R8. Creating documents (US5)

- **Decision**: one creation record and one claim for both paths.
  - **Owner path ("Save to Drive"):** `prepareDriveDocument` builds the content on the server from the persona reply, research brief or owner text, adds the "Sources" section from that content's citations, stores it with a hash in `drive_document_creations` (`prepared`), and returns the preview. `confirmDriveDocument({creationId, title, parentId})` claims `prepared → creating` (at most once), calls `create_file` once with the stored content, and records `created` with the file's link, or `failed` with the reason. No automatic retry (FR-023).
  - **Persona path:** a built-in tool `propose_drive_document({title, content, folderId?})`, like `propose_memory`. It writes a `proposed` creation row with the Sources section added on the server from the message's citations, and shows a proposal card with the full content, name and folder. Approving moves it to `prepared` and runs the same confirm path; declining marks it `declined`. This path needs the owner's recorded GitHub review (Q14), because it changes approval behaviour.
  - **Binding (FR-020):** the confirm step uses the stored content and its hash; only the title and folder the owner sees in the dialog are accepted, and they are recorded.
  - **Types (FR-024, FR-025):**
    - text document: `text/markdown` with conversion (a Google Doc); if the quickstart shows Markdown isn't converted, `text/plain` with conversion; with conversion disabled as a last resort (a `.md` file). The record says which;
    - spreadsheet: a Markdown table converted to CSV, sent as `text/csv` with conversion (a Google Sheet), offered only after the quickstart confirms the conversion;
    - **Live result (2026-11-19, L8, L9):** `text/markdown` with conversion makes a Google Doc, so it stays the text default (no fallback needed). Through Google's `create_file`, `text/csv` with conversion makes a Google Sheet; but the app has no Markdown-table-to-CSV path yet, so `DRIVE_SHEETS_ENABLED` stays false and spreadsheets are a follow-up;
    - presentation and PDF: **not offered in v1**. No documented conversion makes Slides from text, and a PDF needs a renderer the project doesn't have (a new dependency needs the owner's approval). Both are listed as follow-ups.
  - `create_file` must be on the Drive tool source and not `off`. The raw `create_file` tool stays available to the model only if the owner sets it to "needs approval" (R11); the guide keeps recommending Off, because `propose_drive_document` adds the Sources section and the binding.
- **Rationale**: one claim and one record give FR-021 (new files only: `create_file` takes no file id), FR-022 and FR-023 for both paths.
- **Alternatives rejected**: reusing `tool_calls` (needs a conversation and the AI SDK approval parts; the owner path has neither); letting the model call `create_file` directly as the main path (no Sources section, no server-side binding of the content).

## R9. Untrusted content and isolation

- **Decision**: Drive text enters only as knowledge, under 001's existing untrusted framing for retrieved passages; nothing in it can add sources, change selections or create files. Drive data is owner-scoped and per persona. No new secret column: Drive access uses the tool source's existing encrypted credentials (`SECRET_COLUMNS` unchanged).
- **Threat-model rows DR1–DR10** go into 009's threat model, each with a test and a removal check (tasks).

## R10. Testing

- **Fake Drive MCP server:** `tests/fake-mcp/server.ts` gets a `drive` option exposing the eight tools with Google's shapes and annotations, an in-memory file tree with `modifiedTime`, trash, removed access, a `create_file` log, and error switches (401, 429, quota).
- **Unit:** query building and paging, the supported-type rules, change classification, the Sources-section builder, Markdown-table-to-CSV.
- **Integration (PGlite):** confirmation and pending additions, checks (changed, removed, trash, sign-in pause, drift pause, 429 resume), membership across selections, tick claims and leases, document creation (one file per approval, binding, no retry), owner and persona isolation, and the indexing path making no write calls (SC-005).
- **E2E (Playwright):** a fourth fake MCP server on port 4113 in Drive mode: add files, see a cited answer with the Drive link, Check now, confirm a pending addition, Save to Drive, plus axe.
- **Live (owner):** the quickstart's live section against Google's server, including the facts this research marks as unverified.

## Sources

- https://developers.google.com/workspace/drive/api/guides/configure-mcp-server
- https://developers.google.com/workspace/drive/api/reference/mcp/tools_list/search_files (and the pages for `get_file_metadata`, `read_file_content`, `download_file_content`, `create_file`, `copy_file`, `list_recent_files`, `get_file_permissions`)
- https://developers.google.com/workspace/drive/api/guides/limits
- https://developers.google.com/workspace/drive/api/guides/api-specific-auth
- https://workspaceupdates.googleblog.com/2026/05/agent-tools-and-security-updates-for-workspace-developers.html
- https://www.npmjs.com/package/@modelcontextprotocol/server-gdrive (deprecated community server; not used)
