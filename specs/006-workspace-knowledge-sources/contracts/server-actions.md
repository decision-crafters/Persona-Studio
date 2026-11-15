# Server Actions (`'use server'`): Drive knowledge and documents

All live in `lib/server/actions/drive.ts`, wrapped in `withOwner()`. Services live in `lib/server/drive/` and take `(db, ownerId, input)`.

`toolSourceId` is always one of the persona's tool sources that 006 recognizes as Drive (it lists `search_files`, `get_file_metadata` and `read_file_content`; research R1). Anything else is `invalid_input`.

## Browsing and adding (US1, US3)

| Action                 | Input                                                        | Output                                                          | Notes                                                                                                                                                                                           |
| ---------------------- | ------------------------------------------------------------ | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `listDriveToolSources` | `{ personaId }`                                              | `{ sources: DriveToolSourceOption[] }`                          | Recognized Drive sources with their status (connected, needs sign-in, drifted). Empty → the panel shows "Connect Google Drive as a tool source first" with a link to the guide (US1 scenario 4) |
| `browseDrive`          | `{ personaId; toolSourceId; folderId?; query?; pageToken? }` | `{ items: DriveItemDTO[]; nextPageToken? }`                     | No folder and no query → recent files (`list_recent_files`). A folder → its children; a query → title search (drive-tools.md). Each item says `supported`, `alreadyAdded`, and a `skipReason`   |
| `previewDriveFolder`   | `{ personaId; toolSourceId; folderId }`                      | `{ add: DriveItemDTO[]; skip: DriveItemDTO[]; total: number }`  | Direct children, all pages. `invalid_input` with the limit when there are more than 200 supported files (FR-012)                                                                                |
| `addDriveFiles`        | `{ personaId; toolSourceId; fileIds: string[] (1–50) }`      | `{ added: string[]; skipped: {fileId; reason}[] }`              | One `file` selection per file; one source per supported file not already added; each charged to `source_ingest` and the 200-source limit. Indexing is queued (001 statuses)                     |
| `addDriveFolder`       | `{ personaId; toolSourceId; folderId; confirm: true }`       | `{ selectionId; added: string[]; skipped: {fileId; reason}[] }` | Re-lists the folder on the server; adds what the preview showed                                                                                                                                 |
| `removeDriveSelection` | `{ selectionId }`                                            | `{ removed: string[] }`                                         | Removes memberships; sources with no remaining membership are removed (FR-013)                                                                                                                  |

## Pending additions (FR-010)

| Action                    | Input                                                                   | Output                                       | Notes                                                                                                                                                                        |
| ------------------------- | ----------------------------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `listPendingDriveFiles`   | `{ personaId }`                                                         | `{ pending: DrivePendingDTO[] }`             |                                                                                                                                                                              |
| `decidePendingDriveFiles` | `{ personaId; ids: string[] (1–50); decision: 'confirm' \| 'decline' }` | `{ decided: string[]; conflicts: string[] }` | Each id is claimed with `UPDATE … WHERE status='pending'`; ids already decided come back in `conflicts`. `confirm` creates the source and membership in the same transaction |

## Checks (US2)

| Action                      | Input                             | Output                      | Notes                                                                                                                    |
| --------------------------- | --------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `checkDriveNow`             | `{ personaId }`                   | `{ checkId; outcome }`      | Charged to `drive_check`. Runs the check engine with `trigger: 'manual'`; `conflict` while another check holds the lease |
| `setDriveAutoCheck`         | `{ personaId; enabled: boolean }` | `{ enabled; nextCheckAt? }` | On: `next_check_at = now`. Off: NULL (FR-007)                                                                            |
| `getDriveStatus`            | `{ personaId }`                   | `DriveStatusDTO`            | Last checks, pause reason, pending count, removed rows                                                                   |
| `dismissRemovedDriveSource` | `{ sourceId }`                    | `{ sourceId }`              | Hides a removed row; the snapshot rules of 001 are unchanged                                                             |

## Documents (US5)

| Action                        | Input                                                                                                                             | Output                                                                                  | Notes                                                                                                                                                                                                                                                                               |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prepareDriveDocument`        | `{ personaId; toolSourceId; origin: 'reply' \| 'brief' \| 'owner_text'; messageId? ; runId?; text?; docType?: 'doc' \| 'sheet' }` | `DriveDocumentPreviewDTO`                                                               | Builds the content on the server (the reply's text, the brief, or the owner's text ≤ 50,000 characters) plus the Sources section from its citations; stores it with its hash as `prepared`. `sheet` only when the content has a Markdown table and sheets are enabled (research R8) |
| `confirmDriveDocument`        | `{ creationId; title (1–200); parentId?: string \| null }`                                                                        | `{ creationId; status; viewUrl?; createdAs?: 'doc' \| 'sheet' \| 'text_file'; error? }` | Claims `prepared → creating` once (`conflict` otherwise), calls `create_file` once with the stored content, records the result. Never retried                                                                                                                                       |
| `decideDriveDocumentProposal` | `{ creationId; decision: 'approve' \| 'decline' }`                                                                                | `DriveDocumentPreviewDTO \| { status: 'declined' }`                                     | For `propose_drive_document` cards: `approve` moves `proposed → prepared` and returns the preview for confirmation. **Q14 review**                                                                                                                                                  |
| `listDriveFolders`            | `{ personaId; toolSourceId; parentId?; pageToken? }`                                                                              | `{ folders: DriveItemDTO[]; nextPageToken? }`                                           | The folder picker in the save dialog                                                                                                                                                                                                                                                |

## Built-in tool for personas (US5 scenario 3)

`propose_drive_document({ title, content, folderId? })`: offered to a persona only when it has a recognized Drive tool source with `create_file` not `off`.

- It writes a `proposed` creation with the Sources section built on the server from the current message's citations, and returns `{ proposed: true }` to the model.
- It never creates a file itself.
- The card shows the title, folder and full content; approving opens the same confirm step.

This changes approval behaviour, so its PR needs the owner's recorded GitHub review (Q14).

## Errors

001's codes. Drive problems reach the owner as hints:

- `sign_in_needed`: from 010, reconnect in the Tools tab;
- `drive_tool_drifted`: accept the change in the Tools tab;
- `drive_tool_off`: turn the named tool on;
- `drive_limit`: Drive's rate limit or quota, try again later.

No Drive response body, token or credential is ever returned.
