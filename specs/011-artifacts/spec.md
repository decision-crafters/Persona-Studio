# Feature Specification: Artifacts

**Feature Branch**: `011-artifacts`

**Created**: 2026-11-21

**Status**: Draft

**Input**: User description: "An Artifacts page where personas save the outputs they generate — Markdown, PDF, files produced by write tools, research reports (007) and book chapters (008) — listed by persona and type. An owner can find, open, download and delete everything a persona produced, see the sources and citations behind each item, compare its versions, approve artifact writes behind an approval card (C-11, R11), and save an artifact (a research brief, a book chapter) to a connected Notion tool source behind the approval card (C-11)."

## Context

In Persona Studio, personas already produce grounded replies (001), cited research briefs (007), and planned book chapters (008), and can create Google Drive documents from replies and briefs (006). Today those outputs are scattered across individual conversations, research run pages, and future book screens with no shared home, no version comparison for persona outputs, and no way to save an artifact to a connected Notion workspace.

Artifacts (011) gives the owner one library of everything their personas produced:

- **One place to browse and inspect**: an Artifacts page grouped or filtered by persona and artifact type (Markdown, PDF, files produced by write tools, 007 research briefs, and 008 book chapters).
- **Grounded with evidence**: opening any artifact shows its content alongside the sources and citations behind it, preserving captured passages even if the original knowledge source or run changes.
- **Versioned and reversible**: every change creates a new immutable version rather than silently overwriting prior work, so the owner can inspect history, compare any two versions, download any version, or restore an earlier version.
- **User-approved writes (Constitution IV, C-11, R11)**: saving or changing an artifact through a tool—and saving an artifact out to a connected Notion tool source—happens only behind an explicit per-call approval card.
- **Real deletion (009)**: deleting an artifact permanently removes it and all of its stored files.

## Clarifications & Open Questions

### Decisions Carried from Roadmap and Constitution (2026-11-21)

- **Q: Does 007 depend on 011?** → **No.** 007 (verified) already stores research briefs and citations and leaves an artifact hook by `run_id`. 011 links finished briefs by `run_id` without modifying 007's core research flow (owner decision, 2026-11-15).
- **Q: How does 008 (book writing) interact with 011?** → **008 stores chapters as artifacts.** 011 defines a storage and versioning model that both 007 research briefs and 008 book chapters can store into without requiring 008 to exist first.
- **Q: How are Notion tool sources recognized?** → **By the capabilities/tools the connected source exposes, never by hard-coded service URLs or presets** (roadmap Q12).
- **Q: Are sharing and publishing in scope?** → **No.** Sharing with other people belongs to 005, and public publishing is out of scope.
- **Q: What about synthetic examples?** → **All sample artifacts, fixtures, and documentation examples must be synthetic and generic** (roadmap C-13).

### Genuine Open Questions Needing Owner Confirmation

1. **In-place editing vs. version-creating edits** _(marked "to be defined when specced" in roadmap 011)_ — [NEEDS CLARIFICATION: Can the owner edit a Markdown or plain-text artifact directly in the Artifacts viewer to save a new immutable version (vN+1), or are new versions created only through persona proposals, file uploads, and linked features (008)?]
   - _Option A (recommended default)_: Allow the owner to edit Markdown/text or upload a replacement file from the Artifacts detail screen, always creating a new immutable version (`vN+1`) and never mutating an existing version in place.
   - _Option B_: Read-only in the Artifacts screen; new versions come only from persona proposals (approved via card), uploaded replacement files, or 008 chapter revisions.

2. **When files produced by external write tools become artifacts** — [NEEDS CLARIFICATION: When a persona uses an approved write tool, which outputs should become artifacts: (A) only Persona Studio's dedicated artifact-creation/revision tool plus explicit owner "Save to Artifacts" actions on replies, uploads, briefs, and tool outputs, or (B) also automatically capturing files returned by external MCP write tools after the owner approves the tool call?]
   - _Option A (recommended default)_: Dedicated artifact write/proposal tool (behind an approval card) + owner-initiated saves from chat replies, tool outputs, research briefs, uploads, and 008 chapters. External MCP write tools stay generic unless the owner explicitly saves their output as an artifact.
   - _Option B_: Also auto-register recognized file attachments/documents returned by external MCP write tools whenever their approval card is approved.

3. **Save to Notion scope for non-Markdown artifacts & workspace scoping** — [NEEDS CLARIFICATION: When saving an artifact to a connected Notion tool source: (1) for binary/PDF artifacts that cannot be represented directly as Notion page Markdown, should Save to Notion be unavailable (with a clear explanation) or create a summary/metadata page with a note; and (2) can the owner pick any connected Notion tool source in the workspace, or only a Notion tool source attached to that artifact's persona?]
   - _Option A (recommended default)_: Save to Notion supports text-based artifacts (`markdown`, `research_brief`, `book_chapter`, and UTF-8 text write-tool outputs); binary/PDF artifacts are clearly marked unsupported for direct Notion page creation in v1. Tool sources are scoped to the artifact's persona (matching 006 Save to Drive), or selectable from any connected Notion tool source owned by the user if the owner prefers workspace-level reuse.

4. **Future coordination with Spec 013 (Sandboxed Skills — roadmap PR #164, unmerged, Q19)** _(recorded for visibility; 011 does not depend on 013)_:
   - Roadmap PR #164 (unmerged) asks in Q19 whether sandboxed skill runs in 013 should save their output files (such as rendered frames, images, converted documents, or data files) as 011 artifacts.
   - 011's data model is designed with generic file metadata (content type, byte size, hash, extensible origin) so 013 can store sandbox outputs into 011 later without changing 011's core tables, and without creating any dependency from 011 on 013.

5. **007 research run deletion vs. linked artifact** _(recorded for confirmation)_:
   - When an owner deletes a 007 research run whose brief was saved/linked as an artifact, should the artifact keep a self-contained snapshot of the brief and its citations (detaching its `run_id` link while keeping captured evidence, matching 008's deleted-research behavior), or should deleting the run also delete the artifact? (Default in spec: preserve the artifact with its captured brief snapshot and citations, marking the source run as removed.)

6. **PDF generation vs. PDF storage** _(recorded for confirmation)_:
   - Storing, previewing, and downloading existing PDF artifacts (uploaded or generated by a tool) requires no new PDF generation library. Generating a new PDF from Markdown on download would require adding a server-side PDF rendering dependency (subject to owner approval). Default in spec: store, preview/metadata-inspect, and download PDF artifacts as-is; Markdown-to-PDF conversion is deferred unless requested.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Browse and open persona artifacts with their sources (Priority: P1)

The owner opens the Artifacts page from the studio workspace, sees all artifacts produced across their personas, filters or groups them by persona and by type (Markdown, PDF, files from write tools, research briefs, book chapters), and opens an artifact to read its content and inspect every source and citation behind it.

**Why this priority**: Finding and inspecting persona outputs—with verifiable grounding—is the core purpose of an Artifacts library.

**Independent Test**: Seed or create artifacts of multiple types across two personas, open the Artifacts page, filter by persona and by type, open a cited Markdown artifact, and verify the content renders and every citation opens its captured passage.

**Acceptance Scenarios**:

1. **Given** artifacts exist across two personas and multiple types (Markdown, PDF, write-tool file, research brief), **When** the owner opens the Artifacts page, **Then** all owned artifacts are listed with title, persona badge (name and accent paired, never color alone), type label, latest version number, and updated timestamp, and the owner can filter or group by persona and by type.
2. **Given** an artifact with citations, **When** the owner opens the artifact detail view by its stable URL, **Then** they see the rendered content (or file preview/metadata for binary files) and a Sources & Citations panel listing each cited passage or tool output, and opening a citation highlights the captured passage even if the original knowledge source was later edited or removed.
3. **Given** an artifact has no citations (for example, an ungrounded note or raw uploaded file), **When** the owner opens it, **Then** the Sources panel clearly states that no sources or citations are attached rather than fabricating any.
4. **Given** the owner has not created any artifacts yet, **When** they visit the Artifacts page, **Then** they see a clear empty state explaining how artifacts are created (saving replies, linking research briefs, persona artifact proposals behind approval, or uploading a file).

---

### User Story 2 - Create, approve, version, compare, and restore artifacts (Priority: P1)

A persona proposes creating or revising an artifact through a tool during conversation, or the owner saves a reply, uploads a file, or adds a new version. Every persona-initiated artifact write waits behind an explicit approval card. Approved changes create immutable versions (`v1`, `v2`, ...), and the owner can view version history, compare any two versions, and restore an earlier version as a new version.

**Why this priority**: Approval gating (Constitution IV, C-11) and non-destructive version history are mandatory trust boundaries before personas can write artifacts.

**Independent Test**: Have a persona invoke the artifact proposal tool for a new artifact and then a revision; verify nothing is persisted until the approval card is approved, verify revisions show a diff before approval, compare `v1` and `v2`, and restore `v1` to create `v3`.

**Acceptance Scenarios**:

1. **Given** a persona calls the artifact-write tool in chat to create a new artifact, **When** the tool call is streamed, **Then** an approval card appears naming the persona, the proposed title, the artifact type, the full proposed content, and any citations; no saved artifact exists until the owner explicitly approves the card.
2. **Given** a pending artifact proposal card, **When** the owner declines it, **Then** the proposal is marked declined and no artifact or version is created; **When** the owner approves it, **Then** the artifact and `v1` are created once and survive page reload.
3. **Given** an existing artifact and a persona proposal to revise it, **When** the approval card is shown, **Then** the owner sees a before/after comparison against the current version before approving; approving creates `v(N+1)` while preserving all prior versions unchanged.
4. **Given** an artifact with two or more versions, **When** the owner opens Version History and selects any two versions to compare, **Then** text/Markdown artifacts display a clear diff of added and removed lines/blocks (and binary artifacts display metadata differences: filename, content type, size, hash, and timestamp).
5. **Given** an artifact at `v2`, **When** the owner chooses to restore `v1`, **Then** a new version `v3` is created with `v1`'s content and citations (and `v1` and `v2` remain intact in history).
6. **Given** the owner wants to add a new version themselves, **When** they upload a replacement file (or submit a new text/Markdown version per Clarification 1), **Then** a new immutable version is appended without modifying prior versions.

---

### User Story 3 - Download and permanently delete artifacts (Priority: P1)

The owner downloads any version of an artifact to their computer, and can permanently delete an artifact they no longer want, removing both its database records and all stored version files.

**Why this priority**: Data portability (download) and real deletion (009 compliance) complete the core lifecycle of user-owned artifacts.

**Independent Test**: Download a Markdown artifact and a PDF artifact and verify content and headers; then delete an artifact with multiple versions after confirming, and verify it disappears from the list, its detail URL returns not found, and all version files are queued/removed from storage.

**Acceptance Scenarios**:

1. **Given** a Markdown, text, or PDF artifact version, **When** the owner clicks Download, **Then** the browser downloads the file with its safe filename, correct content type, and attachment headers (and for cited Markdown artifacts, an option to include the Sources section).
2. **Given** an owner clicks Delete on an artifact, **When** they do not confirm, **Then** nothing is deleted.
3. **Given** the owner confirms permanent deletion of an artifact with multiple versions, **When** deletion runs, **Then** the artifact, all of its version records, and its artifact citations are permanently deleted, and every version's stored file is deleted (or queued for guaranteed retry if storage is temporarily unreachable, matching 009).
4. **Given** an artifact linked to a 007 research run or a persona reply, **When** the artifact is deleted, **Then** the underlying research run, conversation messages, and persona knowledge sources are NOT deleted.
5. **Given** the owner deletes a persona, **When** the persona is permanently deleted, **Then** all of that persona's artifacts and version files are permanently removed with it.

---

### User Story 4 - Link 007 research briefs and support 008 book chapters (Priority: P2)

The owner can promote or open a finished 007 research brief in Artifacts (linked by `run_id` with its verified citations intact), and the artifact data model supports storing 008 book chapters (with chapter versions and citations) and future tool/sandbox file outputs without rewriting the schema.

**Why this priority**: Connects 007's already-implemented brief hook (`run_id`) to Artifacts and unlocks 008 book chapter storage without blocking core P1 browsing/versioning/deletion.

**Independent Test**: Complete a 007 research run, save/link its brief into Artifacts (or open it from the brief screen), verify the artifact links back to the research run and resolves all brief citations, and verify the artifact model accepts a synthetic book-chapter version with citations.

**Acceptance Scenarios**:

1. **Given** a completed or stopped 007 research run with a grounded brief, **When** the owner clicks "Save to Artifacts" on the research brief (or opens it in Artifacts), **Then** an artifact of type `research_brief` is created (or opened if already linked for that `run_id`), displaying the question, brief body, and all verified `research_citations` without copying or duplicating external knowledge sources.
2. **Given** an existing `research_brief` artifact linked to a `run_id`, **When** the owner deletes that research run later, **Then** the artifact preserves a self-contained snapshot of the brief and its citations (marking the original run as removed) rather than breaking citations [open question #5 confirms this behavior].
3. **Given** the artifact data model, **When** 008 book writing stores an accepted chapter draft or revision, **Then** the chapter maps to an artifact of type `book_chapter` with immutable versions, origin metadata, and citations, without requiring schema changes to 011's core tables.

---

### User Story 5 - Save an artifact to a connected Notion tool source behind an approval card (Priority: P2)

From an artifact detail page (such as a research brief, book chapter, or Markdown artifact), the owner chooses "Save to Notion", selects a connected Notion tool source and destination (or private page), reviews a preview of the exact title, destination, and content including its Sources section, and confirms behind an approval card to create one new Notion page.

**Why this priority**: Explicitly requested by the owner (2026-11-19) to deliver Notion export for research briefs, book chapters, and persona artifacts under C-11 governance, complementing 006's Save to Drive.

**Independent Test**: Connect a Notion tool source (using a fake Notion MCP server in automated tests), open a cited research brief or Markdown artifact, click "Save to Notion", search/select a parent page, verify the preview shows the exact title and content with Sources, confirm once, and verify exactly one create-page tool call executes and the resulting Notion page link is saved on the artifact.

**Acceptance Scenarios**:

1. **Given** the persona (or workspace, per Clarification 3) has no connected Notion tool source or its Notion write tool is disabled/drifted, **When** the owner chooses "Save to Notion", **Then** the dialog clearly explains what needs to be connected or enabled in the Tools tab (with a link to the guide) without silently failing.
2. **Given** a connected Notion tool source with its create-page tool enabled at Needs approval, **When** the owner clicks "Save to Notion" on a Markdown, research brief, or book chapter artifact, **Then** they can search/pick a parent page (or leave no parent for a top-level/private draft page if supported), and see a preview of the exact title, destination, and full Markdown content with its Sources section before any write occurs.
3. **Given** the owner confirms "Save to Notion", **When** the request runs, **Then** the server verifies the stored content hash matches what was previewed, claims the export at-most-once, calls the Notion create-page tool once (never updating or overwriting existing Notion pages, and never auto-retrying on failure), and displays the created Notion page URL on the artifact.
4. **Given** the owner clicks confirm twice concurrently or refreshes mid-request, **When** the export is already claimed or completed, **Then** no duplicate Notion page is created.
5. **Given** a Notion connection has expired or a Notion tool has drifted since discovery, **When** the owner attempts "Save to Notion", **Then** the export is refused before calling Notion and instructs the owner to reconnect or review tool changes in the Tools tab.
6. **Given** a persona suggests saving an artifact to Notion in chat, **When** the proposal is presented, **Then** it appears as an approval card that never writes to Notion until the owner approves the card and confirms the destination and content.

### Edge Cases

- **Concurrent approvals or duplicate tool calls**: Two simultaneous clicks on "Approve" on an artifact proposal or "Confirm" on Save to Notion must create at most one artifact version or one Notion page; the second request receives a conflict response.
- **Unannotated or disabled write tools**: If a persona has an external write tool set to Off or Drifted, the persona cannot see or invoke it; artifact proposal tools cannot bypass C-11 approval cards.
- **Oversized or disallowed uploads**: Uploading an artifact larger than the workspace file-size limit or with an unsupported/spoofed type (beyond allowed Markdown, plain text, PDF, or approved write-tool output constraints) is rejected cleanly with clear messages, validating file bytes as well as declared type/extension.
- **Per-owner isolation**: Every artifact, version, citation, proposal, and Notion export is strictly scoped to `owner_id`; another user or unauthenticated caller cannot list, open, compare, download, delete, or export any artifact.
- **Deleted knowledge source referenced by artifact citation**: The artifact's captured citation passage and context remain readable and highlighted, marked as `removed` (matching 001 citations).
- **Large artifacts or version diffs**: Diffing very large text files or comparing two binary files (such as PDFs) degrades gracefully—showing a clear size/hash/metadata comparison for binary files and bounding diff computation for oversized text.
- **Storage deletion failure**: If object storage is temporarily unreachable when an artifact is deleted, the database deletion succeeds and the file paths remain queued for automatic retry on subsequent deletion drains so no file is permanently orphaned.
- **Planted prompt-injection text inside knowledge or web pages**: Malicious instructions in ingested documents or web pages cannot trigger silent artifact creation, overwrite existing artifacts, or trigger silent Notion page creation; every write requires an explicit owner approval card showing exact arguments and content.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001 (Artifacts listing and filtering)**: The system MUST provide an Artifacts page listing all owned artifacts, filterable and groupable by persona and by artifact type (`markdown`, `pdf`, `write_tool_file`, `research_brief`, `book_chapter`). Each entry MUST pair any persona accent color with the persona's name or avatar (never color alone, Constitution VIII).
- **FR-002 (Deep-linkable URLs)**: The Artifacts list and each artifact detail screen MUST have stable, deep-linkable URLs that survive reloads.
- **FR-003 (Artifact viewing)**: Opening an artifact MUST render Markdown and plain-text artifacts safely (preventing script injection), provide PDF preview/metadata and download for PDF artifacts, and display file metadata and safe preview/download for other write-tool files.
- **FR-004 (Sources and citations)**: Every artifact created from grounded persona work (replies, proposals, research briefs, book chapters) MUST store or link its citations with captured passages and context so citations remain inspectable and highlighted even if the original knowledge source or run is later modified or deleted (Constitution III, C-01).
- **FR-005 (Immutable version history)**: Every artifact MUST maintain an ordered, immutable version history (`v1`, `v2`, ...). Each version MUST record its version number, creation timestamp, origin (`persona_proposal`, `owner_upload`, `owner_save`, `research_brief`, `book_chapter`, `write_tool`, `restore`, `owner_edit` if enabled), optional change summary, content hash, and byte size.
- **FR-006 (Compare and restore versions)**: The owner MUST be able to compare any two versions of an artifact (line/block diff for text/Markdown; metadata and hash comparison for binary files) and restore any earlier version, which MUST create a new immutable version (`vN+1`) rather than deleting or overwriting intermediate history.
- **FR-007 (Approval gating for persona writes — C-11, R11)**: Saving a new artifact or proposing a new version of an existing artifact through a persona tool MUST be treated as a write gated behind an explicit per-call approval card (no automatic approval, no bulk accept). The card MUST identify the requesting persona, the target artifact (or new title and type), and the proposed content (plus a diff against the current version when revising an existing artifact).
- **FR-008 (Owner creation and edits)**: The owner MUST be able to save a persona chat reply, a 007 research brief, or an uploaded Markdown/text/PDF file as an artifact, and add a new version via file upload. [NEEDS CLARIFICATION: Whether direct in-browser text editing to create a new version `vN+1` is included in v1 per Clarification 1; in-place mutation of an existing version `vN` is never allowed.]
- **FR-009 (Write-tool artifact capture)**: [NEEDS CLARIFICATION: Per Clarification 2, whether only dedicated artifact-write/proposal tools and explicit owner "Save to Artifacts" actions create artifacts, or whether external MCP write-tool file outputs are also captured automatically upon approval.]
- **FR-010 (Safe download)**: The owner MUST be able to download any version of an artifact with `Content-Disposition: attachment`, sanitized filename, `X-Content-Type-Options: nosniff`, and private cache headers. For cited text/Markdown artifacts, the owner MUST be able to download with the Sources section included.
- **FR-011 (Real deletion — 009)**: Deleting an artifact MUST require explicit confirmation and MUST permanently remove the artifact record, all its version records, its artifact citations, and all associated files from object storage (queuing failed storage deletes for retry so no file is orphaned). Deleting an artifact MUST NOT delete linked 007 research runs, conversations, or knowledge sources. Deleting a persona MUST also remove all of its artifacts and queue all their version files for deletion.
- **FR-012 (007 research brief hook)**: 011 MUST support linking a finished 007 research brief by `run_id` into `research_brief` artifacts, displaying the brief text and its verified `research_citations`, without altering 007's core research tables or breaking existing 007 functionality.
- **FR-013 (008 book chapter & 013 extensibility)**: The artifact and version data model MUST allow 008 book chapters to store accepted chapter versions and citations directly into artifacts, and MUST store generic file metadata (`mime_type`, `byte_size`, `sha256`, `origin_kind`) so future features (such as 013 sandboxed skill outputs, Q19) can store files as artifacts without requiring 011 to depend on 008 or 013.
- **FR-014 (Save to Notion behind approval card — C-11)**: The owner MUST be able to save a supported artifact (including a 007 research brief or 008 book chapter) to a connected Notion tool source. Notion tool sources MUST be recognized by their exposed tool names rather than hard-coded URLs (Q12). Before any write executes, the owner MUST see a preview of the exact title, destination, and content (with Sources) and explicitly confirm/approve; the server MUST bind execution to the previewed content hash, execute at-most-once (creating a new Notion page only, never updating or overwriting existing pages, with zero automatic retries), and record the created Notion page link. [NEEDS CLARIFICATION: Per Clarification 3, behavior for PDF/binary artifacts and persona-scoped vs. workspace-scoped Notion tool source selection.]
- **FR-015 (Owner scoping and access control)**: Every artifact, version, citation, proposal, and Notion export MUST belong to one `owner_id` (C-03) and every read, download, mutation, and delete MUST verify ownership and active owner session before returning or changing any data.
- **FR-016 (Rate limiting and size bounds)**: Artifact uploads, proposals, and Notion exports MUST enforce per-owner rate limits and file size / count bounds consistent with existing 009 upload and tool-execution protections.
- **FR-017 (Accessibility)**: The Artifacts list, artifact viewer, version comparison, approval cards, and Save to Notion dialog MUST meet WCAG 2.2 AA: full keyboard operability, visible focus, polite live regions for status/approval changes, no information conveyed by color alone, and responsive layout from 360px mobile to desktop.
- **FR-018 (Public/private boundary — C-13)**: All fixtures, tests, and documentation for 011 MUST use synthetic, generic data only and MUST NOT contain private brand records, deployment URLs, credentials, or external workspace content.

### Key Entities

- **Artifact**: A durable output produced for or by a persona. Attributes: unique id, `owner_id`, `persona_id` (nullable only if a persona-less system artifact is ever permitted, otherwise required), title, artifact type (`markdown`, `pdf`, `write_tool_file`, `research_brief`, `book_chapter`), current version number, optional link to originating `run_id` (007), optional origin reference (message, tool call, or future book chapter), created/updated timestamps.
- **Artifact Version**: An immutable snapshot of an artifact at version `N`. Attributes: unique id, `artifact_id`, `owner_id`, version number (`1, 2, ...`), origin, optional change summary/note, content type (`mime_type`), original filename, stored file reference, byte size, `sha256` content hash, model identifier (if persona-generated), created timestamp.
- **Artifact Citation**: A captured source reference attached to an artifact version (or resolved via a linked 007 `run_id`). Attributes: marker label (`n`), kind (`passage` or `tool_result`), source title, source kind, source link/URL, location, verbatim passage, surrounding context, optional references to original knowledge source / chunk / tool call (nullable on delete so snapshots survive).
- **Artifact Proposal**: A pending, approved, or declined persona request (from chat or a run) to create a new artifact or add a new version to an existing artifact. Bound to exact content hash and awaiting explicit owner decision.
- **Artifact Notion Export**: A record of one owner-initiated or persona-proposed Save to Notion operation. Attributes: target artifact and version, connected tool source, destination parent reference (optional), title, `content_hash`, status (`proposed`, `prepared`, `creating`, `created`, `failed`, `declined`), approved timestamp, created Notion page ID and URL, and sanitized error message if failed.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001 (Discovery & filtering)**: An owner can locate any artifact across personas and types on the Artifacts page using persona and type filters in under 10 seconds, and open any artifact by its direct URL with full content and citations rendered in under 1 second (excluding large binary downloads).
- **SC-002 (Zero unapproved writes)**: 100% of persona-initiated artifact creations, revisions, and Save to Notion exports require explicit owner approval before any durable artifact version or external Notion page is created; concurrent or repeated approvals of the same proposal/export produce at most one version or page.
- **SC-003 (Citation preservation)**: 100% of citations attached to an artifact continue to display their captured passage and source attribution after page reloads and after the originating knowledge source or research run is modified or removed.
- **SC-004 (Lossless versioning & comparison)**: 100% of version additions, restores, and revisions preserve all previous versions untouched, and owners can view an accurate diff between any two versions of a text/Markdown artifact.
- **SC-005 (Complete deletion)**: 100% of confirmed artifact deletions (and persona deletions) remove all database metadata and remove or queue 100% of associated version files from object storage, while leaving unrelated research runs, conversations, and knowledge sources intact.
- **SC-006 (Trust-boundary & accessibility verification)**: Automated unit, integration, and end-to-end tests verify owner isolation, approval gating, content-hash binding, at-most-once Notion page creation, upload/size validation, real file deletion, and zero critical accessibility violations on all new Artifacts screens.

## Assumptions

- Persona Studio remains single-owner per deployment in Phase 1 (`owner_id` on every table, C-03), so multi-user sharing (005) is out of scope.
- Existing 001 private object storage, 009 `pending_file_deletions` retry drain, 010 OAuth sign-in for connected MCP servers (such as Notion), and 007 `runs` / `research_briefs` / `research_citations` tables are already in place on `main`.
- Notion workspaces vary in structure (teamspaces, databases, private pages), and Notion MCP's `notion-create-pages` accepts Markdown content; rich Notion-specific block widgets or database property schemas beyond page title and parent selection are not required in v1 unless added later.
