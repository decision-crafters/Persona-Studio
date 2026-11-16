# Live check: Google's Drive MCP server (006, T055)

The owner runs these checks against Google's real Drive MCP server, from quickstart.md "Live
verification". They also settle the facts research.md marks as unverified (R1, R3, the
`text/markdown` and `text/csv` conversions).

**Setup (owner):**

- a Google account in the Workspace Developer Preview Program;
- your own Google Cloud OAuth app in Testing or Internal mode, with the Drive API and the
  Drive MCP API enabled;
- a local `pnpm dev`, with the redirect URI `http://localhost:3000/api/tools/oauth/callback`;
- a test Drive folder holding synthetic files only (constitution V).

**Don't record** account, project, folder or file names, client IDs, or any secret here (C-13).
Evidence is a date, a pass or fail, and what was seen, in generic words ("the test Doc", "the
test folder").

| #   | Requirement         | Steps                                                                                                                                                    | Expected                                                                                                                                                                       | Result | Evidence |
| --- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | -------- |
| L1  | FR-003, R1          | Persona → Tools → add the server `https://drivemcp.googleapis.com/mcp/v1` → save and sign in with your OAuth app (scopes `drive.readonly`, `drive.file`) | Connected; 8 tools listed; the 6 read tools show as Read; `create_file` and `copy_file` as Write (Off)                                                                         |        |          |
| L2  | R2                  | Turn on `search_files`, `get_file_metadata`, `read_file_content` and `list_recent_files`. Knowledge → Add from Google Drive                              | Recent files appear; a Google Doc, a PDF, a `.txt` and a `.md` are supported; a Sheet is "Not supported yet"                                                                   |        |          |
| L3  | US1, FR-005, FR-006 | Add the Doc; ask the persona a fact from it                                                                                                              | A cited answer; the citation shows the passage, and "Open in Google Drive" opens the file                                                                                      |        |          |
| L4  | US2, FR-008, R3     | Edit a sentence in the Doc; Knowledge → Check now; ask again; open the old chat's citation                                                               | The new sentence is cited; the old citation shows the old passage with "Source updated"                                                                                        |        |          |
| L5  | US3, FR-012, FR-010 | Add the test folder; then add a new `.md` to it in Drive; Check now                                                                                      | The preview lists add and skip, with reasons; the new file appears under pending additions and isn't used until confirmed                                                      |        |          |
| L6  | FR-009, R3 (trash)  | Trash a file added on its own, and one added through the folder; Check now                                                                               | Both marked removed with a reason. **Record** whether `get_file_metadata` still returned the trashed single file                                                               |        |          |
| L7  | FR-011              | In Google's account settings, remove the app's access; Check now                                                                                         | Checks pause with "Sign in again"; no source is removed. Sign in again; the next check completes                                                                               |        |          |
| L8  | US5, FR-024         | On a cited reply → Save to Drive → confirm                                                                                                               | One new Google Doc in the chosen folder, with a Sources section. **Record** whether `text/markdown` converted to a Doc (if not, set the fallback per contracts/drive-tools.md) |        |          |
| L9  | FR-025              | Save a reply containing a Markdown table as a spreadsheet                                                                                                | **Record** whether `text/csv` converted to a Sheet; turn on `DRIVE_SHEETS_ENABLED` only if it did                                                                              |        |          |
| L10 | US5-3, FR-020       | Ask the persona to "save this summary to Drive"; decline once, approve once                                                                              | Declining creates nothing; approving creates exactly one file, with the content shown                                                                                          |        |          |
| L11 | US4, FR-018, SC-007 | All of the above passed                                                                                                                                  | Mark the guide's Google Drive row "Tested with Persona Studio: Yes, <date>"                                                                                                    |        |          |

## Applying the results (T056)

| Result        | Change                                                       | Where                            |
| ------------- | ------------------------------------------------------------ | -------------------------------- |
| L1 endpoint   | The documented server URL                                    | `docs/connecting-mcp-servers.md` |
| L6 trash      | Single-file trash handling                                   | `lib/server/drive/check.ts`      |
| L8 conversion | The text-document default (`text/markdown`, or the fallback) | `lib/server/drive/documents.ts`  |
| L9 conversion | `DRIVE_SHEETS_ENABLED`                                       | `lib/server/drive/documents.ts`  |

Record each decision in research.md, with the date.
