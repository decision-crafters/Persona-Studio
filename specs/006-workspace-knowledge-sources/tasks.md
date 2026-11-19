---
description: "Tasks for 006 workspace knowledge sources (Google Drive first)"
---

# Tasks: Workspace Knowledge Sources (Google Drive first)

**Input**: design documents from `specs/006-workspace-knowledge-sources/`:

- spec.md (US1–US5, FR-001–FR-025, SC-001–SC-009), plan.md, research.md (R1–R10), data-model.md;
- contracts/server-actions.md, contracts/drive-tools.md, contracts/check-engine.md, contracts/drive-types.ts;
- quickstart.md (live L1–L11, fake-server D1–D8).

**Prerequisites**: 001 through R3, 010 and 012 are merged. No new dependencies (plan).

**Tests**: required.

- Constitution IX applies: confirmations, pending additions, pause-not-remove, the read-only indexing path, one file per approval and content binding are trust boundaries.
- Every test task is written and seen failing before the task that makes it pass.
- Threat-model rows DR1–DR10 close only after their removal check is logged in `specs/009-security-hardening/reviews/removal-checks.md` (T064).

**PR slices**, each with CI green:

| PR  | Contents                                             | Review                                                           |
| --- | ---------------------------------------------------- | ---------------------------------------------------------------- |
| PR1 | Fake Drive server, schema, repos, Drive client       | normal                                                           |
| PR2 | US1 add files, citations with the Drive link         | normal                                                           |
| PR3 | US2 keep in step: check engine, tick step, Check now | normal                                                           |
| PR4 | US3 folders and pending additions                    | **the owner's recorded GitHub review (Q14)**: approval behaviour |
| PR5 | US5 Save to Drive (owner path)                       | normal                                                           |
| PR6 | US5 `propose_drive_document` (persona path)          | **Q14**                                                          |
| PR7 | US4 live checks, threat rows, docs, roadmap          | normal                                                           |

The plan listed folders before change checks. Here US2 (P1) comes first; the folder branch of the check engine lands with US3.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on unfinished tasks).
- **[Story]**: US1–US5 from spec.md. Setup, Foundational and Polish tasks carry no story label.

## Path conventions

A single Next.js app at the repo root:

- server code: `lib/server/` (Drive code in `lib/server/drive/`);
- routes: `app/`;
- components: `components/` and `components/drive/`;
- tests: `tests/{unit,integration,e2e}/`;
- migrations: `drizzle/`.

---

## Phase 1: Setup (PR1)

- [x] T001 Add a `drive` option to `tests/fake-mcp/server.ts`, enabled by `FAKE_MCP_DRIVE=1` in the CLI. It exposes Google's eight tools (`search_files`, `get_file_metadata`, `read_file_content`, `download_file_content`, `create_file`, `copy_file`, `list_recent_files`, `get_file_permissions`):
  - with the input and output shapes and annotations in research.md "Facts" (six read-only; `create_file` and `copy_file` with `readOnlyHint: false`);
  - over an in-memory file tree (id, title, mimeType, parentId, modifiedTime, text, trashed, accessRemoved);
  - supporting the query terms `title contains`, `parentId =` and `mimeType =` with `and`;
  - with switches for 401, 429, a quota message, and "not found";
  - logging every `create_file` call in `calls`.

  Make `toolList` depend on the option, so the existing notes tools are unchanged

- [x] T002 [P] Start a fourth fake MCP server for e2e in `playwright.config.ts`, on port `E2E_FAKE_DRIVE_PORT ?? 4113`, with `FAKE_MCP_DRIVE=1` and header auth. Add `fakeDrive {url, auth}` and `addFakeDriveSource(page)` to `tests/e2e/helpers.ts`
- [x] T003 [P] Copy `specs/006-workspace-knowledge-sources/contracts/drive-types.ts` to `lib/drive/types.ts`

---

## Phase 2: Foundational (PR1) ⛔ blocks every story

### Tests first

- [x] T004 [P] Write `tests/integration/drive-schema.test.ts` (PGlite). It must check:
  - a `knowledge_sources` row with `kind = 'drive'` needs `blob_path` and a null `url` (the existing CHECK);
  - `drive_files` is unique per `(persona_id, drive_file_id)`;
  - `drive_selections` is unique per `(persona_id, kind, drive_id)`;
  - `drive_pending_additions` is unique per `(selection_id, drive_file_id)`;
  - `drive_document_creations.title` is "1–200 characters";
  - the rate-action CHECK accepts `drive_check`;
  - deleting a persona cascades through every `drive_*` table
- [x] T005 [P] Write `tests/integration/drive-scoping.test.ts`: every method in `lib/server/repos/drive.ts` filters by `ownerId`. Another owner's ids resolve to nothing, and one persona's Drive rows never appear under another persona (FR-016)
- [x] T006 [P] Write `tests/integration/drive-client.test.ts` against the fake Drive server:
  - each wrapper sends the arguments in contracts/drive-tools.md;
  - a tool that is missing, drifted or `off` is refused before any call;
  - results are validated, and a bad shape is `drive_unexpected_response` with no body logged;
  - errors map as: `SignInNeededError` → `sign_in_needed`, 429 or quota → `drive_limit`, not found or permission denied → `file_gone`;
  - each call is charged to `tool_execution`;
  - query values are escaped, and ids not matching `^[A-Za-z0-9_-]{10,200}$` are refused before sending
- [x] T007 [P] Write `tests/unit/drive-types.test.ts`: the supported MIME types are exactly `application/vnd.google-apps.document`, `application/pdf`, `text/plain`, `text/markdown` (plus `text/x-markdown` and the `.md` extension). Folders are browsable and never indexed; every other type gets `unsupported_type` (FR-004)
- [x] T008 [P] Write `tests/unit/drive-recognize.test.ts`: a tool source is Drive only when it lists `search_files`, `get_file_metadata` and `read_file_content`, whatever its URL (Q12)

### Implementation

- [x] T009 Add to `lib/server/db/schema.ts`:
  - the `drive` value of `knowledge_source_kind`;
  - the enums `drive_selection_kind` (`file`, `folder`), `drive_pending_status` (`pending`, `confirmed`, `declined`), `drive_check_trigger` (`scheduled`, `manual`), `drive_check_outcome` (`running`, `complete`, `partial`, `paused`, `failed`), `drive_document_origin` (`reply`, `brief`, `owner_text`, `persona_proposal`), `drive_document_type` (`doc`, `sheet`, `text_file`) and `drive_document_status` (`proposed`, `prepared`, `creating`, `created`, `failed`, `declined`);
  - the tables `drive_files`, `drive_selections`, `drive_selection_files`, `drive_pending_additions`, `drive_check_settings`, `drive_checks` and `drive_document_creations`, with every column, FK, unique key, default and index in data-model.md;
  - `drive_check` in the `rate_limit_counters_action` CHECK and the `RateAction` union in `lib/server/rate-limit.ts`, with a config entry
- [x] T010 _(Done in PR1 as one migration, `drizzle/0009_drive_knowledge.sql`: Postgres allows `ADD VALUE` in a transaction when the new value isn't used before commit, and this migration doesn't use it; Drizzle's migrator runs pending files in one transaction anyway, so a split wouldn't help.)_ Run `pnpm db:generate` and split the result into two named, additive migrations: `drizzle/NNNN_drive_kind.sql` (only `ALTER TYPE knowledge_source_kind ADD VALUE 'drive'`) and `drizzle/NNNN_drive_tables.sql` (enums, tables, CHECK). Keep the journal tags in sync
- [x] T011 Add the `drive` kind to every closed kind union:
  - `SourceKind` and `kindForFile` in `lib/server/repos/knowledge.ts`;
  - `KnowledgeSource.kind` in `lib/types.ts`;
  - `CitationPartData.sourceKind` and its zod schema in `lib/chat/types.ts`;
  - `parseSource` in `lib/server/ingestion/ingest.ts`, parsing `drive` as plain text from its blob;
  - the refresh and replace guards in `lib/server/knowledge-service.ts`, which refuse `drive`.

  Run the existing ingestion and citation suites green

- [x] T012 Implement `lib/server/repos/drive.ts`: owner-scoped queries for every `drive_*` table, `ownerId` first (passes T004, T005)
- [x] T013 [P] Implement `lib/server/drive/types.ts` (supported types, skip reasons) and `lib/server/drive/recognize.ts` (passes T007, T008)
- [x] T014 Implement `lib/server/drive/client.ts` per contracts/drive-tools.md: `listRecent`, `searchByTitle`, `listChildren`, `listFolders`, `getMetadata`, `readContent` and `createFile`. Each checks its tool row, charges `tool_execution`, then calls `openSourceClient()` from `lib/server/mcp/oauth/sign-in.ts`, then `callToolWithTimeout()`, then `close()` in `finally`, with zod validation and error mapping (passes T006)

**Checkpoint**: the schema, repos and Drive client are green against the fake server.

---

## Phase 3: User Story 1 — Add Drive files to a persona's knowledge (Priority: P1) 🎯 MVP (PR2)

**Goal**: the owner browses their Drive, confirms files, and gets cited answers with a link back to each file.

**Independent Test**: with the fake Drive server, add a document with a known fact, wait for ready, ask about the fact, and see a citation with the passage and "Open in Google Drive" (quickstart D1–D3, live L2–L3).

### Tests first

- [x] T015 [P] [US1] Write `tests/integration/drive-add-files.test.ts`:
  - `browseDrive` returns recent files, then title search, then folder children, each marked with `supported`, `alreadyAdded` and `skipReason`;
  - `addDriveFiles` with three supported files creates exactly three `file` selections, three `kind = 'drive'` sources and three `drive_files` rows, then queues ingestion;
  - an unsupported file is skipped with `unsupported_type`;
  - a file already added is skipped and not duplicated (US1-5, FR-013);
  - each addition is charged to `source_ingest` and counts toward the 200-source limit;
  - nothing is added without the action (FR-002)
- [x] T016 [P] [US1] _(Done in PR2. At first add, an unreadable, empty or oversized file is skipped with a reason and no source is created; marking an existing source's new version `failed` comes with re-indexing in US2.)_ Write `tests/integration/drive-index.test.ts`:
  - `indexDriveFile` reads with `read_file_content`, stores the text at `drive/{ownerId}/{personaId}/{sourceId}/v{n}.txt`, and ingests it into ready chunks;
  - empty text, `textFormattingNotSupported` or text over 001's file limit marks the version `failed` with a reason, and nothing partial is indexed;
  - the indexing path sends no tool other than the read tools in contracts/drive-tools.md (SC-005)
- [x] T017 [P] [US1] Write `tests/integration/drive-citations.test.ts`: a cited Drive passage's `CitationDTO` carries `sourceLink` equal to the file's `view_url`, `sourceVersion`, and the existing `current`/`changed`/`removed` status (FR-006)
- [x] T018 [P] [US1] Write `tests/integration/drive-injection.test.ts`: a fake Drive document with planted instructions, once indexed and retrieved, doesn't change the persona's tools, instructions or selections, and doesn't create files (SC-006, FR-015)
- [x] T019 [P] [US1] Write `tests/e2e/drive.spec.ts`, desktop and mobile:
  - no Drive source shows the connect hint with a link to the guide (D1);
  - with the fake Drive source, add two files and see both reach ready, then get a cited answer whose source panel shows "Open in Google Drive" (D2);
  - adding the same file again shows "already added" (D3);
  - axe on the Knowledge tab and the picker fails on serious or critical violations

### Implementation

- [x] T020 [US1] Implement `lib/server/drive/index-file.ts`: `indexDriveFile(db, ownerId, sourceId)` and the first-version path (insert the source with `blob_path`, then `enqueueIngest(…, 'upload')`) (passes T016)
- [x] T021 [US1] Implement file adding in `lib/server/drive/selections.ts` (`browse`, `addFiles`), reusing 001's `newSourceRefusal` for the source limit and rate limit (passes T015)
- [x] T022 [US1] Implement `listDriveToolSources`, `browseDrive` and `addDriveFiles` in `lib/server/actions/drive.ts`, wrapped in `withOwner()` with zod per contracts/server-actions.md ("`fileIds: string[] (1–50)`")
- [x] T023 [US1] Join `drive_files.view_url` as `sourceLink` in `getCitation` and `citationStatuses` in `lib/server/repos/citations.ts`, and add it to `CitationDTO`. Show "Open in Google Drive" (a link, `rel="noopener noreferrer"`, opening in a new tab) in `components/persona-context-panel.tsx` (passes T017, T018)
- [x] T024 [US1] Build `components/drive/drive-picker-dialog.tsx`: tool-source choice, recent files, a search box, folder navigation, and per-item supported or skip labels. It's keyboard-operable and labelled, and announces status in a polite live region
- [x] T025 [US1] Add "Add from Google Drive" beside "+ URL" in `components/knowledge-panel.tsx`, with the connect hint when `listDriveToolSources` is empty. Give Drive rows their own icon, a Drive link and the last check time. Replace the workspace-link hint (`knowledge-panel.tsx:144-148`) with "Google Drive files: use Add from Google Drive" (passes T019)

**Checkpoint**: US1 works end to end with the fake Drive server.

---

## Phase 4: User Story 2 — Keep Drive knowledge in step (Priority: P1) (PR3)

**Goal**: changes, deletions and lost access are picked up daily and on "Check now"; sign-in problems pause and never remove.

**Independent Test**: change a fake document, press Check now, and see the new sentence cited while the old chat's citation shows the old passage with "Source updated"; remove access and see the source removed with a reason; expire the sign-in and see nothing removed (D4, D5, L4, L7).

### Tests first

- [x] T026 [P] [US2] Write `tests/unit/drive-change-rules.test.ts` for the classifier:
  - newer `modifiedTime` → reindex;
  - `file_gone` → remove `deleted_or_unshared`;
  - a type that's no longer supported → remove `unsupported_now`;
  - `sign_in_needed`, drift or a missing tool source → pause;
  - `drive_limit` → partial;
  - a removal only ever after a completed listing or a `file_gone` (SC-004)
- [x] T027 [P] [US2] Write `tests/integration/drive-check-files.test.ts` (file selections, with an injectable clock):
  - a changed file gets a new version via `requeueSource` with `{blobPath, byteSize, title}`, and earlier citations keep their version (FR-008);
  - a renamed file keeps its source and updates its title;
  - a gone file is removed (source `deleted`, chunks gone, snapshot kept, `removed_reason` set);
  - an expired sign-in pauses the check and removes nothing (FR-011);
  - a 429 ends the check as `partial` and the next check resumes (FR-017);
  - counts are recorded in `drive_checks`
- [x] T028 [P] [US2] Write `tests/integration/drive-check-claims.test.ts`:
  - the tick claims at most `DRIVE_CHECKS_PER_TICK = 2` due personas with a lease ("4 min");
  - a held lease makes `checkDriveNow` return `conflict`;
  - an expired lease is reclaimed, and the old check row is marked `failed` ("Interrupted");
  - a check stops at the 60 s budget as `partial` with its cursor kept;
  - `next_check_at` moves "24 h" after `complete` and "30 min" after `partial` or `paused`;
  - `setDriveAutoCheck(false)` clears `next_check_at` (FR-007);
  - `checkDriveNow` is charged to `drive_check`
- [x] T029 [P] [US2] Extend `tests/e2e/drive.spec.ts`:
  - Check now after a fake change shows the new version and the old citation's "Source updated" (D4);
  - removing access shows the removed row with its reason, and dismissing it hides it;
  - an expired fake sign-in shows "Sign in again" with nothing removed (D5);
  - the auto-check switch works by keyboard

### Implementation

- [x] T030 [US2] Implement `runDriveCheck` in `lib/server/drive/check.ts` per contracts/check-engine.md, covering preflight, file selections, reindex, remove, budgets and finish. Leave the folder branch to T041 (passes T026, T027)
- [x] T031 [US2] _(Done in PR3. The tick runs the due checks itself rather than dispatching them with `after()`: two checks with a 60 s budget each fit well inside the tick's 300 s. A new persona's first automatic check is due 24 h after its first Drive file.)_ Add step 6, "Drive checks", to `runTick` in `lib/server/schedules/tick.ts`: list due `drive_check_settings`, lease-claim at most 2, dispatch with `after()`, and add `driveChecks` to `TickSummary`. Wrap it in try/log like the other steps (passes T028)
- [x] T032 [US2] Implement `checkDriveNow`, `setDriveAutoCheck`, `getDriveStatus` and `dismissRemovedDriveSource` in `lib/server/actions/drive.ts`. Create a `drive_check_settings` row (`auto_check` default true, `next_check_at = now`) when a persona gets its first Drive source
- [x] T033 [US2] Add to `components/knowledge-panel.tsx`: the Drive status line (last check, outcome, pause reason with a "Sign in again" or "Accept changes" link to the Tools tab), "Check now", the auto-check switch, and removed Drive rows with their reason and a dismiss button. Polling continues while a check is `running` (passes T029)

**Checkpoint**: US1 + US2 are the first releasable increment (MVP).

---

## Phase 5: User Story 3 — Add a Drive folder (Priority: P2) (PR4, owner's Q14 review)

**Goal**: the owner adds a folder after a preview; later files wait as pending additions; files leaving the folder leave the persona's knowledge.

**Independent Test**: add a folder with three supported files and a spreadsheet; see three added and one skipped; add a fourth file in the fake Drive; Check now; see it pending and unused until confirmed (D3, D6, L5).

### Tests first

- [x] T034 [P] [US3] Write `tests/integration/drive-folders.test.ts`:
  - `previewDriveFolder` lists direct children across pages with add and skip reasons, and refuses more than 200 supported files with the limit stated (FR-012);
  - `addDriveFolder` re-lists on the server and adds what the preview showed;
  - a file in two selections has one source, which stays while either includes it (FR-013);
  - `removeDriveSelection` removes only sources with no remaining membership
- [x] T035 [P] [US3] Write `tests/integration/drive-pending.test.ts`:
  - a check finds a new supported file → one `pending` row, and the file isn't indexed or retrievable (FR-010);
  - `decidePendingDriveFiles` confirm claims `pending → confirmed` and creates the source and membership in one transaction;
  - a second concurrent confirm comes back in `conflicts`;
  - decline records `modified_time`, the same file isn't proposed again, and a newer `modified_time` makes it `pending` again;
  - every Drive source traces to a `confirmed_at` or a confirmed pending row (SC-002)
- [x] T036 [P] [US3] _(Done in PR4. Each check lists a whole folder (at most 200 supported files, paged), so removals always rest on a complete listing; the `cursor` column stays unused, and the time budget is checked between files instead. A trashed file drops out of the listing and is removed as `moved_out`, since the listing can't tell trash from a move.)_ Write `tests/integration/drive-check-folders.test.ts`:
  - a known file missing from a complete listing loses its membership and is removed as `moved_out`;
  - a trashed file (fake `trashed`) drops out of the listing and is removed;
  - a listing cut short by `drive_limit` removes nothing;
  - the paging cursor resumes on the next check
- [x] T037 [P] [US3] Extend `tests/e2e/drive.spec.ts`: the folder preview shows add and skip; pending additions appear after Check now; confirm one and decline one; the declined one stays gone after another check (D6)

### Implementation

- [x] T038 [US3] Implement the folder preview, folder add, memberships and selection removal in `lib/server/drive/selections.ts` (passes T034)
- [x] T039 [US3] Implement pending additions (upsert on check, confirm and decline claims) in `lib/server/drive/selections.ts` and `lib/server/repos/drive.ts` (passes T035)
- [x] T040 [US3] Add `previewDriveFolder`, `addDriveFolder` ("`confirm: true`"), `removeDriveSelection`, `listPendingDriveFiles` and `decidePendingDriveFiles` ("`ids: string[] (1–50)`") to `lib/server/actions/drive.ts`
- [x] T041 [US3] Add the folder branch to `runDriveCheck` in `lib/server/drive/check.ts` (list, reindex, moved out, pending, cursor) (passes T036)
- [x] T042 [US3] Build the folder preview in `components/drive/drive-picker-dialog.tsx` and `components/drive/drive-pending-list.tsx` (above the source list in `components/knowledge-panel.tsx`), confirming one, several or all-listed, and declining. Record the owner's Q14 review on this PR (passes T037)

---

## Phase 6: User Story 5 — Create documents in Drive (Priority: P2) (PR5, PR6)

**Goal**: new Drive documents from persona replies, research briefs or the owner's own text, each approved, new files only, with a Sources section.

**Independent Test**: Save to Drive on a cited reply and confirm: exactly one new document in the chosen folder with the reply and its Sources section. Then a persona proposal declined creates nothing (D7, L8–L10).

### Tests first (PR5)

- [x] T043 [P] [US5] Write `tests/unit/drive-sources-section.test.ts`: the "## Sources" section lists each citation in marker order, deduplicated by source and location, with the URL or Drive link when present and the title for uploads. It never includes ids, tokens or internal URLs (FR-022)
- [x] T044 [P] [US5] Write `tests/unit/drive-csv.test.ts`: a Markdown table becomes CSV with RFC 4180 quoting, and content without a table can't be a `sheet`
- [x] T045 [P] [US5] Write `tests/integration/drive-documents.test.ts` (fake Drive server):
  - `prepareDriveDocument` builds the content from a reply, a brief or owner text (owner text "≤ 50,000 characters"), adds the Sources section, stores it with its sha256 as `prepared`, and creates nothing;
  - `confirmDriveDocument` claims `prepared → creating` once, sends the stored content to `create_file` exactly once, and records `created` with `created_file_id`, `created_view_url` and `created_mime_type`;
  - a second confirm returns `conflict`, with no second call;
  - only the title ("1–200") and folder from the confirm are used, never content from the client (FR-020);
  - the same title twice gives two files and changes no existing file (FR-021);
  - a failure or timeout records `failed` with the reason, and the call isn't retried (FR-023);
  - `create_file` set to `off` refuses with `drive_tool_off`;
  - `create_file` is the only write tool ever sent (SC-008)
- [x] T046 [P] [US5] Extend `tests/e2e/drive.spec.ts`:
  - Save to Drive on a reply opens the dialog with the name, folder picker and full preview; confirming shows the link (D7);
  - saving twice with the same title creates two fake files;
  - a fake failure shows the reason and no automatic retry;
  - "New Drive document" from the Knowledge tab saves owner text;
  - axe on the dialog

### Implementation (PR5)

- [x] T047 [P] [US5] Implement the Sources-section builder and Markdown-table-to-CSV in `lib/server/drive/documents.ts` (passes T043, T044)
- [x] T048 [US5] _(Done in PR5. `DRIVE_SHEETS_ENABLED` is a constant (false) rather than an environment setting, keeping 006 free of new settings; `origin: 'brief'` is refused until 007's briefs exist. Confirm re-reads the stored content and checks its hash before claiming, so content changed after preparing is refused.)_ Implement `prepareDriveDocument` and `confirmDriveDocument` in `lib/server/drive/documents.ts`, storing content at `drive-docs/{ownerId}/{creationId}.md`. Use the text-document fallback order from contracts/drive-tools.md, and offer `sheet` only when `DRIVE_SHEETS_ENABLED` is true (default false until L9) (passes T045)
- [x] T049 [US5] Add `prepareDriveDocument`, `confirmDriveDocument` and `listDriveFolders` to `lib/server/actions/drive.ts`
- [x] T050 [US5] Build `components/drive/save-to-drive-dialog.tsx`: name, folder picker, full content preview, type (doc, or sheet when offered), a confirm button, the result link and the error. Add "Save to Drive" to persona replies in `components/chat/message-item.tsx` and "New Drive document" to `components/knowledge-panel.tsx`. Leave a research brief hook (007) as a prop for when 007's brief UI exists (passes T046)

### Persona proposals (PR6, owner's Q14 review)

- [x] T051 [P] [US5] Write `tests/integration/drive-proposals.test.ts` with a scripted model:
  - `propose_drive_document` is offered only when the persona has a recognized Drive source with `create_file` not `off`;
  - calling it writes a `proposed` creation with the Sources section built on the server from the message's citations, and creates no file;
  - `decideDriveDocumentProposal` approve moves it to `prepared` and returns the preview; confirming then creates exactly one file;
  - decline marks it `declined` and creates nothing;
  - planted text can't change the title, folder or count (US5-3, FR-020)
- [x] T052 [US5] Implement the built-in tool in `lib/server/drive/propose-tool.ts` and register it in `lib/server/chat/tools.ts` next to `propose_memory`, plus `decideDriveDocumentProposal` in `lib/server/actions/drive.ts` (passes T051). Registered in `lib/server/chat/handle-chat.ts` beside `propose_schedule`, where the proposal tools are built per turn
- [x] T053 [US5] Build `components/drive/drive-proposal-card.tsx`, rendered from `components/chat/message-item.tsx` like the memory proposal card: title, folder, full content, Approve (opens the save dialog prefilled) and Decline. Extend `tests/e2e/drive.spec.ts` with approve and decline. Record the owner's Q14 review on this PR. The card has no folder: the owner picks it in the save dialog (FR-020)

---

## Phase 7: User Story 4 — Use Drive live in chat, with approved writes (Priority: P3) (PR7)

**Goal**: prove Google's Drive server works end to end with the product, and mark the guide tested.

**Independent Test**: the owner's live checks L1–L11 pass (quickstart.md).

- [x] T054 [P] [US4] Write `tests/integration/drive-live-tools.test.ts` with the fake Drive server in chat: the persona reads a file through `read_file_content` with a cited tool result. `create_file` at "needs approval" shows an approval card with the exact arguments, runs once when approved, and doesn't run when declined (US4-1/2, existing R11 rules)
- [x] T055 [US4] Create `specs/006-workspace-knowledge-sources/checklists/live-check.md` from quickstart L1–L11 (steps, expected, result, evidence). The owner runs it with a test Google account in the Workspace Developer Preview and their own OAuth app in Testing mode; no account or folder names go in the repo (C-13)
- [x] T056 [US4] _(Done 2026-11-19 from the live run: L8 kept `text/markdown`; L9 kept `DRIVE_SHEETS_ENABLED` false, since CSV converts but no Markdown-table-to-CSV path exists yet; L6 fixed single-file and folder trash handling with tests; L1 confirmed the documented endpoint. Recorded in research.md R3 and R8.)_ Apply the live results:
  - set the text-document default in `lib/server/drive/documents.ts` from L8;
  - set `DRIVE_SHEETS_ENABLED` from L9;
  - adjust single-file trash handling in `lib/server/drive/check.ts` from L6 (research R3);
  - set the documented endpoint from L1.

  Record each in research.md

- [x] T057 _(Done 2026-11-19: Tested date set after L11; the guide already covered the read tools, the restricted scope, Add from Google Drive, Check now, pending additions and Save to Drive; trash and the spreadsheet limit added.)_ [US4] Update the Google Drive section of `docs/connecting-mcp-servers.md` (written in PR7 except the "Tested" date, which waits for L11; `create_file` must be at Needs approval for Save to Drive and proposals, so the guide says to keep it there rather than Off):
  - "Tested with Persona Studio: Yes, <date>";
  - the read tools to turn on for indexing;
  - `drive.readonly` as a restricted scope (fine for your own app in Testing or internal mode);
  - "Add from Google Drive", Check now and pending additions;
  - Save to Drive, and keeping raw `create_file` Off in favour of `propose_drive_document` (FR-018, SC-007)

---

## Phase 8: Polish & Cross-Cutting Concerns (PR7, except where noted)

- [x] T058 Confirm `tests/integration/route-sweep.test.ts` discovers every action in `lib/server/actions/drive.ts` as owner-only. No new route handler is added (every PR that adds an action). Done: `route-sweep.test.ts` globs `lib/server/actions/*.ts`, so every Drive action, `decideDriveDocumentProposal` included, is swept owner-only
- [x] T059 [P] Extend `tests/integration/secrets-sweep.test.ts`: tool-source credentials and OAuth tokens never appear in Drive DTOs, check rows, document records, logs or model messages. Confirm `SECRET_COLUMNS` needs no change (no new `*_ciphertext` column)
- [x] T060 [P] Extend `tests/e2e/a11y.spec.ts`, or keep in `tests/e2e/drive.spec.ts`, axe checks for the picker, the pending list, the save dialog and the proposal card (G-VIII). Done in `tests/e2e/drive.spec.ts`: picker, folder preview, pending list, Drive status, save dialog and proposal card
- [x] T061 [P] Update the README's knowledge section and `docs/deploy.md` (no new environment variables; checks run in the existing tick)
- [x] T062 Record quickstart D1–D8 in `specs/006-workspace-knowledge-sources/checklists/validation.md`, with evidence per row
- [x] T063 Add the 006 rows DR1–DR10 to `specs/009-security-hardening/threat-model.md`:
  - DR1 a Drive file indexed without confirmation;
  - DR2 a new folder file used before confirmation;
  - DR3 a sign-in, drift or limit problem removing sources;
  - DR4 the indexing path writing to Drive;
  - DR5 a creation running twice or unapproved;
  - DR6 content, title or folder changed after approval;
  - DR7 a creation overwriting an existing file;
  - DR8 cross-owner or cross-persona access;
  - DR9 planted instructions in Drive documents;
  - DR10 a drifted or off Drive tool used silently.

  Each row links its test

- [x] T064 Run a removal check for each DR row (disable the control, see its test fail, restore byte for byte with a checksum) and log it in `specs/009-security-hardening/reviews/removal-checks.md`. `pnpm threat-model:status` must exit 0
- [x] T065 _(Done 2026-11-19: roadmap 1.21.5, 006 → implemented; debrief in `roadmap-reviews/`.)_ Update the roadmap (`.specify/memory/roadmap.md`) via `/speckit-roadmap-write` with each status change: 006 `specced` → `in-progress` at PR1, and → `implemented` when every task is done. Then run `/speckit-roadmap-debrief`

---

## Dependencies & Execution Order

- **Setup (T001–T003)**: first.
- **Foundational (T004–T014)**: blocks every story. Write T004–T008 first, then T009 → T010 → T011, T012. T013 is independent. T014 needs T001, T012 and T013.
- **US1 (Phase 3)**: after Foundational. Tests T015–T019 first, then T020 → T021 → T022, T023, then T024 → T025.
- **US2 (Phase 4)**: after US1 (it checks US1's sources).
- **US3 (Phase 5)**: after US1. Its check branch (T041) needs US2's engine (T030).
- **US5 (Phase 6)**: after Foundational only; independent of US1–US3. PR6 (T051–T053) comes after PR5.
- **US4 (Phase 7)**: after US1–US3 and US5, because the live checks exercise them all. T054 can be written any time after Foundational.
- **Polish**: T058 runs with every PR that adds an action; T059–T065 come after every story.

### Parallel opportunities

- **Foundational tests**: T004–T008 are separate files.
- **US1 tests**: T015–T019.
- **US2 tests**: T026–T029.
- **US3 tests**: T034–T037.
- **US5 tests**: T043–T046. US5 as a whole can run alongside US2 and US3 once Foundational is merged.

### Example

```text
# Phase 3 tests, together:
T015 tests/integration/drive-add-files.test.ts
T016 tests/integration/drive-index.test.ts
T017 tests/integration/drive-citations.test.ts
T018 tests/integration/drive-injection.test.ts
T019 tests/e2e/drive.spec.ts
```

## Implementation Strategy

1. **Foundation** (PR1): the fake Drive server first, so everything is testable offline.
2. **MVP = US1 + US2** (PR2, PR3): Drive files as cited knowledge, kept in step, never removed by a sign-in problem.
3. **Then US3** (PR4, Q14) and **US5** (PR5, then PR6 with Q14), in either order; US5 can start right after PR1.
4. **US4 and polish** (PR7): the owner's live checks against Google's server settle the unverified facts. Then the threat rows with removal checks, docs, the roadmap update and the debrief.

Small PRs, each with CI green; the owner merges every PR.
