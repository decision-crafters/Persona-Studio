---
description: "Tasks for 011 artifacts"
---

# Tasks: Artifacts

**Input**: design documents from `specs/011-artifacts/`:

- `spec.md`, `plan.md`, `research.md` (R1–R8), `data-model.md`;
- `contracts/artifact-types.ts`, `contracts/server-actions.md`, `contracts/http-routes.md`, `contracts/notion-tools.md`;
- `quickstart.md` (automated checks + A1–A9 + L1–L5).

**Owner decisions (2026-11-21)** are recorded in `spec.md` (Clarifications, Session 2026-11-21): in-app text edits create immutable `vN+1`; files enter Artifacts only via Persona Studio proposal tools or an explicit "Save to Artifacts" button (no auto-capture of external MCP write-tool outputs); Save to Notion for PDF/binary artifacts creates a summary-and-metadata page behind the approval card; only Notion sources attached to that persona are targets; deleting a 007 run keeps the brief artifact (`run_id = NULL`) and its citations; v1 stores, previews, and downloads existing PDFs only (no PDF generation).

**Reserved 013 hook (roadmap Q19; do not implement skill runs in 011)**: the schema includes `artifact_origin` (with reserved `skill_run`) and nullable `skill_run_id`, `skill_name`, and `skill_version` (no FK). 011 tasks must not populate those fields, add skill-run UI, or depend on 013.

**Migration numbering note**: The highest migration on `main` is `drizzle/0018_room_runs.sql` (003 PR1, `#163`). Spec `003` (`003-persona-runs`, PR2–PR6) is actively in progress by Claude Code and may claim `0019+`. Assign 011's migration number (`drizzle/00xx_artifacts.sql`) at implementation time from the then-current `main`.

**Tests**: required (Constitution IX). Write every test task first and verify it fails before implementing the code that makes it pass. Threat rows `AR1`–`AR8` close only after their removal checks are logged in `specs/009-security-hardening/reviews/removal-checks.md`.

**Q14 review gates**: Tasks and PR slices touching **approvals, memory, or tool execution** require **Tosin's recorded GitHub review (Q14)** and are marked `**[Q14 review]**` below.

**PR slices**, each with CI green:

| PR  | Contents                                                                                                                                                                | Review                                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| PR1 | Setup, schema & migration (`00xx_artifacts.sql`), diff helper, repo, rate-limit action, Blob path helpers                                                               | normal                                                       |
| PR2 | US1 & US3 & US2 non-tool versioning: list/filter, viewer + preserved citations, compare/restore/upload/edit, download route, real deletion + `deletePersonaRow` cascade | normal                                                       |
| PR3 | US2 persona proposals (`propose_artifact`, `propose_artifact_revision`, `decideArtifactProposal`, `policy.ts` / `turn-core.ts`, `ArtifactProposalCard`)                 | **`[Q14 review]`** (approval & tool execution)               |
| PR4 | US4 007 brief linking (`saveResearchBriefAsArtifact`), chat reply save (`saveReplyAsArtifact`), `run-view.tsx` button, 008 chapter hook verification                    | normal                                                       |
| PR5 | US5 Save to Notion: fake Notion MCP mode, `notion-recognize.ts`, `notion-client.ts`, `notion-export.ts`, `SaveToNotionDialog`                                           | **`[Q14 review]`** (write-tool confirmation / proposal path) |
| PR6 | Threat rows `AR1`–`AR8` + removal checks, `quickstart.md` A1–A9 / L1–L5 validation, docs & roadmap restatus                                                             | normal                                                       |

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks).
- **[Story]**: `[US1]`–`[US5]` from `spec.md`. Setup, Foundational, and Polish tasks carry no story label.

---

## Phase 1: Setup (PR1)

**Purpose**: Shared types, pure utilities, and environment documentation with zero new npm dependencies.

- [x] T001 Copy `specs/011-artifacts/contracts/artifact-types.ts` to `lib/artifacts/types.ts` and verify imports against `lib/types.ts` (PR1)
- [x] T002 [P] Write `tests/unit/artifact-diff.test.ts` covering line additions, deletions, unchanged context lines, and max-size guard (`> 500 KB` / `> 10,000` lines returns `tooLargeToDiff: true`) (PR1)
- [x] T003 [P] Implement pure line-diff utility `computeLineDiff()` in `lib/artifacts/diff.ts` to pass `tests/unit/artifact-diff.test.ts` (PR1)
- [x] T004 [P] Add optional `ARTIFACT_MAX_PER_PERSONA` (`default 200`) documentation row to `.env.example` and `docs/deploy.md` (no new required secret) (PR1)

---

## Phase 2: Foundational (PR1) ⚠️ Blocks every user story

**Purpose**: Database schema, migration, Blob path helpers, rate-limit action, and owner-scoped repository layer.

### Tests first

- [x] T005 [P] Write `tests/integration/artifacts-schema.test.ts` (PGlite) verifying every constraint from `specs/011-artifacts/data-model.md`:
  - `artifacts`: `title` CHECK `char_length(btrim(title)) between 1 and 200`, `current_version` CHECK `current_version >= 1`, `type` enum (`markdown`, `pdf`, `write_tool_file`, `research_brief`, `book_chapter`), `origin` enum (`chat`, `research_run`, `book_chapter`, `upload`, `owner_edit`, `skill_run`), unique `(owner_id, run_id)` when `run_id IS NOT NULL`, `persona_id` `ON DELETE CASCADE`, `run_id` `ON DELETE SET NULL`, reserved nullable `skill_run_id` / `skill_name` / `skill_version` with no FK, and CHECK `origin = 'skill_run' OR (skill_run_id IS NULL AND skill_name IS NULL AND skill_version IS NULL)`;
  - `artifact_versions`: `version` CHECK `version >= 1`, `origin` enum (`persona_proposal`, `owner_save`, `owner_upload`, `owner_edit`, `research_brief`, `book_chapter`, `write_tool`, `restore`), `filename` CHECK `char_length(filename) between 1 and 200`, `byte_size` CHECK `byte_size >= 0`, `sha256` "64-char hex", unique `(artifact_id, version)`;
  - `artifact_citations`: `n` unique per `(artifact_version_id, n)`, `kind` reuses `citation_kind` (`passage`, `tool_result`), `passage` NOT NULL, `context_before` / `context_after` CHECK `char_length(...) <= 600`, `source_id` and `tool_call_id` `ON DELETE SET NULL`;
  - `artifact_proposals`: `action` enum (`create`, `revise`), `status` enum (`proposed`, `approved`, `declined`), `summary` CHECK `summary is null or char_length(summary) <= 500`, CHECK `(action = 'create' AND target_artifact_id IS NULL AND base_version IS NULL) OR (action = 'revise' AND target_artifact_id IS NOT NULL AND base_version IS NOT NULL)`;
  - `artifact_notion_exports`: `origin` enum (`owner`, `persona_proposal`), `status` enum (`proposed`, `prepared`, `creating`, `created`, `failed`, `declined`), `created_page_url` nullable `https` only, CHECK `status <> 'created' OR (created_page_id IS NOT NULL AND created_page_url IS NOT NULL)`;
  - `rate_limit_counters_action` CHECK accepts `'artifact_upload'` (PR1)
- [x] T006 [P] Write `tests/integration/artifacts-scoping.test.ts` verifying every method in `lib/server/repos/artifacts.ts` takes `ownerId` first and rejects or hides records belonging to another owner or mismatched persona (AR6) (PR1)

### Implementation

- [x] T007 Add the 7 enums (`artifact_type`, `artifact_origin` including reserved `skill_run`, `artifact_version_origin`, `artifact_proposal_action`, `artifact_proposal_status`, `artifact_notion_origin`, `artifact_notion_status`), the 5 tables (`artifacts` including `origin` and reserved nullable `skill_run_id` / `skill_name` / `skill_version` with no FK, `artifact_versions`, `artifact_citations`, `artifact_proposals`, `artifact_notion_exports`), and `'artifact_upload'` in `rate_limit_counters_action` CHECK to `lib/server/db/schema.ts` matching `specs/011-artifacts/data-model.md`. 011 insert paths MUST leave the reserved skill columns NULL (PR1)
- [x] T008 Generate `drizzle/00xx_artifacts.sql` at implementation time (numbered sequentially after the then-highest migration on `main`, currently `0018_room_runs.sql` pre-003) and verify PGlite migrate passes `tests/integration/artifacts-schema.test.ts` (PR1). Assigned `drizzle/0020_artifacts.sql` after main took `0019_room_schedules.sql`.
- [x] T009 [P] Add `'artifact_upload'` to `RateAction` in `lib/server/rate-limit.ts` (PR1)
- [x] T010 [P] Add `artifactVersionBlobPath`, `artifactProposalBlobPath`, and `artifactNotionExportBlobPath` helpers (using `safeName`) to `lib/server/blob.ts` (PR1)
- [x] T011 Implement owner-scoped repository functions in `lib/server/repos/artifacts.ts` (list with persona/type filters & cursor pagination, get artifact + version + citations, insert artifact + `v1`, append `vN+1` with `current_version` bump, claim proposal, prepare/claim Notion export, collect all Blob paths for artifact/persona delete) so `tests/integration/artifacts-scoping.test.ts` passes (PR1)

**Checkpoint**: Schema, migrations, Blob helpers, and owner-scoped repo pass all foundational tests.

---

## Phase 3: User Story 1 — Browse, Filter, and Open Artifacts with Preserved Citations (P1, PR2)

**Goal**: Owner can browse `/artifacts`, filter by persona and type, open `/artifacts/[artifactId]`, inspect safe rendered content, and view/highlight preserved citations even after the underlying source or run is deleted.

**Independent test**: Create synthetic Markdown and PDF artifacts across two personas, filter on `/artifacts`, open a cited Markdown artifact after deleting its original knowledge source, and verify citations remain readable and marked `removed` (quickstart A1, A2).

### Tests first

- [x] T012 [P] [US1] Write `tests/integration/artifacts-service.test.ts` (list/filter by `personaId` and `type`, detail hydration for specific `version`, citation preservation with `sourceStatus: 'removed'`, `ARTIFACT_MAX_PER_PERSONA` limit) (PR2)
- [x] T013 [P] [US1] Write `tests/e2e/artifacts-browse.spec.ts` (Playwright + axe) covering A1 and A2: list, persona/type filters, direct URL reload, citation panel & highlighted quote when source is removed, and keyboard navigation (PR2)

### Implementation

- [x] T014 [US1] Implement `listArtifacts`, `getArtifactDetail`, and `listArtifactsByPersona` read service functions in `lib/server/artifacts/service.ts` (PR2)
- [x] T015 [US1] Implement `listArtifactsAction` and `getArtifactAction` (`withOwner`) in `lib/server/actions/artifacts.ts` matching `contracts/server-actions.md` (PR2)
- [x] T016 [P] [US1] Build `components/artifacts/artifacts-list.tsx` with persona filter (color paired with persona name/avatar), type filter (`markdown`, `pdf`, `write_tool_file`, `research_brief`, `book_chapter`), empty state, and accessible table/card grid (PR2)
- [x] T017 [P] [US1] Build `components/artifacts/artifact-detail.tsx` rendering Markdown via sanitized `ReplyMarkdown` (`components/chat/reply-markdown.tsx`), safe plain-text preview, PDF/binary metadata summary card (without inline unsanitized HTML/SVG), and a Citations drawer/panel showing `quote`, `context`, `sourceTitle`, link, and `Active` / `Removed` badge (PR2)
- [x] T018 [US1] Create `app/(studio)/artifacts/page.tsx` and `app/(studio)/artifacts/[artifactId]/page.tsx` (with `ownerOr401` / `withOwner` server rendering and `version` search param support) (PR2)
- [x] T019 [US1] Add `Artifacts` navigation link (`/artifacts`) under `WORKSPACE` in `components/studio-sidebar.tsx` (PR2)

**Checkpoint**: User Story 1 is independently functional and passes integration + e2e + axe checks.

---

## Phase 4: User Story 2 — Create, Version, Compare, and Approve Persona Writes (P1, PR2 + PR3)

**Goal**: Persona-generated or owner-uploaded/edited artifacts create immutable versions (`v1`, `v2`, …), support line-by-line comparison and restore-as-new-version, and gate all persona-initiated writes behind `C-11` approval cards.

**Independent test**: Trigger `propose_artifact` and `propose_artifact_revision` in mock chat; verify declined proposals write nothing, approved proposals create `v1` / `v2` once with SHA-256 verification, version compare shows accurate diffs, and restore creates `v3` matching `v1` (quickstart A3, A4).

### Tests first

- [x] T020 [P] [US2] Write `tests/integration/artifact-upload-limits.test.ts` covering `POST /api/artifacts/upload`, `POST /api/artifacts/upload/path`, allowed MIME/extensions (`isAllowedUpload`), magic-byte content check (`content-check.ts`), `maxUploadBytes()` (20 MB), `artifact_upload` rate limit, and `ARTIFACT_MAX_PER_PERSONA` (AR8) (PR2)
- [x] T021 [P] [US2] _(Q14 passed 2026-11-21 on #182. Gate-on checks stay in this file; the off path is forced off in `artifact-proposals-off.test.ts`.)_ Write `tests/integration/artifact-proposals.test.ts` **`[Q14 review]`** testing:
  - `propose_artifact` and `propose_artifact_revision` only write `artifact_proposals` (`status: 'proposed'`);
  - `decideArtifactProposal` conditional claim (`proposed → approved` / `rejected`), concurrent double-approve returns already decided without duplicate version;
  - SHA-256 verification detects tampered Blob content (AR2);
  - stale `base_version` conflict marks proposal or prevents silent overwrite and prompts revision;
  - `MAX_ARTIFACT_PROPOSALS_PER_REPLY` (3) enforced before `await` including resumed turns / planted-instruction text (AR5);
  - approving an external MCP write-tool call does not auto-create an artifact (files enter only via `propose_artifact` / `propose_artifact_revision` or an explicit "Save to Artifacts" action) (PR3)
- [x] T022 [P] [US2] Write `tests/integration/artifact-versioning.test.ts` covering `compareArtifactVersions`, `restoreArtifactVersion` (creates `vN+1` with `origin: 'restore'`, preserves older versions & citations), and `createArtifactTextVersion` (`origin: 'owner_edit'`, `200` KB/char title bounds) (PR2)

### Implementation — Owner versioning, upload, compare & restore (PR2)

- [x] T023 [US2] Implement `createArtifactFromUpload`, `createArtifactTextVersion`, `compareArtifactVersions`, and `restoreArtifactVersion` in `lib/server/artifacts/service.ts` (PR2)
- [x] T024 [US2] Implement `POST /api/artifacts/upload/route.ts` and `POST /api/artifacts/upload/path/route.ts` (`ownerOr401`, `consumeRateLimit(..., 'artifact_upload')`, `isAllowedUpload`, `content-check.ts`) matching `contracts/http-routes.md` (PR2)
- [x] T025 [US2] Add `createArtifactTextVersionAction`, `compareArtifactVersionsAction`, and `restoreArtifactVersionAction` (`withOwner`) to `lib/server/actions/artifacts.ts` (PR2)
- [x] T026 [P] [US2] Build `components/artifacts/artifact-diff.tsx` (using `computeLineDiff`, accessible additions/deletions indicators beyond color alone) and integrate Version History, Upload New Version, in-app Markdown/plain-text editor that saves immutable `vN+1` via `createArtifactTextVersion`, Compare, and Restore controls into `components/artifacts/artifact-detail.tsx` and `components/artifacts/artifacts-list.tsx` (PR2)

### Implementation — Persona proposal tools & approval cards (PR3) **`[Q14 review]`** _(passed 2026-11-21: owner's comment review on #182 accepted all 8 points with no changes; recorded in `reviews/artifact-proposals.md` and `ARTIFACT_PROPOSALS_REVIEWED` turned on)_

- [x] T027 [US2] **`[Q14 review]`** _(Passed 2026-11-21: recorded in `reviews/artifact-proposals.md`; `ARTIFACT_PROPOSALS_REVIEWED` is on.)_ Add `PROPOSE_ARTIFACT_TOOL = 'propose_artifact'` and `PROPOSE_ARTIFACT_REVISION_TOOL = 'propose_artifact_revision'` to `CARDLESS_TOOLS` and policy helpers in `lib/server/mcp/policy.ts` (PR3)
- [x] T028 [US2] **`[Q14 review]`** Add `ArtifactProposalPartData` (`data-artifact-proposal`) to `PersonaDataParts` in `lib/chat/types.ts` (coordinate with 003 changes if touching `lib/chat/types.ts`) (PR3)
- [x] T029 [US2] **`[Q14 review]`** Implement `propose_artifact` and `propose_artifact_revision` AI SDK `tool()` definitions in `lib/server/artifacts/propose-tool.ts` (store payload to `artifact-proposals/{ownerId}/{proposalId}.txt`, compute SHA-256, verify `targetArtifactId` belongs to `ownerId` + `personaId`, reserve per-reply slot before `await`) (PR3)
- [x] T030 [US2] **`[Q14 review]`** Wire `propose_artifact` and `propose_artifact_revision` into `runPersonaTurn` in `lib/server/chat/turn-core.ts` and stream `data-artifact-proposal` parts (PR3)
- [x] T031 [US2] **`[Q14 review]`** Implement `decideArtifactProposal` in `lib/server/artifacts/service.ts` (verify SHA-256 against Blob bytes, check `base_version === current_version` on `revise`, create `v1` or `vN+1` inside transaction, reject other pending proposals on conflict if needed) and `decideArtifactProposalAction` in `lib/server/actions/artifacts.ts` (PR3)
- [x] T032 [P] [US2] **`[Q14 review]`** Build `components/artifacts/artifact-proposal-card.tsx` (showing persona, action `New artifact` vs `Revise vN → vN+1`, title, summary, rendered preview or `compareArtifactVersions` diff, Approve / Decline buttons, polite live-region status) and render it in the chat message stream (PR3)
- [x] T033 [US2] _(Runs in CI now that `ARTIFACT_PROPOSALS_REVIEWED` is on.)_ Write `tests/e2e/artifacts-proposals.spec.ts` (Playwright + `AI_PROVIDER=mock`) verifying quickstart A3 and A4 (PR3)

**Checkpoint**: All persona-driven artifact writes are approval-gated with diff previews; upload, versioning, compare, and restore pass tests.

---

## Phase 5: User Story 3 — Download and Real Deletion (P1, PR2)

**Goal**: Owner can download any artifact version safely as an attachment and permanently delete an artifact with real Blob removal queued via 009's `pending_file_deletions`.

**Independent test**: Download Markdown (`includeSources=1`) and PDF versions verifying headers (`Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`); confirm hard delete of a multi-version artifact including simulated Blob failure recovery via `drainPendingFileDeletions`; verify deleting a persona queues all its artifact Blob paths (quickstart A5, A6).

### Tests first

- [x] T034 [P] [US3] Write `tests/integration/artifact-download.test.ts` checking owner gating (`401`/`404`), `version` query, `includeSources=1` appending `## Sources`, `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, no-store` (AR6, AR8) (PR2)
- [x] T035 [P] [US3] Write `tests/integration/artifact-deletion.test.ts` verifying:
  - `deleteArtifact` requires `confirm: true`;
  - all version, proposal, and export Blob paths are queued in `pending_file_deletions` inside the delete transaction and removed via `drainPendingFileDeletions`;
  - simulated Blob delete failure leaves row in `pending_file_deletions` and succeeds on next drain (AR7);
  - deleting a persona via `deletePersona()` (`lib/server/persona-delete.ts`) queues and deletes all artifact Blob paths before cascade;
  - deleting an artifact leaves any linked 007 `runs` / `research_briefs` row intact (PR2)

### Implementation

- [x] T036 [US3] Implement `GET /api/artifacts/[artifactId]/versions/[version]/download/route.ts` (`ownerOr401`, sanitized filename, optional `includeSources=1` via `buildSourcesSection`, attachment + `nosniff` + `private, no-store` headers) matching `contracts/http-routes.md` (PR2)
- [x] T037 [US3] Implement `deleteArtifact` (requiring `confirm: true`, transactional `pending_file_deletions` enqueue + `drainPendingFileDeletions`) in `lib/server/artifacts/service.ts` and `deleteArtifactAction` in `lib/server/actions/artifacts.ts` (PR2)
- [x] T038 [US3] Extend `deletePersonaRow` in `lib/server/repos/personas.ts` to collect all `artifact_versions.blob_path`, `artifact_proposals.content_blob_path`, and `artifact_notion_exports.content_blob_path` for the persona inside the delete transaction so `deletePersona()` drains them (009 D3) (PR2)
- [x] T039 [US3] Add Download button (with optional "Include Sources" toggle for Markdown) and explicit Delete confirmation dialog (`confirm: true`) to `components/artifacts/artifact-detail.tsx` (PR2)

**Checkpoint**: Download headers and real Blob deletion (artifact-level and persona-cascade) pass all tests.

---

## Phase 6: User Story 4 — Capture 007 Research Briefs, Chat Replies, and 008 Book Chapters (P2, PR4)

**Goal**: Owner can save a finished 007 research brief or a persona chat reply into Artifacts (with preserved citations and idempotent `run_id` link), and the model natively supports 008 book chapters.

**Independent test**: Complete a mock 007 research run, click "Save to Artifacts" twice (verify second click opens existing artifact without duplicating, and deleting the run afterward keeps the artifact self-contained); save a cited chat reply as an artifact; verify `book_chapter` artifact creation & versioning works in integration tests (quickstart A7).

### Tests first

- [ ] T040 [P] [US4] Write `tests/integration/artifact-research-and-chapters.test.ts` covering:
  - `saveResearchBriefAsArtifact` links `run_id`, snapshots `research_briefs.markdown` + `research_citations`, and is idempotent on repeat calls;
  - deleting the 007 run via `deleteResearchRun()` (`lib/server/runs/research/history.ts`) sets `artifacts.run_id = NULL` while leaving the artifact, version, Blob, and citations intact;
  - `saveReplyAsArtifact` snapshots chat reply + citations;
  - `type: 'book_chapter'` + `origin: 'book_chapter'` + `originRef` (`"chapter:1"`) round-trips through `createVersion` and `compareArtifactVersions` for 008 compatibility (PR4)

### Implementation

- [ ] T041 [US4] Implement `saveResearchBriefAsArtifact` and `saveReplyAsArtifact` in `lib/server/artifacts/service.ts` (PR4)
- [ ] T042 [US4] Add `saveResearchBriefAsArtifactAction` and `saveReplyAsArtifactAction` (`withOwner`) to `lib/server/actions/artifacts.ts` matching `contracts/server-actions.md` (PR4)
- [ ] T043 [P] [US4] Add "Save to Artifacts" / "Open in Artifacts" button to `components/research/run-view.tsx` (alongside `SaveToDriveDialog`) (PR4)
- [ ] T044 [P] [US4] Add "Save to Artifacts" action to persona chat reply toolbar (passing message content and resolved citations) (PR4)

**Checkpoint**: 007 brief linking, chat reply saving, and 008 `book_chapter` contract are verified.

---

## Phase 7: User Story 5 — Save an Artifact to a Connected Notion Tool Source Behind Approval (P2, PR5) **`[Q14 review]`**

**Goal**: Owner can export any Markdown/text artifact (with its `## Sources` section) to a connected Notion MCP tool source (`notion-create-pages`) behind a content-hash-bound approval confirmation, never silently modifying existing Notion pages.

**Independent test**: Connect `FAKE_MCP_NOTION=1`, open a cited artifact, click "Save to Notion", search parent pages, preview exact Markdown + `## Sources`, confirm twice concurrently, and verify fake Notion receives exactly one `notion-create-pages` call (`notion-update-page` never called) and returns the created page URL (quickstart A8).

### Tests first

- [ ] T045 [P] [US5] Write `tests/unit/notion-recognize.test.ts` testing `isNotionSource()` / `hasNotionWriteCapability()` recognition strictly by tool names (`notion-search`, `notion-fetch`, `notion-create-pages`), independent of server URL (Q12) (PR5)
- [ ] T046 [P] [US5] Add `FAKE_MCP_NOTION=1` mode to `tests/fake-mcp/server.ts` exposing `notion-search`, `notion-fetch`, and `notion-create-pages` (`readOnlyHint` / destructive metadata per `contracts/notion-tools.md`) and recording every tool call (PR5)
- [ ] T047 [P] [US5] Write `tests/integration/notion-export.test.ts` **`[Q14 review]`** testing against `FAKE_MCP_NOTION=1`:
  - `searchNotionParents` checks `enabled`, `!drifted`, `permission !== 'off'` (AR4);
  - `prepareNotionExport` stores exact body + `buildSourcesSection` + SHA-256 in Blob for text artifacts, and a Markdown summary-and-metadata page (title, type, filename, content type, size, hash, version, dates, and Sources when present — not the binary) for PDF/binary artifacts;
  - `listNotionToolSources` / `prepareNotionExport` only accept Notion tool sources attached to the artifact's persona;
  - `confirmNotionExport` claims `prepared → creating` once (concurrent double-confirm calls `notion-create-pages` exactly once, AR3);
  - SHA-256 mismatch aborts before calling Notion (AR2);
  - `notion-update-page` is never called;
  - `SignInNeededError` from 010 OAuth surfaces clean reconnect prompt without side effects (AR4) (PR5)

### Implementation

- [ ] T048 [P] [US5] Implement tool-name-based Notion recognition in `lib/server/artifacts/notion-recognize.ts` matching `contracts/notion-tools.md` (Q12) (PR5)
- [ ] T049 [US5] Implement model-free Notion MCP wrappers (`searchNotionParents`, `createNotionPage`) in `lib/server/artifacts/notion-client.ts` using `openSourceClient()` + `callToolWithTimeout()` (`maxRetries: 0`) (PR5)
- [ ] T050 [US5] **`[Q14 review]`** Implement `prepareNotionExport` and `confirmNotionExport` (and `decideNotionExportProposal` if persona-proposed Notion export is enabled) in `lib/server/artifacts/notion-export.ts`, including the PDF/binary summary-and-metadata Markdown body and persona-scoped Notion source check (PR5)
- [ ] T051 [US5] Add `listNotionSourcesForArtifactAction`, `searchNotionParentsAction`, `prepareNotionExportAction`, and `confirmNotionExportAction` (`withOwner`) to `lib/server/actions/artifacts.ts` (PR5)
- [ ] T052 [US5] Build `components/artifacts/save-to-notion-dialog.tsx` (persona-scoped source selector, `searchNotionParents` picker, preview of exact Markdown + `## Sources` or the PDF/binary summary-and-metadata page, explicit Confirm / Cancel, live-region status, created page link) and wire into `components/artifacts/artifact-detail.tsx` (PR5)
- [ ] T053 [US5] Write `tests/e2e/artifacts-notion.spec.ts` (Playwright + `FAKE_MCP_NOTION=1`) verifying quickstart A8 and A9 and accessible dialog focus/labels (PR5)

**Checkpoint**: Save to Notion works end-to-end against fake Notion MCP with at-most-once guarantee and clean drift/OAuth handling.

---

## Phase 8: Polish, Security Hardening & Validation (PR6)

**Purpose**: Threat-model registration, automatic route sweep verification, full test suite, and live Notion checks.

- [x] T054 Verify `tests/integration/route-sweep.test.ts` discovers and passes owner-session gating for `/artifacts`, `/artifacts/[artifactId]`, `lib/server/actions/artifacts.ts`, and all three `/api/artifacts/*` routes (PR2/PR6)
- [ ] T055 Add threat rows `AR1`–`AR8` from `specs/011-artifacts/plan.md` to `specs/009-security-hardening/threat-model.md` and run + log every removal check in `specs/009-security-hardening/reviews/removal-checks.md` (PR6)
- [ ] T056 Run full CI checks (`typecheck`, `lint`, `test:unit`, `test:integration`, `test:e2e`, `licence:check`) and confirm `quickstart.md` A1–A9 pass (PR6)
- [ ] T057 Execute live Notion checks `L1`–`L5` (`specs/011-artifacts/quickstart.md`) with owner's connected Notion OAuth source and record observed `notion-search` / `notion-create-pages` behavior, including the PDF summary-and-metadata page (PR6)
- [ ] T058 Confirm all synthetic test fixtures obey C-13 (zero private brand records, deploy URLs, keys, Relay/Notion registry data) and update 011 status to `implemented`/`verified` via the roadmap skill in a dedicated roadmap PR (PR6)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)** → starts immediately.
- **Phase 2 (Foundational)** → depends on Phase 1 (`lib/artifacts/types.ts`) and **blocks Phases 3–7**.
- **Phase 3 (US1)** → depends on Phase 2; delivers the MVP browse + viewer + citations experience.
- **Phase 4 (US2)** → depends on Phase 2 + US1 viewer/repo; proposal cards (T027–T033) can be delivered as PR3 after PR2.
- **Phase 5 (US3)** → depends on Phase 2 + US1 detail page; can be built alongside US2's non-proposal tasks in PR2.
- **Phase 6 (US4)** → depends on Phase 2 + US1 (`artifacts` repo + detail page).
- **Phase 7 (US5)** → depends on Phase 2 + US1 (`artifacts` repo + detail page) and 010 OAuth (`openSourceClient`).
- **Phase 8 (Polish)** → depends on Phases 3–7.

### Parallel Opportunities

- Within **Phase 1**: T002, T003, T004 can run in parallel after or alongside T001.
- Within **Phase 2**: T005 and T006 (tests) run in parallel; T009 and T010 run in parallel with T007/T008.
- Within **Phase 3**: T012 and T013 run in parallel; T016 and T017 (UI) run in parallel.
- Within **Phase 4**: T020, T021, T022 (tests) run in parallel.
- Within **Phase 5**: T034 and T035 (tests) run in parallel.
- Within **Phase 6**: T043 and T044 (007 view + chat reply buttons) run in parallel.
- Within **Phase 7**: T045, T046, T047 run in parallel; T048 runs in parallel.

### Parallel Example: Phase 2 (Foundational)

```bash
# Write tests in parallel first:
Task: "T005 Write tests/integration/artifacts-schema.test.ts"
Task: "T006 Write tests/integration/artifacts-scoping.test.ts"

# After schema (T007) lands, run helpers in parallel:
Task: "T009 Add 'artifact_upload' to lib/server/rate-limit.ts"
Task: "T010 Add Blob path helpers to lib/server/blob.ts"
```

### MVP Scope

- **MVP = Phase 1 + Phase 2 + Phase 3 (US1) + Phase 5 (US3)** (or Phase 1–5 including PR2): browse, filter, view with preserved citations, upload/version/compare/restore, safe download, and real deletion.
- **Incremental follow-ups**: PR3 (persona proposal cards, Q14), PR4 (007 brief & chat reply save + 008 hook), PR5 (Save to Notion, Q14), PR6 (AR1–AR8 hardening + live checks).
