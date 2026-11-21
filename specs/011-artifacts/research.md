# Research: Artifacts (011)

Phase 0 for [plan.md](./plan.md). Grounded in `origin/main` (post-#163 merge `49d3d96`), existing patterns from 001 (citations, Blob storage, `ReplyMarkdown`), 006 (Drive recognition, `storeCreation`, `propose_drive_document`, `buildSourcesSection`), 007 (`runs`, `research_briefs`, `research_citations`), 009 (`pending_file_deletions`, `drainPendingFileDeletions`, `threat-model.md`, `route-sweep.test.ts`), and Notion's public MCP documentation (checked 2026-11-21).

## R1. Artifact storage and versioning model (`artifacts` + `artifact_versions`)

- **Decision**: Separate logical metadata (`artifacts`) from immutable version snapshots (`artifact_versions`), storing every version's payload in the private Vercel Blob store (`lib/server/blob.ts`) under `artifacts/{ownerId}/{artifactId}/v{version}-{safeName}`.
- **Rationale**:
  - Matches 001's `knowledge_sources` + `knowledge_source_versions` pattern and 006's `drive-docs/{ownerId}/{creationId}.md` Blob storage.
  - Supports text/Markdown (`text/markdown`, `text/plain`), PDF (`application/pdf`), and arbitrary write-tool/future-sandbox files uniformly without bloating Postgres rows.
  - Keeps every version immutable (`sha256`, `byte_size`, `mime_type`, `blob_path`, `origin`, `summary`), making comparison and non-destructive restore (`v1` → new `v3`) straightforward.
- **Alternatives rejected**:
  - Storing artifact text inline in a Postgres `text` column only: wouldn't handle PDFs, binary write-tool outputs, or future 013 sandbox output files cleanly.
  - Overwriting a single blob path on edits: breaks version comparison, version restore, and auditability.

## R2. Linking 007 research briefs (`run_id`) and supporting 008 chapters & 013 outputs

- **Decision**:
  - `artifacts.run_id` is a nullable FK → `runs.id` with `ON DELETE SET NULL`, plus a partial unique index `UNIQUE (owner_id, run_id) WHERE run_id IS NOT NULL` so a research run maps cleanly to at most one primary `research_brief` artifact (while manual copies or derived artifacts can exist without `run_id`).
  - When a 007 research brief is saved/linked into Artifacts, 011 writes a snapshot of `# {question}\n\n{brief.text}` into `artifact_versions` (Blob + `sha256`) and snapshots its `research_citations` into `artifact_citations`. If the 007 run is later deleted, `artifacts.run_id` becomes `NULL` and the artifact plus its citations continue to resolve (Constitution III; owner decision 2026-11-21).
  - For **008 book chapters**: 008 is `specced` (no `books` or `chapters` table exists in `lib/server/db/schema.ts` yet). 011 avoids premature hard FKs to unbuilt 008 tables and instead provides `type = 'book_chapter'`, `origin_ref` (`text NULL`), and `artifact_versions.origin = 'book_chapter'`, plus a server-side helper (`createArtifactVersion` / `linkArtifactOrigin`) that 008 can call directly.
  - For **013 sandboxed skills (roadmap Q19; PR #164 is merged, 013 is planned on `main`)**: each artifact has a generic `origin` (`chat`, `research_run`, `book_chapter`, `upload`, `owner_edit`, reserved `skill_run`) plus nullable `skill_run_id`, `skill_name`, and `skill_version` with no foreign key. Those skill fields are reserved for Q19 (owner decides when 013 is specced). 011 does not depend on 013, does not implement skill runs, and does not populate the reserved fields. If 013 later stores skill outputs as artifacts, files still enter only via proposal tools or "Save to Artifacts". Version payloads already support arbitrary `mime_type`, `filename`, `byte_size`, `sha256`, and `blob_path`.
- **Alternatives rejected**:
  - Reading 007 `research_briefs` purely via a live join with no `artifact_versions` snapshot: would break versioning, comparison, and survival after run deletion.
  - Defining 008 or 013 tables, or a foreign key to a skill-run table, inside 011's migration: violates YAGNI and would create a hard dependency on a later spec.

## R3. Citations & grounding preservation

- **Decision**: Add `artifact_citations` mirroring 001's `citations` and 007's `research_citations` snapshot columns (`n`, `kind`, `source_id` SET NULL, `source_version`, `tool_call_id` SET NULL, `source_title`, `source_kind`, `source_link`, `location`, `passage`, `context_before`, `context_after`), keyed to `artifact_version_id` (`ON DELETE CASCADE`).
- **Rationale**:
  - Different versions of an artifact can cite different passages (e.g., `v1` vs `v2` after a revision). Keying citations to `artifact_version_id` makes restoring `v1` restore its exact citations too.
  - Reuses 001's `CitationPartData` display semantics and 006's `buildSourcesSection` (`lib/server/drive/document-format.ts`) for Markdown downloads and Notion exports.
  - Because `passage`, `context_before`, `context_after`, `source_title`, and `source_link` are snapshotted, citations keep resolving after knowledge source deletion, conversation deletion, or run deletion (SC-003).

## R4. Persona artifact writes & approval gating (C-11, R11, Q14)

- **Decision**:
  - Model persona-initiated artifact writes after 006's `propose_drive_document` (`lib/server/drive/propose-tool.ts`) and 001's `propose_memory` (`lib/server/ai/memory-tool.ts`), using dedicated built-in tools: `propose_artifact` (new artifact) and `propose_artifact_revision` (new version of an existing artifact belonging to that persona).
  - Why this fits `lib/server/mcp/policy.ts` and `lib/server/chat/turn-core.ts`:
    - `propose_artifact` / `propose_artifact_revision` write only a `artifact_proposals` row with `status = 'proposed'` and stream a `data-artifact-proposal` card (`ArtifactProposalPartData`) in `turn-core.ts`.
    - Nothing is written to `artifacts` or `artifact_versions` until the owner explicitly clicks Approve on that card (`decideArtifactProposal`), which runs a conditional claim (`UPDATE ... WHERE status = 'proposed'`) in Postgres, verifies content hash, and creates the `artifacts` / `artifact_versions` row once.
    - For revisions (`propose_artifact_revision`), the card renders a before/after diff against the target artifact's current version (Constitution IV).
    - Bounded per reply (e.g., max 1–2 proposals per reply counted before `await`, mirroring `MAX_DRIVE_PROPOSALS_PER_REPLY` / threat row DR9) so planted instructions in knowledge or web pages cannot flood proposals.
  - External MCP write tools remain governed by `WRITE_TOOLS_REVIEWED` and `toolApproval` in `lib/server/mcp/policy.ts` (`Needs approval` only, never `auto`). Approving those tools does not auto-create artifacts; files enter Artifacts only through `propose_artifact` / `propose_artifact_revision` or an explicit owner "Save to Artifacts" action (owner decision 2026-11-21).
  - **Q14 gate**: Adding `propose_artifact` / `propose_artifact_revision` to `CARDLESS_TOOLS` and changing `turn-core.ts` / `policy.ts` touches approval and tool-execution behavior, so those tasks/PR slices require the owner's recorded GitHub PR review (Q14).
- **Alternatives rejected**:
  - Letting personas write directly to `artifacts` during chat without an approval card: violates Constitution IV and C-11.
  - Making artifacts a fake local MCP server: adds unnecessary HTTP loop overhead when built-in proposal tools (`propose_memory`, `propose_schedule`, `propose_drive_document`) are the established repo pattern.

## R5. Real deletion & file cleanup (009 FR-013, threat row D3)

- **Decision**: Reuse `pending_file_deletions` (`lib/server/db/schema.ts`) and `drainPendingFileDeletions` (`lib/server/persona-delete.ts`), matching `deletePersona` and `deleteResearchRun` (`lib/server/runs/research/history.ts`):
  - `deleteArtifact` runs inside a DB transaction: verifies `ownerId` + explicit `confirm: true`, collects all `artifact_versions.blob_path` and any `artifact_proposals.content_blob_path` / `artifact_notion_exports.content_blob_path` values for that artifact, inserts them into `pending_file_deletions` (`onConflictDoNothing`), and deletes the `artifacts` row (cascading to `artifact_versions`, `artifact_citations`, `artifact_proposals`, `artifact_notion_exports`).
  - After commit, `drainPendingFileDeletions(db, ownerId)` deletes the blobs and clears the queue; any storage failure leaves the path in `pending_file_deletions` with `attempts + 1` for retry.
  - Extend `deletePersonaRow` (`lib/server/repos/personas.ts`) so persona hard delete also collects all `artifact_versions.blob_path`, `artifact_proposals.content_blob_path`, and `artifact_notion_exports.content_blob_path` before cascading `personas` → `artifacts`.
- **Rationale**: Zero orphaned blobs even on Vercel Blob transient errors; directly satisfies 009 D3 and roadmap 011's "real deletion, as in 009".

## R6. Recognizing and calling Notion MCP (`https://mcp.notion.com/mcp`)

- **Facts from Notion MCP public docs and repo (`docs/connecting-mcp-servers.md`, checked 2026-11-21)**:
  - Hosted server: `https://mcp.notion.com/mcp` (Streamable HTTP, automatic OAuth registration via 010). Already tested read-only with Persona Studio on 2026-11-08 (`notion-search`, `notion-fetch`).
  - **Key Notion MCP tools**:
    - `notion-search`: searches Notion pages and databases (keyword/AI search depending on plan); read-only (`readOnlyHint: true`).
    - `notion-fetch`: fetches a Notion page or database by ID or URL; read-only (`readOnlyHint: true`).
    - `notion-create-pages`: creates one or more new Notion pages; write tool (`readOnlyHint: false`, `destructiveHint: false`). Accepts `pages: [{ parent?: { page_id?: string; data_source_id?: string; database_id?: string; teamspace_id?: string }, properties?: { title?: string; ... }, content?: string }]` (and optional `creation_mode: "draft"` / omitted parent for private page).
    - `notion-update-page`: modifies existing pages — **never called** by 011's Save to Notion (create-only guarantee, matching 006's `create_file`-only rule in DR7).
- **Recognition rule (Q12)**:
  - Mirror `lib/server/drive/recognize.ts`: recognize a Notion tool source solely by its exposed tool names (`NOTION_REQUIRED_TOOLS = ["notion-search", "notion-fetch", "notion-create-pages"]`), never by server URL. Thus fake Notion MCP servers in tests (`tests/fake-mcp/server.ts`) and custom/self-hosted Notion-compatible servers work identically.
- **Safety & Approval rules (C-11)**:
  - Requires `notion-create-pages` to exist on the source, not be `drifted`, and have `permission !== "off"` (`approval` only, since write tools cannot be `auto` per `lib/server/mcp/policy.ts`).
  - Only Notion tool sources attached to the artifact's persona are eligible (matching 006 Save to Drive). `prepareNotionExport` builds the exact Markdown content to export, computes `sha256`, stores a snapshot in Blob (`notion-exports/{ownerId}/{exportId}.md`), and inserts an `artifact_notion_exports` row (`prepared`). For text artifacts the body is the artifact text + `buildSourcesSection`. For PDF/binary artifacts the body is a Markdown summary-and-metadata page (title, type, filename, content type, size, hash, version, dates, and Sources when present), not the binary itself. The export is still confirmation-gated (C-11).
  - `confirmNotionExport` checks `ownerId`, verifies the stored content hash against the Blob bytes, conditionally claims `prepared → creating` once, opens the MCP client via `openSourceClient()` (`lib/server/mcp/oauth/sign-in.ts`), calls `notion-create-pages` once with `callToolWithTimeout()` (`maxRetries: 0`), and records `created` (with extracted Notion page ID and validated `https://` URL) or `failed` (with sanitized message, never retrying automatically).
  - **Live check items (to verify in quickstart against real Notion MCP)**:
    - Exact `notion-search` response shape for parent-page picker (page ID, title, URL, object type).
    - Behavior of `notion-create-pages` when `parent` is omitted (private page) vs `parent: { page_id }` vs `parent: { database_id }`, and exact returned `id` / `url` fields.
    - Maximum Markdown content length accepted by `notion-create-pages` in one call.

## R7. Upload, download, and diff safety

- **Uploads**: Reuse `lib/server/blob.ts` upload validation (`isAllowedUpload`, `maxUploadBytes` default 20 MB, `safeName`), plus byte-level content sniffing in `lib/server/ingestion/content-check.ts` (PDF magic bytes `%PDF-`, UTF-8 check for text/Markdown) so spoofed MIME/extensions are rejected (009 U1/U2). Enforce a per-persona/per-owner artifact cap (`ARTIFACT_MAX_PER_PERSONA`, default 200) and `artifact_upload` rate limit in `lib/server/rate-limit.ts`.
- **Markdown rendering**: Reuse `components/chat/reply-markdown.tsx` (`react-markdown` + `remark-gfm` + `rehype-sanitize`, no raw unescaped HTML execution, 009 I6–I8).
- **Downloads**: Serve via an owner-authenticated GET Route Handler `/api/artifacts/[artifactId]/versions/[version]/download` (matching `app/api/knowledge/sources/[sourceId]/versions/[version]/snapshot/route.ts` and `route-sweep.test.ts`), returning `Content-Disposition: attachment; filename="..."`, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, no-store`.
- **PDF viewing**: Browser-native PDF preview via an authenticated inline route or download button (`sandbox` / `Content-Type: application/pdf`, `X-Content-Type-Options: nosniff`) + optional text/page-count summary using existing `unpdf` (`package.json`). Owner decision 2026-11-21: store, preview, and download existing PDFs only; do not add a Markdown-to-PDF generation dependency.
- **Version diffing**: Pure TypeScript line/block diff helper (`lib/artifacts/diff.ts`, no new npm dependency needed — Myers/LCS line diff capped at e.g. 500 KB / 10,000 lines with graceful truncation message for huge files). Binary files compare metadata (`filename`, `mimeType`, `byteSize`, `sha256`, `createdAt`).

## R8. UI surface & navigation

- **Decision**:
  - Add `/artifacts` to `components/studio-sidebar.tsx` under `WORKSPACE` (alongside Persona library, Runs, Settings — visible whenever the user has live personas, or always visible in studio).
  - Add `/artifacts/[artifactId]/page.tsx` for the deep-linkable artifact detail screen (content viewer, Sources & Citations panel, Version History + Compare/Restore, Download, Save to Notion, Delete with confirmation).
  - Add an "Artifacts" link/tab or filter shortcut on `/personas/[personaId]` (`/artifacts?persona={id}`), a "Save to Artifacts" action on chat replies (`components/chat/`) and finished 007 research briefs (`components/research/run-view.tsx`), and an `ArtifactProposalCard` in chat (`components/artifacts/artifact-proposal-card.tsx`).
- **Accessibility (Constitution VIII)**:
  - All filters, version selectors, diff viewer, dialogs, and approval cards are keyboard-operable with visible focus.
  - Status updates (saving, approving, deleting, exporting to Notion) announce via `aria-live="polite"`.
  - Persona badges always pair accent color with persona name/avatar.
  - Automated `@axe-core/playwright` check on `/artifacts` and `/artifacts/[artifactId]` in e2e tests.
