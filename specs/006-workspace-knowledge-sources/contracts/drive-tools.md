# Drive Tool Calls: what 006 sends to Google's Drive MCP server

`lib/server/drive/client.ts`. Every call:

1. loads the tool row on the persona's Drive tool source and refuses it if missing, drifted or `off` (research R1);
2. charges `tool_execution`;
3. opens the client with `openSourceClient(db, ownerId, source)` (010 token refresh included);
4. calls `callToolWithTimeout(client, name, args)`;
5. closes the client in `finally`;
6. validates the result with zod. A result that doesn't match is a `drive_unexpected_response` error, with no body logged.

Errors map as:

| Condition                                        | Result                          |
| ------------------------------------------------ | ------------------------------- |
| `SignInNeededError` (`sourceSignInError`)        | `sign_in_needed` (pause)        |
| a 429, or a quota message                        | `drive_limit` (stop for now)    |
| "not found" or "permission denied" for a file id | `file_gone` (used by the check) |
| anything else                                    | `drive_unavailable`             |

## Read tools (indexing, checks, browsing)

| Purpose                     | Tool                | Arguments                                                                                         | Used fields                                                      |
| --------------------------- | ------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| First view of the picker    | `list_recent_files` | `{ orderBy: 'lastModified', pageSize: 25, excludeContentSnippets: true, pageToken? }`             | `id, title, mimeType, fileSize, viewUrl, modifiedTime, parentId` |
| Title search                | `search_files`      | `{ query: "title contains '<escaped>'", pageSize: 25, excludeContentSnippets: true, pageToken? }` | same                                                             |
| Folder children             | `search_files`      | `{ query: "parentId = '<folderId>'", pageSize: 100, excludeContentSnippets: true, pageToken? }`   | same                                                             |
| Folders for the save dialog | `search_files`      | `{ query: "mimeType = 'application/vnd.google-apps.folder' and parentId = '<id or root>'", … }`   | `id, title`                                                      |
| One file's state            | `get_file_metadata` | `{ fileId, excludeContentSnippets: true }`                                                        | `title, mimeType, fileSize, viewUrl, modifiedTime`               |
| Text to index               | `read_file_content` | `{ fileId, includeComments: false }`                                                              | `fileContent`, `textFormattingNotSupported`                      |

- **Query values** are escaped: a backslash before `\` and `'`. Ids must match `^[A-Za-z0-9_-]{10,200}$`, or the call is refused before sending.
- **Supported MIME types** (FR-004):
  - `application/vnd.google-apps.document`;
  - `application/pdf`;
  - `text/plain`;
  - `text/markdown`, and `text/x-markdown` or a `.md` extension.

  Folders (`application/vnd.google-apps.folder`) are browsable and never indexed. Everything else is "Not supported yet".

- **`view_url`** must be `https://` and is stored as given.
- **The indexing and check path calls only the tools in this table.** A test asserts that no other tool name is sent from `lib/server/drive/check.ts` or `lib/server/drive/index-file.ts` (SC-005).

## Write tool (document creation only)

| Purpose         | Tool          | Arguments                                                                                                                                                                                                                                                                                                                    |
| --------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A text document | `create_file` | `{ title, parentId?, contentMimeType: 'text/markdown', textContent }` (conversion on, so a Google Doc). Fallbacks, in order: `text/plain` with conversion; `text/markdown` with `disableConversionToGoogleType: true` (a `.md` file). The quickstart decides which is the default; the record stores the result's `mimeType` |
| A spreadsheet   | `create_file` | `{ title, parentId?, contentMimeType: 'text/csv', textContent: <CSV from the Markdown table> }` (conversion on, so a Google Sheet). Offered only when `DRIVE_SHEETS_ENABLED` is true after the quickstart confirms it                                                                                                        |

- **One call per claim** (research R8). Never retried: a timeout is recorded as `failed` with "Drive didn't confirm; check your Drive before trying again", since a file may exist.
- **No other write tool is called.** `create_file` takes no file id, so it can't overwrite (FR-021). `copy_file` is not used by 006.
- **Content size:** ≤ 001's file limit, and the owner text ≤ 50,000 characters.

## Sources section (FR-022)

Appended as Markdown:

```
## Sources

1. <source title> — <link if the source has one (URL, Drive view link)> — <location>
```

It lists each citation of the original content in marker order, deduplicated by source and location. It never includes ids, tokens or internal URLs.
