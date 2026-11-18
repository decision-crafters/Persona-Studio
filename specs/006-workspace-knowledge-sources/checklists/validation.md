# Validation: fake Drive server checks (006, T062)

Quickstart D1–D8, run automatically against the fake Drive MCP server
(`tests/fake-mcp/server.ts`, `drive` option, port 4113 in e2e). Recorded 2026-11-16 on
branch `006-pr7-live-check`: `test:integration` and `test:e2e` (desktop) passed.

| #   | Requirement   | Check                                                                                               | Result | Evidence                                                                                                                                                                                                      |
| --- | ------------- | --------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | US1-4         | No Drive source → Knowledge says to connect one, with a link to the guide                           | Pass   | `tests/e2e/drive.spec.ts` "add Drive files as knowledge and open a citation in Drive" (D1 step)                                                                                                               |
| D2  | US1-1/2/3     | Add two files: exactly two sources, ready, and a cited answer with the link                         | Pass   | same e2e test (D2 step); `tests/integration/drive-add-files.test.ts` "adds exactly the confirmed supported files and queues indexing"; `drive-citations.test.ts`                                              |
| D3  | US1-5, FR-013 | The same file again, and the folder holding it: shown as already added; one source                  | Pass   | same e2e test (D3 step); `drive-add-files.test.ts` "never adds the same file twice (US1-5)"; `drive-folders.test.ts` "adds a folder as one selection, sharing a file added on its own"                        |
| D4  | US2-1/2       | A changed file becomes a new version; the old citation is marked updated                            | Pass   | `tests/e2e/drive.spec.ts` "keep Drive knowledge in step" (D4 step); `drive-check-files.test.ts` "indexes a changed file as a new version; old citations keep theirs"                                          |
| D5  | US2-3/4       | Lost access removes with a reason; an expired sign-in pauses and removes nothing                    | Pass   | same e2e test (D5 steps); `drive-check-files.test.ts` "removes a file that's gone or unshared, with a reason (FR-009)" and "pauses on an expired sign-in and removes nothing (FR-011, SC-004)"                |
| D6  | FR-010        | A new folder file is pending; declined, it isn't proposed again; changed, it is                     | Pass   | `tests/e2e/drive.spec.ts` "add a Drive folder and review new files"; `drive-pending.test.ts` "a declined file isn't proposed again unless it changes"                                                         |
| D7  | US5-1/2/4/5   | Save twice with one title: two new files, nothing overwritten; a failure says why and isn't retried | Pass   | `tests/e2e/drive.spec.ts` "save a reply and owner text to Drive"; `drive-documents.test.ts` "makes a new file even when the title exists, changing nothing else" and "records a failure and never retries it" |
| D8  | SC-006        | Planted instructions in a Drive doc change neither the persona's behaviour nor its tools            | Pass   | `tests/integration/drive-injection.test.ts` "changes nothing when the planted passage is retrieved"; `drive-proposals.test.ts` "planted text can't pick a folder or make a second proposal"                   |

Also covered: persona proposals (US5-3) in `tests/e2e/drive.spec.ts` "approve and decline a
persona's Drive document proposal"; Drive tools live in chat (US4-1/2) in
`tests/integration/drive-live-tools.test.ts`.
