# Implementation Plan: Artifacts

**Branch**: `011-artifacts` (feature directory `specs/011-artifacts`) | **Date**: 2026-11-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/011-artifacts/spec.md`

## Summary

Artifacts (011) adds a workspace library (`/artifacts` and `/artifacts/[artifactId]`) where the owner can browse, filter (by persona and type), open (with preserved citations), version, compare, restore, download, permanently delete, and export persona outputs to Notion.

**Technical approach** (grounded in `origin/main` post-#163 `49d3d96`):

- **Storage & versioning**: Split metadata (`artifacts`) from immutable version snapshots (`artifact_versions`) and version-scoped citations (`artifact_citations`). Store payloads in private Vercel Blob (`lib/server/blob.ts`) under `artifacts/{ownerId}/{artifactId}/v{version}-{safeName}`.
- **007 & 008 & 013 hooks**:
  - 007 research briefs link via `artifacts.run_id` → `runs.id` (`ON DELETE SET NULL`, unique per `(owner_id, run_id)`), snapshotting the brief Markdown and `research_citations` so the artifact survives run deletion.
  - 008 book chapters (`type = 'book_chapter'`, `origin_ref`) can store accepted drafts and citations directly into `artifacts` / `artifact_versions` without modifying 011 tables.
  - Generic file metadata (`mime_type`, `filename`, `byte_size`, `sha256`) leaves room for 013 sandbox output files (roadmap PR #164 Q19, unmerged) without depending on 013.
- **Approval gating (C-11, R11, Constitution IV)**:
  - Persona-initiated artifact creation/revision uses built-in proposal tools (`propose_artifact`, `propose_artifact_revision` in `lib/server/artifacts/propose-tool.ts`) wired into `runPersonaTurn` (`lib/server/chat/turn-core.ts`) and `CARDLESS_TOOLS` (`lib/server/mcp/policy.ts`). Nothing enters `artifacts` until the owner approves the proposal card (`decideArtifactProposal`, conditional claim + SHA-256 verification; revisions show a before/after diff).
  - External MCP write tools remain gated behind `WRITE_TOOLS_REVIEWED` (`Needs approval`).
- **Real deletion (009 D3)**: `deleteArtifact` and `deletePersonaRow` (`lib/server/repos/personas.ts`) queue every version, proposal, and export Blob path in `pending_file_deletions` inside the delete transaction and drain via `drainPendingFileDeletions` (`lib/server/persona-delete.ts`) after commit.
- **Save to Notion (US5, C-11, Q12)**: Recognize connected Notion sources by tool names (`notion-search`, `notion-fetch`, `notion-create-pages`) rather than URLs (`lib/server/artifacts/notion-recognize.ts`). Follow 006's `drive_document_creations` pattern (`lib/server/drive/documents.ts`): `prepareNotionExport` stores exact Markdown + `buildSourcesSection` + SHA-256 in Blob (`prepared`), and `confirmNotionExport` claims `prepared → creating` once and calls `notion-create-pages` once via `openSourceClient()` + `callToolWithTimeout()` (`maxRetries: 0`, never auto-retried, never updating existing pages).

> **Migration numbering note**: The highest migration on `main` right now is `drizzle/0018_room_runs.sql` (003 PR1, #163). Because spec **003 is actively in progress by Claude Code** (PR2–PR6) and may claim `0019+` if any schema changes are needed, 011's migration (`drizzle/00xx_artifacts.sql`) **must be assigned at implementation time** against the then-latest `main`.

> **Unresolved clarifications carried from `spec.md`**:
>
> - Clarification 1 (in-UI text edits creating `vN+1` vs upload/proposal-only) — plan includes `createArtifactTextVersion` behind Option A default; drop if Tosin selects Option B.
> - Clarification 2 (external MCP write-tool auto-capture vs dedicated tool + manual save) — plan implements Option A default; extend hook if Tosin selects Option B.
> - Clarification 3 (Notion export for binary/PDF artifacts & persona-scoped vs workspace-scoped Notion sources) — plan follows 006's persona-scoped text-only default; widen query if Tosin selects workspace-scoped.

## Technical Context

**Language/Version**: TypeScript 5.7 (strict), Node.js 24 on Vercel (22+ locally); ESM.

**Primary Dependencies**:

- **No new npm dependencies required** (pending owner confirmation on PDF generation open question #6).
- Reused from repo: `drizzle-orm` ^0.45.4, `@vercel/blob` ^2.8.2, `@ai-sdk/mcp` 2.0.90 (`openSourceClient`, `callToolWithTimeout`), `ai` 7.0.162 (`tool`), `zod` ^4.6.7, `react-markdown` / `rehype-sanitize` / `remark-gfm` (`components/chat/reply-markdown.tsx`), `unpdf` ^1.9.1 (optional PDF page-count/text summary), `lib/server/drive/document-format.ts` (`buildSourcesSection`), `lib/server/persona-delete.ts` (`drainPendingFileDeletions`), `lib/server/ingestion/content-check.ts`, `lib/server/rate-limit.ts`.

**Storage**:

- **Neon Postgres via Drizzle** (`lib/server/db/schema.ts`, migration `drizzle/00xx_artifacts.sql` numbered at implementation time):
  - 6 new enums (`artifact_type`, `artifact_version_origin`, `artifact_proposal_action`, `artifact_proposal_status`, `artifact_notion_origin`, `artifact_notion_status`);
  - 5 new tables (`artifacts`, `artifact_versions`, `artifact_citations`, `artifact_proposals`, `artifact_notion_exports`);
  - `rate_limit_counters_action` CHECK updated to include `'artifact_upload'`.
- **Private Blob store** (`lib/server/blob.ts`):
  - `artifacts/{ownerId}/{artifactId}/v{version}-{safeName}`
  - `artifact-proposals/{ownerId}/{proposalId}.txt`
  - `notion-exports/{ownerId}/{exportId}.md`

**Testing**:

- **Vitest unit** (`tests/unit/`): line diff helper, Notion tool recognition, safe filename/upload type checks, Sources formatting.
- **Vitest integration on PGlite** (`tests/integration/`): schema & constraints, owner/persona scoping, proposal claim & hash check, 007 brief linking & run deletion, `pending_file_deletions` + persona delete cascade, fake Notion MCP client & at-most-once export, `route-sweep.test.ts` coverage.
- **Playwright e2e + axe** (`tests/e2e/`): `AI_PROVIDER=mock` + `FAKE_MCP_NOTION=1` covering A1–A8 and WCAG 2.2 AA accessibility.

**Target Platform**: Vercel (Node.js runtime) and self-hosted Node 24.

**Project Type**: Existing Next.js App Router monolith (`app/`, `components/`, `lib/`).

**Performance Goals**:

- `/artifacts` page loads in ≤ 1 s for up to 200 artifacts per persona.
- Opening `/artifacts/[artifactId]` renders Markdown/text + citations in ≤ 1 s (SC-001).
- Version diff computes in < 100 ms for typical Markdown documents (capped at 500 KB / 10,000 lines).

**Constraints**:

- Single-owner scoping (`ownerId` first in every repository method; `withOwner()` / `ownerOr401()`).
- Zero unapproved persona writes or Notion exports (C-02, C-11, R11).
- Zero orphaned Blob files on artifact or persona deletion (009 D3).
- No secrets, tokens, or raw Notion bodies logged or returned to client.
- No hard dependency on unimplemented 008 or unmerged 013.

**Scale/Scope**:

- Up to 200 artifacts per persona (`ARTIFACT_MAX_PER_PERSONA`, configurable like `KNOWLEDGE_MAX_SOURCES_PER_PERSONA`), max upload size `maxUploadBytes()` (default 20 MB).
- Two new studio routes (`/artifacts`, `/artifacts/[artifactId]`), sidebar nav link, "Save to Artifacts" triggers in chat & 007 research view, chat proposal card, and Save to Notion dialog.

## Constitution Check

_GATE: Checked before Phase 0 research, and re-checked after Phase 1 design._

| Gate   | Principle                               | What this plan does                                                                                                                                                                                                                                                 | Pre-research | Post-design |
| ------ | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ----------- |
| G-I    | I. Independent open-source governance   | Generic artifact & Notion support in the public repo; Notion recognized by tool names (Q12), never hard-coded to private accounts or presets. Core studio works without Notion.                                                                                     | PASS         | PASS        |
| G-II   | II. Solo-user-first, optional add-ons   | No orgs, roles, or billing; no new env secrets required; one-click deploy unchanged.                                                                                                                                                                                | PASS         | PASS        |
| G-III  | III. Grounded by default                | `artifact_citations` snapshots passages, context, and links per version so citations survive source/run deletion. Ungrounded artifacts state no citations exist.                                                                                                    | PASS         | PASS        |
| G-IV   | IV. User approves every lasting change  | Persona writes go through `propose_artifact` / `propose_artifact_revision` approval cards (with diff on revision). Save to Notion uses content-hash-bound confirmation and calls `notion-create-pages` once. Tasks touching approvals/tools flagged for Q14 review. | PASS         | PASS        |
| G-V    | V. Privacy boundary                     | All files stored in private Blob; owner-scoped queries; Notion OAuth tokens stay encrypted in `oauth_connections` via 010; all test fixtures synthetic (C-13).                                                                                                      | PASS         | PASS        |
| G-VI   | VI. Provider-agnostic models            | Proposal tools use AI SDK `tool()` cleanly; core artifact browsing/versioning/Notion export is model-free.                                                                                                                                                          | PASS         | PASS        |
| G-VII  | VII. Serverless-friendly, durable state | All state in Postgres + Blob; stable URLs (`/artifacts`, `/artifacts/[artifactId]`); conditional SQL claims prevent duplicate approvals/exports.                                                                                                                    | PASS         | PASS        |
| G-VIII | VIII. Accessible by default             | Keyboard-operable list, filters, diff viewer, dialogs, and approval cards; polite live regions; persona accent paired with name/avatar; axe checks in e2e.                                                                                                          | PASS         | PASS        |
| G-IX   | IX. Tested behavior at trust boundaries | Test-first unit, PGlite integration, and Playwright e2e suites covering approval gating, hash binding, at-most-once Notion create, owner scoping, upload limits, and real file deletion; threat rows AR1–AR8 with removal checks.                                   | PASS         | PASS        |

**Result**: All gates pass with zero constitution violations.

## Threat Rows (added to `specs/009-security-hardening/threat-model.md`)

| ID  | Risk                                                                              | Control                                                                                                                                                                                                                | Test                                                          |
| --- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| AR1 | Persona creates or overwrites an artifact without owner approval                  | `propose_artifact` / `propose_artifact_revision` only write `artifact_proposals` (`proposed`); `artifacts` / `artifact_versions` created only on `decideArtifactProposal` claim (`UPDATE ... WHERE status='proposed'`) | `artifact-proposals.test.ts`                                  |
| AR2 | Revision or proposal content tampered between preview and approval                | `sha256` computed when stored to Blob; re-verified against Blob bytes on approve/confirm; `base_version` conflict check on revision                                                                                    | `artifact-proposals.test.ts`, `notion-export.test.ts`         |
| AR3 | Save to Notion fires twice, overwrites an existing page, or runs without approval | `confirmNotionExport` claims `prepared → creating` once; only calls `notion-create-pages` (`maxRetries: 0`), never `notion-update-page` or delete                                                                      | `notion-export.test.ts`                                       |
| AR4 | Drifted, off, or lapsed Notion tool used silently                                 | Checks `enabled`, `!drifted`, `permission !== 'off'`, and `SignInNeededError` before calling Notion                                                                                                                    | `notion-client.test.ts`, `notion-export.test.ts`              |
| AR5 | Planted instructions in knowledge/web pages spam artifact proposals               | `MAX_ARTIFACT_PROPOSALS_PER_REPLY` counted before `await` (including resumed turns); `propose_artifact_revision` restricted to owner/persona-matched `artifactId`                                                      | `artifact-proposals.test.ts`, `artifact-injection.test.ts`    |
| AR6 | Another owner or unauthenticated user reads, downloads, or deletes artifacts      | `ownerId` first in every repo query; `withOwner()` / `ownerOr401()`; `route-sweep.test.ts`                                                                                                                             | `artifact-scoping.test.ts`, `route-sweep.test.ts`             |
| AR7 | Artifact or persona hard delete leaves orphaned Blob files                        | `deleteArtifact` and `deletePersonaRow` queue all Blob paths into `pending_file_deletions` inside the delete transaction and drain via `drainPendingFileDeletions`                                                     | `artifact-deletion.test.ts`                                   |
| AR8 | Spoofed upload type, oversized upload, XSS in Markdown/SVG/HTML download          | Upload type + byte sniffing (`content-check.ts`), `maxUploadBytes()`, `artifact_upload` rate limit, `ReplyMarkdown` sanitization, `Content-Disposition: attachment` + `X-Content-Type-Options: nosniff`                | `artifact-upload-limits.test.ts`, `artifact-download.test.ts` |

## Project Structure

### Documentation (this feature)

```text
specs/011-artifacts/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── README.md
│   ├── artifact-types.ts
│   ├── server-actions.md
│   ├── http-routes.md
│   └── notion-tools.md
├── checklists/
│   └── requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
drizzle/
└── 00xx_artifacts.sql                          # numbered at implementation time (post-003)

lib/
├── artifacts/
│   ├── types.ts                                # copied from contracts/artifact-types.ts
│   └── diff.ts                                 # pure line-diff helper (unit-tested)
├── chat/
│   └── types.ts                                # + ArtifactProposalPartData in PersonaDataParts
└── server/
    ├── db/schema.ts                            # + 6 enums, 5 tables, 'artifact_upload' rate action
    ├── blob.ts                                 # + artifactPath, proposalPath, notionExportPath helpers
    ├── rate-limit.ts                           # + 'artifact_upload'
    ├── repos/
    │   ├── artifacts.ts                        # owner-scoped CRUD, versions, citations, proposals, exports
    │   └── personas.ts                         # extend deletePersonaRow to queue artifact Blob paths
    ├── artifacts/
    │   ├── service.ts                          # create, version, compare, restore, save reply/brief, delete
    │   ├── propose-tool.ts                     # built-in propose_artifact & propose_artifact_revision (Q14)
    │   ├── notion-recognize.ts                 # NOTION_REQUIRED_TOOLS check (Q12)
    │   ├── notion-client.ts                    # model-free notion-search & notion-create-pages wrappers
    │   └── notion-export.ts                    # prepare, confirm (at-most-once), proposal flow
    ├── actions/
    │   └── artifacts.ts                        # contracts/server-actions.md (withOwner)
    ├── chat/
    │   └── turn-core.ts                        # wire propose_artifact tools + data-artifact-proposal
    └── mcp/
        └── policy.ts                           # + PROPOSE_ARTIFACT_TOOL, PROPOSE_ARTIFACT_REVISION_TOOL

app/
├── (studio)/artifacts/
│   ├── page.tsx                                # Artifacts list (filter by persona & type)
│   └── [artifactId]/page.tsx                   # Artifact detail, citations, versions, compare, Notion export
└── api/artifacts/
    ├── upload/
    │   ├── route.ts                            # POST presigned/local upload
    │   └── path/route.ts                       # POST validated Blob pathname
    └── [artifactId]/versions/[version]/download/
        └── route.ts                            # GET owner-scoped attachment download

components/
├── studio-sidebar.tsx                          # + Artifacts nav item
├── research/run-view.tsx                       # + Save to Artifacts / Open in Artifacts button
├── chat/...                                    # + Save to Artifacts on reply + render ArtifactProposalCard
└── artifacts/
    ├── artifacts-list.tsx                      # list, persona/type filters, upload dialog
    ├── artifact-detail.tsx                     # viewer, Citations panel, Version History, Delete confirm
    ├── artifact-diff.tsx                       # version compare view
    ├── artifact-proposal-card.tsx              # approval card in chat (Q14)
    └── save-to-notion-dialog.tsx               # parent search, preview, content-bound confirm

tests/
├── fake-mcp/server.ts                          # + FAKE_MCP_NOTION=1 mode
├── unit/
│   ├── artifact-diff.test.ts
│   └── notion-recognize.test.ts
├── integration/
│   ├── artifacts-schema.test.ts
│   ├── artifacts-scoping.test.ts
│   ├── artifacts-service.test.ts
│   ├── artifact-proposals.test.ts
│   ├── artifact-deletion.test.ts
│   ├── artifact-upload-limits.test.ts
│   ├── notion-export.test.ts
│   └── route-sweep.test.ts                     # automatically picks up new routes/actions/pages
└── e2e/
    └── artifacts.spec.ts                       # A1–A8 + axe
```

## Suggested PR Slices

| PR  | Contents                                                                                                                                                                               | Review Gate                                                        |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| PR1 | Schema & migration (`00xx_artifacts.sql` assigned at implementation time), `lib/artifacts/types.ts`, `diff.ts`, `lib/server/repos/artifacts.ts`, `rate-limit.ts`, `blob.ts` helpers    | normal                                                             |
| PR2 | US1 & US3 core: `service.ts` (list, get, compare, restore, upload, download route, real delete + `deletePersonaRow` cascade), `/artifacts` & `/artifacts/[artifactId]` UI, sidebar nav | normal                                                             |
| PR3 | US2 persona proposals: `propose-tool.ts`, `policy.ts` & `turn-core.ts` wiring, `decideArtifactProposal`, `ArtifactProposalCard`, prompt-injection & concurrency tests                  | **Q14 review** (approval & tool execution)                         |
| PR4 | US4 007 brief linking & reply save (`saveResearchBriefAsArtifact`, `saveReplyAsArtifact`, `run-view.tsx` button, 008 chapter hook verification)                                        | normal                                                             |
| PR5 | US5 Save to Notion: fake Notion MCP mode, `notion-recognize.ts`, `notion-client.ts`, `notion-export.ts`, `SaveToNotionDialog` (plus optional proposal card if enabled)                 | **Q14 review** if proposal path included (write-tool confirmation) |
| PR6 | Threat rows AR1–AR8 + removal checks in `specs/009-security-hardening/`, quickstart A1–A8 / L1–L4, docs & roadmap restatus                                                             | normal                                                             |

## Complexity Tracking

No constitution violations. No new npm dependencies are required unless Tosin opts into server-side Markdown-to-PDF rendering (open question #6).
