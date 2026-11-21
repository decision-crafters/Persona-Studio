# Server Actions (`'use server'`): Artifacts (011)

All live in `lib/server/actions/artifacts.ts`, wrapped in `withOwner()`, and delegate to owner-scoped services in `lib/server/artifacts/` taking `(db, ownerId, input)`. Every error uses `ActionResult<T>` codes (`unauthorized`, `invalid_input`, `not_found`, `conflict`, `limit_exceeded`, `rate_limited`, `unavailable`).

## Browsing, opening, and comparing (US1, US2, US4)

| Action | Input | Output | Notes |
| --- | --- | --- | --- |
| `listArtifacts` | `{ personaId?: string; type?: ArtifactType; query?: string }` | `{ artifacts: ArtifactSummaryDTO[] }` | Newest updated first; filtered by `ownerId` and optional `personaId` / `type` / title search |
| `getArtifact` | `{ artifactId: string; version?: number }` | `ArtifactDetailDTO` | Loads requested version (or `currentVersion`), citations, version list, and Notion export history |
| `compareArtifactVersions` | `{ artifactId: string; leftVersion: number; rightVersion: number }` | `ArtifactVersionDiffDTO` | Line diff for text/Markdown (`mode: 'text'`); metadata diff for binary (`mode: 'binary'`). Caps diff at 500 KB / 10,000 lines |

## Creating, versioning, and deleting (US2, US3, US4)

| Action | Input | Output | Notes |
| --- | --- | --- | --- |
| `saveReplyAsArtifact` | `{ personaId: string; messageId: string; title?: string }` | `{ artifactId: string; version: 1 }` | Snapshots assistant reply text + its `citations` (`origin: 'owner_save'`). Charged to `artifact_upload` |
| `saveResearchBriefAsArtifact` | `{ runId: string }` | `{ artifactId: string; version: number; alreadyLinked: boolean }` | Idempotent by `(ownerId, runId)`: if already linked, returns existing `artifactId`; otherwise snapshots brief + `research_citations` (`type: 'research_brief'`) |
| `registerUploadedArtifact` | `{ personaId: string; blobPathname: string; title: string; filename: string; contentType: string; size: number; type?: 'markdown' \| 'pdf' \| 'write_tool_file'; summary?: string }` | `{ artifactId: string; version: 1 }` | Verifies Blob path `artifacts/{ownerId}/{personaId}/{uuid}-{safeName}`, byte content check, size ≤ `maxUploadBytes()`, per-persona cap, and `artifact_upload` rate limit |
| `addArtifactUploadVersion` | `{ artifactId: string; blobPathname: string; filename: string; contentType: string; size: number; summary?: string }` | `{ artifactId: string; version: number }` | Appends `v(N+1)` to existing artifact in a transaction (`SELECT ... FOR UPDATE` on `artifacts` row) |
| `createArtifactTextVersion` | `{ artifactId: string; content: string; title?: string; summary?: string }` | `{ artifactId: string; version: number }` | _(Per Clarification 1 Option A)_ Owner-authored Markdown/text update creating immutable `v(N+1)` (never mutating `vN`). Charged to `artifact_upload` |
| `restoreArtifactVersion` | `{ artifactId: string; version: number; summary?: string }` | `{ artifactId: string; version: number }` | Copies target version's content & citations into a new immutable `v(N+1)` (`origin: 'restore'`) |
| `deleteArtifact` | `{ artifactId: string; confirm: true }` | `{ artifactId: string }` | Requires `confirm: true`. In one transaction queues all version/proposal/export Blob paths in `pending_file_deletions` and deletes `artifacts` (cascading versions & citations); drains queue after commit. Does NOT delete linked `runs` or `knowledge_sources` |

## Persona proposals in chat (US2, C-11, Q14 review required)

| Action | Input | Output | Notes |
| --- | --- | --- | --- |
| `decideArtifactProposal` | `{ proposalId: string; decision: 'approve' \| 'decline' }` | `{ proposalId: string; status: 'approved' \| 'declined'; artifactId?: string; version?: number }` | Conditional claim `UPDATE ... WHERE status = 'proposed'`. On `approve`: verifies `sha256` against Blob, creates `artifacts` (if `create`) or appends `v(N+1)` (if `revise`, checking `base_version` conflict if superseded), copies `citations_snapshot` to `artifact_citations`. **Needs Q14 review** |

### Built-in chat tools (`lib/server/artifacts/propose-tool.ts`)

Offered in `runPersonaTurn` (`lib/server/chat/turn-core.ts`), bounded per reply (counted before `await` across resumed turns, threat row DR9 / AR5):

1. `propose_artifact({ title, type, content, summary? })`:
   - Writes `artifact_proposals` (`action: 'create'`, `status: 'proposed'`) + Blob snapshot + `citations_snapshot` built on the server from `[n]` / `[Tn]` markers against this turn's passages and tool results.
   - Emits `data-artifact-proposal` card. Never creates an `artifacts` row until approved.
2. `propose_artifact_revision({ artifactId, title?, content, summary })`:
   - Verifies `artifactId` belongs to the same `(ownerId, personaId)` and is a text/Markdown-editable type.
   - Reads current version to compute `base_version` and `diffPreview`, stores `artifact_proposals` (`action: 'revise'`, `status: 'proposed'`), emits `data-artifact-proposal` card with before/after diff.

## Save to Notion (US5, C-11, Q12, Q14 review where proposal-triggered)

| Action | Input | Output | Notes |
| --- | --- | --- | --- |
| `listNotionToolSources` | `{ personaId: string }` | `{ sources: NotionToolSourceOption[] }` | Lists connected Notion tool sources recognized by tool names (`notion-search`, `notion-fetch`, `notion-create-pages`) |
| `searchNotionParents` | `{ personaId: string; toolSourceId: string; query?: string }` | `{ items: NotionParentCandidateDTO[] }` | Calls `notion-search` (`openSourceClient()` + `callToolWithTimeout()`), charged to `tool_execution` |
| `prepareNotionExport` | `{ artifactId: string; version?: number; toolSourceId: string; title?: string; parentId?: string \| null; parentTitle?: string }` | `ArtifactNotionPreviewDTO` | Checks `notion-create-pages` present, not drifted, `permission !== 'off'`. Builds Markdown + `buildSourcesSection()`, stores Blob + `sha256` as `prepared` |
| `confirmNotionExport` | `{ exportId: string; title: string; parentId?: string \| null; parentTitle?: string }` | `{ exportId: string; status: 'created' \| 'failed'; createdPageUrl?: string; error?: string }` | Claims `prepared → creating` once (`conflict` otherwise), verifies `sha256`, charges `tool_execution`, calls `notion-create-pages` **once** (`maxRetries: 0`). Never auto-retried |
| `decideNotionExportProposal` | `{ exportId: string; decision: 'approve' \| 'decline' }` | `ArtifactNotionPreviewDTO \| { status: 'declined' }` | For persona-proposed Notion exports (`propose_notion_export`, if enabled); **needs Q14 review** |

## Errors

Standard `ActionResult` error codes; never leak credentials, encrypted headers, or raw Notion/MCP response bodies to the client. Map Notion/MCP failures to actionable messages (`sign_in_needed`, `notion_tool_drifted`, `notion_tool_off`, `notion_limit`, `notion_unsupported_type`).
