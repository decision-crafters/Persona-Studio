# Feature Specification: Workspace Knowledge Sources (Google Drive first)

**Feature Branch**: `006-workspace-knowledge-sources` (feature directory; work happens on git branch `006-drive-spec`)

**Created**: 2026-11-15

**Status**: Draft

**Input**: User description: "006 Workspace knowledge sources, Google Drive first. The owner picks Google Drive files or folders for a persona as knowledge, approving each addition. Drive is connected as a tool source through Google's official Drive MCP server (OAuth through spec 010). Their text is indexed through the existing knowledge pipeline (001), kept in step as files change, removed when a file is deleted or access is lost, and cited like any source with a link back to the file. Nothing is written to Drive. Also an end-to-end check of Drive's live read and approved write tools. Out of scope: Notion and other workspaces (later), writing to Drive beyond existing approved write tools (R11), the downstream organization's own account, OAuth app and folders (private copy, R13), sharing (005), editing Docs in place. Depends on 001 US3 and 010. Governed by C-02, C-06, C-13, Q12."

## Context

Phase 1 (spec 001) lets a persona know what the owner uploads or links: files and web pages, fetched once and refreshed by hand. Connected workspaces such as Google Drive are reachable only as **live tools**: the persona can search and read Drive during a chat, one approved call at a time, but Drive files are never part of the persona's indexed knowledge (001 FR-007). Drive links are refused as web sources, with a hint to connect Drive as a tool source instead.

Owners keep their working material in Drive: drafts, notes, research, client documents. Asking the persona to search Drive live on every question is slow, needs a tool call each time, and gives no grounded citations from the persona's own knowledge. This feature lets the owner choose Drive files and folders as persona knowledge, so the persona answers from them with citations like any other source, and keeps them in step as the files change.

Google Drive comes first because the owner has a project that needs it. Notion and similar workspaces follow later under this same roadmap item. Drive is connected the way the project connects every service: as a tool source the owner adds and signs in to (spec 010), with no Drive-specific preset or secret in the product (roadmap Q12, C-08's pattern). The owner's own Google account, sign-in app and folder choices are the owner's configuration, never part of the product (C-13; for the downstream organization they live in the private copy, R13).

## Clarifications

### Session 2026-11-15

Defaults chosen while writing the spec; each can be changed during `/speckit-clarify`.

- Q: How does Drive content reach the product? → A: Only through the Drive tool source the owner connected and signed in to (Google's Drive server, spec 010 sign-in). The product never asks for a Drive password or a separate Google key.
- Q: Which Drive file types are indexed in the first version? → A: Google Docs (as text), PDF, plain text and Markdown. Other types (Sheets, Slides, images, video) are listed as not supported and skipped with a reason.
- Q: How often are Drive sources checked for changes? → A: Automatically about once a day, and whenever the owner presses "Check now". Checking can be turned off per persona.
- Q: Can personas create documents in Drive? → A: Yes (owner, 2026-11-15), as US5. Each new file needs the owner's approval: a "Save to Drive" action the owner takes, or an approval card when the persona proposes it in chat. Only new files are created; nothing existing is edited, overwritten or deleted.
- Q: What can be created? → A: (owner, 2026-11-15) Content from a persona reply, a research brief (007) or text the owner writes. Text documents first (a Google Doc, or Markdown or plain text). Spreadsheets, presentations and PDFs too where Google's Drive server supports them; the plan researches what it supports, and "the more the better".
- Q: After a folder is approved, does a file added to it later need its own approval? → A: Yes (owner, option A). New files are proposed as pending additions and wait for the owner's confirmation; nothing enters knowledge unseen (Constitution IV, C-02; FR-010).

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Add Drive files to a persona's knowledge (Priority: P1)

The owner opens a persona's Knowledge, chooses "Add from Google Drive", browses or searches their connected Drive, and picks one or more files. Each chosen file is added only when the owner confirms it. The files are indexed like any knowledge source, and the persona's answers cite passages from them, with a link that opens the file in Drive.

**Why this priority**: This is the core value: Drive material becomes grounded, cited persona knowledge without a live tool call on every question.

**Independent Test**: With a Drive tool source connected to a test Drive holding a document with a known fact, add that document to a persona, wait until it is ready, ask the persona about the fact, and confirm the answer cites the document's passage and the citation links to the file.

**Acceptance Scenarios**:

1. **Given** a persona with a connected and signed-in Drive tool source, **When** the owner chooses "Add from Google Drive", **Then** they can browse and search their Drive and see each file's name, type and last-modified date, with unsupported types marked.
2. **Given** the owner picks three files, **When** they confirm, **Then** exactly those three are added as knowledge sources, each shows its indexing status (queued, indexing, ready, failed), and nothing else is added.
3. **Given** a ready Drive source, **When** the persona answers a question from it, **Then** the citation shows the passage, the file's name and a link that opens the file in Drive.
4. **Given** no Drive tool source is connected, **When** the owner looks for "Add from Google Drive", **Then** they are told to connect Google Drive as a tool source first, with a link to the setup guide.
5. **Given** a file is already in this persona's knowledge, **When** the owner picks it again, **Then** it is shown as already added and is not added twice.

---

### User Story 2 - Keep Drive knowledge in step (Priority: P1)

Once a Drive file is in a persona's knowledge, the product notices when it changes, is deleted, or is no longer accessible, and updates the persona's knowledge to match. The owner sees when each source was last checked and what changed.

**Why this priority**: Drive documents change often. Knowledge that silently goes stale gives wrong, confidently cited answers, which breaks grounding (Constitution III).

**Independent Test**: Add a document, change a sentence in Drive, press "Check now", and confirm the persona's next answer cites the new sentence while an older chat's citation still shows the passage it quoted at the time.

**Acceptance Scenarios**:

1. **Given** a ready Drive source, **When** the file changes in Drive and a check runs (daily or "Check now"), **Then** a new version is indexed, the source shows the new version and check time, and new answers use it.
2. **Given** an earlier answer cited the old version, **When** the owner opens that citation after the update, **Then** it shows the passage as it was when cited and says the source has since been updated (as for refreshed sources in 001).
3. **Given** a Drive file is deleted or the owner loses access to it, **When** a check runs, **Then** the source is marked removed, its content stops being used in new answers, and the owner is told why.
4. **Given** the Drive tool source needs signing in again (spec 010), **When** a check runs, **Then** no source is removed; the checks pause, and the owner is told to sign in again.
5. **Given** checking is turned off for a persona, **When** files change in Drive, **Then** nothing is re-indexed until the owner presses "Check now" or turns checking back on.

---

### User Story 3 - Add a Drive folder (Priority: P2)

The owner picks a Drive folder instead of single files. Every supported file in it becomes a knowledge source after the owner confirms the list, and the folder is kept in step: files added later wait as pending additions for the owner's confirmation, and files removed from the folder leave the persona's knowledge.

**Why this priority**: Owners organise work in folders; adding files one by one doesn't scale. It builds on US1 and US2.

**Independent Test**: Pick a test folder with three supported files and one spreadsheet, confirm, and check that three sources are added and the spreadsheet is listed as skipped. Then add a fourth document to the folder in Drive, run a check, and confirm it appears as a pending addition that isn't used until confirmed.

**Acceptance Scenarios**:

1. **Given** the owner picks a folder, **When** the product lists its contents, **Then** the owner sees which files will be added, which are skipped (unsupported type, too large) and why, and the total, before confirming.
2. **Given** a folder over the folder limit, **When** the owner picks it, **Then** they are told the limit and can pick fewer files or a smaller folder.
3. **Given** a folder source, **When** a file is moved out of the folder or deleted, **Then** that file's source is removed at the next check and the owner is told.
4. **Given** a folder source, **When** a new supported file appears in the folder, **Then** it appears as a pending addition and isn't used until the owner confirms it (FR-010).

---

### User Story 4 - Use Drive live in chat, with approved writes (Priority: P3)

Separately from indexing, the owner can still use Drive live during a chat: the persona searches and reads Drive files through the tool source, and any change to Drive (for example creating a file) waits for the owner's approval on an approval card. This story proves that the documented Drive setup works end to end with the product.

**Why this priority**: Live read and approved write already work for tool sources in general (001 US3, stage R11). This story checks them with Google's Drive server, whose setup guide is still marked "not yet tested", so it confirms rather than builds.

**Independent Test**: Following the setup guide, connect Google's Drive server, ask a persona to find and quote a Drive document in chat, then ask it to create a file: the read runs as configured, the create waits for approval, runs once when approved, and doesn't run when declined.

**Acceptance Scenarios**:

1. **Given** the Drive server connected per the guide, **When** the persona is asked about a Drive document in chat, **Then** it searches and reads Drive through the tool source and cites the tool result.
2. **Given** the owner left the Drive write tools at "needs approval", **When** the persona proposes creating a file, **Then** an approval card shows the exact request, and the file is created once only if the owner approves.
3. **Given** the guide's steps were followed, **When** the check passes, **Then** the guide's Google Drive row is marked tested, with the date.

---

### User Story 5 - Create documents in Drive (Priority: P2)

The owner can create a new Drive document from a persona's reply, a finished research brief (spec 007), or text they write themselves. The owner presses "Save to Drive", sees the document name, the destination folder and a preview of the content, and confirms. A persona can also propose creating a document during a chat; that waits on an approval card showing the same details. The new file appears in Drive, with its sources listed at the end, and the product records what was created and links to it.

**Why this priority**: Owners want persona work to land where they already work, without copying and pasting. It builds on the Drive connection from US1, and on the approved write tools the product already has (stage R11).

**Independent Test**: With a test Drive connected, press "Save to Drive" on a cited persona reply, confirm, and check that exactly one new document exists in the chosen folder, containing the reply and its sources with links. Then have a persona propose a document in chat and decline it: no file is created.

**Acceptance Scenarios**:

1. **Given** a persona reply, a finished research brief, or text the owner typed into "New Drive document", **When** the owner presses "Save to Drive", **Then** they see the document name (editable), the destination folder (selectable) and a content preview, and nothing is created until they confirm.
2. **Given** the owner confirms, **When** the document is created, **Then** exactly one new file exists in Drive with the content and a "Sources" section listing each cited source and its link, and the product shows a link to the new file.
3. **Given** a persona proposes creating a document in chat, **When** the approval card appears, **Then** it shows the name, folder and full content, the file is created once only if the owner approves, and declining creates nothing.
4. **Given** a document with the same name already exists in the folder, **When** the owner confirms, **Then** a new file is created alongside it; the existing file is never changed or replaced.
5. **Given** creation fails (sign-in expired, quota, Drive unavailable), **When** the owner is told, **Then** the error says why, nothing is retried automatically, and the owner can try again.
6. **Given** the Drive service supports spreadsheets, presentations or PDFs, **When** the owner (or a persona's proposal) chooses one of those types for suitable content (for example a table as a spreadsheet), **Then** the preview shows the content in that shape and the file is created in that type after approval; an unsupported type isn't offered.

### Edge Cases

- **Very large document**: a file over the size limit is skipped with the reason; nothing partial is indexed.
- **Unsupported type** (Sheets, Slides, images, video, shortcuts): listed as not supported and skipped, never silently dropped.
- **File in two selected folders, or chosen both singly and through a folder**: indexed once for the persona; removing it from one place doesn't remove it while the other still includes it.
- **Renamed file**: the source keeps its identity and shows the new name; it is not treated as deleted and re-added.
- **File moved to the trash**: treated as removed at the next check; restoring it doesn't re-add it automatically.
- **Shared file whose owner removes the owner's access**: treated as lost access (US2 scenario 3).
- **Sign-in expired or revoked**: checks pause and nothing is removed (US2 scenario 4).
- **The Drive tool source is deleted, or its tools change shape (drift, 001)**: Drive sources stop being checked and keep their last indexed version; the owner is told to reconnect.
- **Drive rate limits or quota**: the check stops for now, keeps what it has, and retries at the next check; it never retries in a tight loop.
- **Planted instructions inside a Drive document**: treated as untrusted content and never change the persona's instructions or boundaries (as for any knowledge in 001).
- **Another persona**: a Drive source belongs to one persona; another persona doesn't see it unless the owner adds the file there too.
- **Creating from content with planted instructions**: the content to save is shown in full before approval; nothing in it can choose the destination, change the name or create more than one file.
- **A created file and knowledge**: a document created in Drive isn't added to any persona's knowledge automatically; the owner can add it like any other file (US1).
- **Very long content**: a document over the size limit isn't created; the owner is told the limit.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: The owner MUST be able to add Google Drive files to a persona's knowledge by browsing or searching a Drive tool source that is connected and signed in on that persona.
- **FR-002**: Every Drive file MUST enter a persona's knowledge only through an explicit owner confirmation of that file or of a listed set of files (Constitution IV, C-02). There MUST be no automatic addition other than what FR-010 allows.
- **FR-003**: Drive content MUST be read only through the owner's Drive tool source and its sign-in (spec 010). The product MUST NOT require a Drive-specific secret, preset or deployment setting (Q12).
- **FR-004**: Supported types in the first version MUST be Google Docs (as text), PDF, plain text and Markdown, within 001's size limits. Other types MUST be listed as unsupported with a reason and never indexed.
- **FR-005**: An added Drive file MUST be indexed through the same knowledge pipeline as other sources (001), with the same statuses, and its passages MUST be citable like any source.
- **FR-006**: A citation from a Drive source MUST show the passage, the file name, the version it came from, and a link that opens the file in Drive.
- **FR-007**: The product MUST check Drive sources for changes about once a day per persona, and whenever the owner presses "Check now". The owner MUST be able to turn automatic checking off and on per persona.
- **FR-008**: When a check finds a changed file, the product MUST index a new version. Earlier citations MUST keep showing the passage as cited, marked as from an older version (as for refreshed sources in 001).
- **FR-009**: When a check finds a file deleted, trashed, moved out of every selected folder, or no longer accessible, the product MUST mark its source removed, stop using it in new answers, and tell the owner why. Kept snapshots for existing citations follow 001's rule for removed sources (001 FR-013, accepted risk D4).
- **FR-010**: When a check finds a new supported file in a selected folder, the product MUST propose it to the owner as a pending addition. It MUST NOT be indexed or used until the owner confirms it (one file, or a listed set at once). A declined file MUST NOT be proposed again for that folder unless it changes. Pending additions MUST be visible in the persona's Knowledge.
- **FR-011**: When the Drive tool source needs signing in again, is deleted, or has drifted, checks MUST pause without removing any source, and the owner MUST be told how to fix it.
- **FR-012**: A folder selection MUST show what will be added and skipped, with reasons, before confirmation. It MUST be refused above a folder limit (default 200 supported files), with the limit stated.
- **FR-013**: A Drive file MUST be indexed at most once per persona, however many selections include it, and MUST stay while any selection still includes it.
- **FR-014**: Adding, indexing and checking Drive sources (US1–US3) MUST NOT write to Drive. The only writes are the document creation in FR-019 and the existing live write tools, each approved by the owner (C-11, R11).
- **FR-015**: Drive content MUST be treated as untrusted data and MUST NOT change the persona's instructions or boundaries (Constitution, as for 001 knowledge and tool results).
- **FR-016**: All Drive sources, selections and check records MUST be owner-scoped and belong to one persona (001 FR-029a). The Drive sign-in credentials MUST stay encrypted on the server and never reach the model, the browser, logs or exports (Constitution V, spec 010).
- **FR-017**: Checking MUST respect the Drive service's rate limits: on a limit or quota error it stops for that run, keeps what it has, and retries at the next scheduled check.
- **FR-018**: The documented Google Drive setup MUST be verified end to end (live read, and an approved write that runs once and a declined write that doesn't), and the setup guide MUST record the result and date.
- **FR-019**: The owner MUST be able to create a new Drive document from a persona reply, a finished research brief (007), or text they write themselves, and a persona MAY propose creating one in chat. Each document MUST be created only after the owner's approval of that one document: their confirmed "Save to Drive", or their approval of the card. There MUST be no bulk creation.
- **FR-020**: Before approval the owner MUST see the document name, the destination folder and the full content. The persona or the content MUST NOT be able to change these after approval (the approval binds to what was shown, as in 001).
- **FR-021**: Document creation MUST only create new files. It MUST NOT edit, overwrite, move or delete any existing Drive file, even when a file with the same name exists.
- **FR-022**: A created document MUST include a "Sources" section listing each cited source with its link (or its name for an uploaded file), so the document stays traceable outside the product. It MUST never include secrets, sign-in data or internal identifiers.
- **FR-023**: Each creation MUST run at most once per approval (001's at-most-once rule) and MUST be recorded with who approved it, when, and the new file's link. A failure MUST NOT be retried automatically.
- **FR-024**: A text document MUST be created as a Google Doc when the Drive service supports it; otherwise as a Markdown or plain-text file. The product MUST tell the owner which one it created.
- **FR-025**: Where the Drive service supports them, the owner MUST also be able to create spreadsheets (from tables), presentations (from outlined sections) and PDFs, with the same approval, preview and new-file-only rules (FR-019–FR-023). Types the service doesn't support MUST NOT be offered. The plan determines which types are supported and how content maps to each.

### Key Entities

- **Drive Knowledge Source**: a persona knowledge source whose content comes from one Drive file. It has the Drive file's identity (stable across renames), name, type, link, the Drive version last indexed, the time of the last check, and a status (queued, indexing, ready, failed, removed) with a reason.
- **Pending Drive Addition**: a new file found in a selected folder, waiting for the owner to confirm or decline it (FR-010).
- **Drive Selection**: what the owner chose for a persona, a single file or a folder, with the time and the owner's confirmation. A folder selection determines which files belong to the persona over time.
- **Drive Check**: one run of change detection for a persona (daily or "Check now"): when it ran, what it found (changed, removed, new, skipped), and why it stopped early if it did.
- **Drive Document Creation**: one approved creation of a new Drive document: the source content (reply or brief), the name and folder as approved, who approved it and when, the result (created with link, or failed with reason).
- **Source Version** (from 001): each indexed version of a Drive file, so older citations keep resolving.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: An owner with Drive connected can add a document to a persona and get an answer citing it within 5 minutes for a typical document.
- **SC-002**: 100% of Drive sources in a persona's knowledge have a recorded owner confirmation, including files that appeared later in a selected folder, verified by automated tests.
- **SC-003**: After a file changes in Drive, a "Check now" makes new answers use the new version within 5 minutes for a typical document; older citations still show the passage as cited.
- **SC-004**: A deleted or no-longer-accessible file stops being used in new answers after the next check, in 100% of test cases; an expired sign-in never removes a source.
- **SC-005**: No Drive content is written, changed or deleted by this feature, verified by automated tests that the indexing path makes no write calls.
- **SC-006**: Instructions planted in a Drive document never change a persona's behavior, verified by an automated test with a fake Drive document.
- **SC-007**: The Google Drive setup guide is verified end to end and marked tested, with the date.
- **SC-008**: 100% of documents created in Drive have a recorded individual owner approval, each approval creates exactly one file, and no existing Drive file is ever changed by creation, verified by automated tests.
- **SC-009**: An owner can save a persona reply or research brief to Drive in under 1 minute, and the document lists every source the original cited.

## Assumptions

- Depends on 001 US3 (tool sources, permissions, approvals, the knowledge pipeline) and 010 (OAuth sign-in for tool sources, including providers that need a registered app).
- Google's Drive server (`drivemcp.googleapis.com`, Workspace Developer Preview) lists eight tools: `search_files`, `read_file_content`, `get_file_metadata`, `download_file_content`, `create_file`, `copy_file`, `get_file_permissions` and `list_recent_files` (Google's configuration guide, checked 2026-11-15). Their parameters aren't documented there. No tool for listing a folder's contents or editing a file is listed. The plan must confirm three things: how a folder's files are found (US3), how a file's change is detected (US2), and what `create_file` can make (Google Docs, spreadsheets, presentations, PDFs, plain files) and whether it can choose a folder (US5, FR-024, FR-025). The owner asked for as much as it supports. Whatever it finds, Drive is still used only through the tool source. Its sign-in uses the `drive.readonly` and `drive.file` permissions.
- The owner registers their own Google sign-in app, as the setup guide describes. The product ships no Google app or key.
- The daily check reuses the scheduler the product already has (012's tick), so it adds no new required deployment setting.
- English text, as in the rest of phase 1. Images and scanned text inside documents are out of scope.
- Notion and other workspaces are later work under roadmap item 006. Writing to Drive beyond the existing approved write tools, sharing with other people (005), editing Docs in place, and the owner's own Drive configuration (private copy, R13) are out of scope.
- 001's rule that Drive links can't be added as web sources stays. Drive files are added through this feature instead.
