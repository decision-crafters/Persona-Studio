# Implementation Plan: Workspace Knowledge Sources (Google Drive first)

**Branch**: `006-plan` (feature directory `specs/006-workspace-knowledge-sources`) | **Date**: 2026-11-15 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/006-workspace-knowledge-sources/spec.md`

## Summary

The owner picks Google Drive files and folders as persona knowledge, and can create new Drive documents from persona work. Everything goes through the Drive tool source the owner already connected (Google's Drive MCP server, signed in through 010). The product ships no Google key or preset (Q12).

**Technical approach**:

- **Model-free reads.** The server calls Drive's read tools directly, without the model: `list_recent_files` and `search_files` to browse, `get_file_metadata` to check, `read_file_content` to get text. It uses `openSourceClient()` and `callToolWithTimeout()` (research R1). The model never decides what gets indexed.
- **Indexing reuses 001.** Drive text is stored as a version file and indexed through 001's pipeline unchanged, as a new source kind `drive`. Drive identity, selections, pending additions, checks and document creations live in new `drive_*` tables (data-model.md).
- **Change checks run in 012's existing tick:**
  - change detection compares `modifiedTime`;
  - every claim has a lease;
  - each check gets a 60-second budget with a resume cursor;
  - a sign-in problem or drift **pauses** the check and never removes a source.

  "Check now" runs the same engine (research R3, R4; contracts/check-engine.md).

- **Citations** gain an "Open in Google Drive" link, joined from `drive_files` (research R6).
- **Document creation** has one record and one at-most-once claim for both paths: the owner's "Save to Drive" and the persona's `propose_drive_document` card.
  - The content, with its Sources section, is built and hashed on the server before approval.
  - `create_file` is called once and never retried.
  - Text becomes a Google Doc, and Markdown tables a Google Sheet once verified. Slides and PDFs are follow-ups (research R8).

**Delivery gates**:

- PR3 (pending additions) and PR6 (`propose_drive_document`) change approval behaviour, so they need the owner's recorded GitHub review (Q14).
- The live checks L1–L11 settle the facts research marks as unverified.

## Technical Context

**Language/Version**: TypeScript 5.7 (strict), Node.js 24 on Vercel (22+ locally); ESM.

**Primary Dependencies**:

- **No new dependencies.** Reused:
  - `@ai-sdk/mcp` through `lib/server/mcp/client.ts` and `lib/server/mcp/oauth/sign-in.ts` (`openSourceClient`);
  - `drizzle-orm`, `zod` 4, `@vercel/blob`;
  - 001's ingestion modules (`ingestion/ingest.ts`, `repos/knowledge.ts`), `ai/retrieval.ts` and `ai/citations.ts`;
  - 012's tick (`schedules/tick.ts`).

**Storage**:

- **Neon Postgres via Drizzle:**
  - one enum value (`knowledge_source_kind` + `drive`);
  - a rate-action CHECK change (`drive_check`);
  - 7 new enums and 7 new tables (data-model.md).
- **Private Blob store:** Drive text versions use 001's snapshot paths and a `drive/{ownerId}/{personaId}/{sourceId}/v{n}.txt` version file. Document content goes to `drive-docs/{ownerId}/{creationId}.md`.

**Testing**:

- **Fake Drive server:** `tests/fake-mcp/server.ts` gets a `drive` option exposing Google's eight tools and shapes, plus switches for changes, trash, lost access and errors.
- **Vitest unit and integration** (PGlite).
- **Playwright:** a fourth fake MCP server on port 4113 in Drive mode, plus axe.
- **Live:** the owner's checks L1–L11 against Google's server.

**Target Platform**: Vercel (Fluid compute, Node runtime) and any Node 24 host; the check rides 012's tick (Hobby-plan compatible).

**Project Type**: The existing single Next.js App Router web application.

**Performance Goals**:

- A typical document (≤ 50 pages) is added and answerable within 5 minutes (SC-001), and "Check now" reflects a change within 5 minutes (SC-003).
- Browsing returns a page of files within 3 s.
- Save to Drive completes within 1 minute end to end (SC-009).

**Constraints**:

- The indexing path calls only read tools (SC-005).
- Every Drive file and document creation traces to an owner confirmation (SC-002, SC-008).
- A sign-in problem, drift or limit never removes a source (SC-004).
- No new secret or deployment variable (Constitution II).
- Drive tools are recognized by their names, not by URL (Q12).
- Each tick does bounded work, sharing the tick's 300 s with scheduled runs.

**Scale/Scope**:

- Up to 200 Drive sources per persona (001's limit) and 200 supported files per folder selection.
- A daily check per persona.
- No new pages. The Knowledge tab gains Drive panels, the source panel a link, replies and briefs a "Save to Drive" action, and chat a proposal card.

No `NEEDS CLARIFICATION` remains. The facts research marks as unverified are live checks, not plan unknowns: trash detection for single files (L6), Markdown and CSV conversion (L8, L9), and the endpoint path (L1).

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

Constitution v1.0.0 (`.specify/memory/constitution.md`).

| Gate   | Principle                               | What this plan does                                                                                                                                                                                                                                                                         | Pre-research | Post-design |
| ------ | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ----------- |
| G-I    | I. Independent open-source governance   | Generic Drive support in the public engine. It works with any owner's Drive tool source and their own OAuth app; nothing depends on a private service. The core works fully without Drive                                                                                                   | PASS         | PASS        |
| G-II   | II. Solo-user-first, optional add-ons   | Drive is optional: no new secret, and the one-click deploy is unchanged. A solo owner adds Drive through the existing Tools tab                                                                                                                                                             | PASS         | PASS        |
| G-III  | III. Grounded by default                | Drive passages are cited like any source, with version and a link back. Older citations keep their passage after changes and removals (001). Created documents carry a Sources section                                                                                                      | PASS         | PASS        |
| G-IV   | IV. User approves every lasting change  | Every Drive source traces to the owner's confirmation; new folder files wait as pending additions (FR-010). Every document creation needs an individual approval, is bound to the content shown, runs at most once, and only creates new files. No bulk creation. Q14 review on PR3 and PR6 | PASS         | PASS        |
| G-V    | V. Privacy boundary                     | Drive credentials stay the tool source's encrypted credentials; no new secret column. Drive text lives in the owner's private Blob and is owner-scoped per persona. Test fixtures are synthetic. The owner's account and app are configuration, never committed (C-13; private copy, R13)   | PASS         | PASS        |
| G-VI   | VI. Provider-agnostic models            | No model change; indexing doesn't use the model at all. Drive is a vendor-specific service by nature. It is optional and degrades cleanly: personas work without it                                                                                                                         | PASS         | PASS        |
| G-VII  | VII. Serverless-friendly, durable state | State is in Postgres and Blob. Checks are claimed with leases, budgeted and resumable inside the existing tick. Creation claims make retries safe                                                                                                                                           | PASS         | PASS        |
| G-VIII | VIII. Accessible by default             | Picker, pending list, removed rows, "Check now" and the save dialog are keyboard-operable and labelled. Status changes go to a polite live region. Axe runs on the Knowledge tab and the save dialog in e2e                                                                                 | PASS         | PASS        |
| G-IX   | IX. Tested behavior at trust boundaries | Tests cover: confirmation and pending claims; pause-not-remove on sign-in, drift and limits; the read-only indexing path; one file per approval; content binding; no retry; owner and persona isolation; planted instructions. Threat rows DR1–DR10, each with a removal check              | PASS         | PASS        |

**Result**: all gates pass. Two design choices are recorded under Complexity Tracking. Re-checked after Phase 1 (data-model.md, contracts/) with no change.

## Project Structure

### Documentation (this feature)

```text
specs/006-workspace-knowledge-sources/
├── spec.md
├── plan.md              # this file
├── research.md          # Phase 0 (R1–R10)
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1 (live L1–L11, fake D1–D8)
├── contracts/           # Phase 1
│   ├── README.md
│   ├── server-actions.md
│   ├── drive-tools.md
│   ├── check-engine.md
│   └── drive-types.ts
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks (not created by /speckit-plan)
```

### Source Code (repository root)

```text
lib/
├── drive/types.ts                       # = contracts/drive-types.ts
└── server/
    ├── drive/
    │   ├── client.ts                    # model-free Drive tool calls (contracts/drive-tools.md)
    │   ├── recognize.ts                 # which tool sources are Drive (by tool names)
    │   ├── types.ts                     # supported MIME types, skip reasons
    │   ├── index-file.ts                # read_file_content → Blob → source + version
    │   ├── selections.ts                # add files and folders, memberships, pending additions
    │   ├── check.ts                     # runDriveCheck (contracts/check-engine.md)
    │   ├── documents.ts                 # prepare, confirm, proposals, Sources section, CSV
    │   └── propose-tool.ts              # built-in propose_drive_document (Q14)
    ├── repos/drive.ts                   # owner-scoped queries for drive_* tables
    ├── actions/drive.ts                 # contracts/server-actions.md
    ├── schedules/tick.ts                # + step 6: Drive checks
    ├── ingestion/ingest.ts              # + parseSource 'drive' (text from blob)
    ├── repos/citations.ts               # + sourceLink join for Drive
    ├── rate-limit.ts                    # + drive_check
    └── db/schema.ts                     # + enum value, enums, drive_* tables
drizzle/NNNN_drive_kind.sql              # enum value (own statement)
drizzle/NNNN_drive_tables.sql            # tables, enums, rate-action CHECK
components/
├── knowledge-panel.tsx                  # + Add from Google Drive, pending, removed, Check now, auto-check
├── drive/
│   ├── drive-picker-dialog.tsx
│   ├── drive-pending-list.tsx
│   ├── save-to-drive-dialog.tsx
│   └── drive-proposal-card.tsx
├── persona-context-panel.tsx            # + Open in Google Drive
└── chat/message-item.tsx                # + Save to Drive on a reply
docs/connecting-mcp-servers.md           # Drive row → tested; indexing and saving sections
tests/
├── fake-mcp/server.ts                   # + drive option (8 tools, shapes, switches)
├── unit/drive-*.test.ts
├── integration/drive-*.test.ts
└── e2e/drive.spec.ts                    # D1–D8 + axe
```

**Structure Decision**: Same single Next.js project and conventions as 001 (`lib/server/` services taking `(db, ownerId, input)`, thin actions in `lib/server/actions/` wrapped in `withOwner`, repos owner-scoped). Drive code lives in `lib/server/drive/`. A later Notion source sits beside it and shares the selection, pending and check patterns.

### Delivery order (for `/speckit-tasks`)

1. **PR1 Foundation:** the fake Drive server, schema and migrations, repos with owner-scoping tests, `drive/client.ts` and recognition.
2. **PR2 US1 Add files (P1):** browse, add, index, citations with the link; Knowledge-tab picker; e2e D1–D3.
3. **PR3 US3 Folders and pending additions (P2, Q14):** preview, folder add, memberships, pending confirm and decline.
4. **PR4 US2 Keep in step (P1):** check engine, tick step, Check now, auto-check, removed rows; e2e D4–D6.
5. **PR5 US5 Save to Drive (P2):** prepare and confirm, the Sources section, the save dialog on replies, briefs and owner text; e2e D7.
6. **PR6 US5 persona proposals (P2, Q14):** `propose_drive_document` and its card.
7. **PR7 Polish:** threat rows DR1–DR10 with removal checks, docs, the live checks L1–L11 (US4), roadmap update and debrief.

US2 depends on US1. US3 depends on US1, and its removal rules land with US2. US5 depends only on Foundation.

## Complexity Tracking

| Choice                                                                                         | Why needed                                                                                                                                 | Simpler alternative rejected because                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A model-free server path that calls MCP tools directly (new; today only the model calls tools) | Indexing and checks must be deterministic and bound to the owner's confirmation; the model must never choose what enters knowledge         | Model-driven indexing is non-deterministic and costs model calls. A direct Drive REST integration adds a second credential path and a preset (against Q12)                                  |
| The restricted `drive.readonly` scope in the owner's own OAuth app                             | `drive.file` can read only files the app created or the user picked with Google's Picker, which would rule out folders and arbitrary files | Google Picker needs a Google API key and client-side Google code in the product (a preset). The owner's own app in Testing or internal mode needs no public verification; the guide says so |
