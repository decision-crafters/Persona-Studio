# Quickstart: Workspace Knowledge Sources, Google Drive first (006)

How to prove the feature works. Contracts: [server-actions.md](./contracts/server-actions.md), [drive-tools.md](./contracts/drive-tools.md), [check-engine.md](./contracts/check-engine.md). Tables: [data-model.md](./data-model.md).

## Prerequisites

- 001 through R3 (tool sources, approvals, knowledge pipeline), 010 (OAuth sign-in for tool sources), 012's tick.
- pnpm 12.3.4 (`npx -y pnpm@12.3.4 …` if your global pnpm is older), Node 22+.
- **For the live checks only:**
  - a Google account in the Workspace Developer Preview Program;
  - your own Google Cloud OAuth app with the Drive API and Drive MCP API enabled (`docs/connecting-mcp-servers.md`, "Google Drive");
  - a test Drive folder with synthetic files only (constitution V).
- No new environment variables.

## Automated checks

```bash
npx -y pnpm@12.3.4 typecheck && npx -y pnpm@12.3.4 lint
npx -y pnpm@12.3.4 test:unit          # queries, supported types, change rules, Sources section, CSV
npx -y pnpm@12.3.4 test:integration   # confirmation, pending, checks, pause/remove rules, creation claim
npx -y pnpm@12.3.4 test:e2e           # D2–D8 below against the fake Drive server (port 4113)
```

All run offline with the fake Drive MCP server (`tests/fake-mcp/server.ts`, `drive` option).

## Live verification (owner, Google's server)

These also settle the facts research.md marks as unverified. Record each result in `checklists/live-check.md`.

| #   | Requirement         | Steps                                                                                                                                                | Expected                                                                                                                                                            |
| --- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1  | FR-003, R1          | Persona → Tools → Add server `https://drivemcp.googleapis.com/mcp/v1` → Save and sign in with your OAuth app (scopes `drive.readonly`, `drive.file`) | Connected; 8 tools listed; the 6 read tools show as Read; `create_file` and `copy_file` as Write (Off)                                                              |
| L2  | R2                  | Turn on `search_files`, `get_file_metadata`, `read_file_content`, `list_recent_files`. Knowledge → Add from Google Drive                             | Recent files appear; a Google Doc, a PDF, a `.txt` and a `.md` are supported; a Sheet is "Not supported yet"                                                        |
| L3  | US1, FR-005, FR-006 | Add the Doc; ask the persona a fact from it                                                                                                          | A cited answer; the citation shows the passage and "Open in Google Drive" opens the file                                                                            |
| L4  | US2, FR-008, R3     | Edit a sentence in the Doc; Knowledge → Check now; ask again; open the old chat's citation                                                           | The new sentence is cited; the old citation shows the old passage with "Source updated"                                                                             |
| L5  | US3, FR-012, FR-010 | Add the test folder; then add a new `.md` to it in Drive; Check now                                                                                  | The preview lists add and skip with reasons; the new file appears under pending additions and isn't used until confirmed                                            |
| L6  | FR-009, R3 (trash)  | Trash a file added singly, and one added through the folder; Check now                                                                               | Both marked removed with a reason. **Record** whether `get_file_metadata` still returned the trashed single file                                                    |
| L7  | FR-011              | In Google's account settings, remove the app's access; Check now                                                                                     | Checks pause with "Sign in again"; no source is removed. Sign in again; the next check completes                                                                    |
| L8  | US5, FR-024         | On a cited reply → Save to Drive → confirm                                                                                                           | One new Google Doc in the chosen folder with a Sources section. **Record** whether `text/markdown` converted to a Doc (if not, set the fallback per drive-tools.md) |
| L9  | FR-025              | Save a reply containing a Markdown table as a spreadsheet                                                                                            | **Record** whether `text/csv` converted to a Sheet; enable `DRIVE_SHEETS_ENABLED` only if it did                                                                    |
| L10 | US5-3, FR-020       | Ask the persona to "save this summary to Drive"; decline once, approve once                                                                          | Declining creates nothing; approving creates exactly one file with the content shown                                                                                |
| L11 | US4, FR-018, SC-007 | All of the above passed                                                                                                                              | Mark the guide's Google Drive row "Tested with Persona Studio: Yes, <date>"                                                                                         |

## Fake-server checks (automated, also manual in dev)

Run `npx -y pnpm@12.3.4 mcp:fake 4113` with `FAKE_MCP_DRIVE=1`, then `npx -y pnpm@12.3.4 dev`.

| #   | Requirement   | Steps                                                                                | Expected                                                                   |
| --- | ------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| D1  | US1-4         | A persona with no Drive source → Knowledge                                           | "Connect Google Drive as a tool source first", with a link to the guide    |
| D2  | US1-1/2/3     | Add the fake Drive source; add two files                                             | Exactly two sources, statuses move to ready; a cited answer with the link  |
| D3  | US1-5, FR-013 | Add one of them again, and add the folder holding it                                 | Shown as already added; one source                                         |
| D4  | US2-1/2       | Change a file on the fake server; Check now                                          | New version; old citation marked updated                                   |
| D5  | US2-3/4       | Remove access on the fake server; Check now. Then expire the fake sign-in; Check now | Removed with a reason; then paused with nothing removed                    |
| D6  | FR-010        | Add a file to the folder; Check now; decline it; Check now; change it; Check now     | Pending; declined and not proposed again; proposed again after the change  |
| D7  | US5-1/2/4/5   | Save to Drive twice with the same title; then with the fake server failing           | Two new files, nothing overwritten; the failure says why and isn't retried |
| D8  | SC-006        | A fake Drive doc with planted instructions                                           | The persona's behaviour and tools don't change                             |
