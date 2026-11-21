# Quickstart: Artifacts (011)

How to prove Artifacts works end to end. Contracts: [server-actions.md](./contracts/server-actions.md), [http-routes.md](./contracts/http-routes.md), [notion-tools.md](./contracts/notion-tools.md). Tables: [data-model.md](./data-model.md).

## Prerequisites

- Persona Studio 001, 007 (research runs), 009 (hard deletion queue), and 010 (OAuth tool sources) are merged on `main`.
- `pnpm 12.3.4` (`npx -y pnpm@12.3.4 …`), Node 24 (22+ locally).
- No new deployment secret or npm dependency is required.
- For live Notion checks only: a Notion account connected as a tool source (`https://mcp.notion.com/mcp`, OAuth through 010) with `notion-create-pages` set to `Needs approval`.

## Automated checks

```bash
npx -y pnpm@12.3.4 typecheck && npx -y pnpm@12.3.4 lint
npx -y pnpm@12.3.4 test:unit          # diff, safe filename, Notion recognition, Sources section
npx -y pnpm@12.3.4 test:integration   # schema, scoping, proposal claims, deletion drain, fake Notion MCP
npx -y pnpm@12.3.4 test:e2e           # A1–A8 below with AI_PROVIDER=mock + axe accessibility
```

All automated tests run offline without a real Notion account or live LLM key.

## End-to-end validation (Fake MCP & Mock Model: A1–A8)

| #   | Requirement         | Steps                                                                                                                                                                   | Expected                                                                                                                                                                |
| --- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | US1, FR-001/002     | Create synthetic Markdown and PDF artifacts across two personas; visit `/artifacts` and filter by persona and by type                                                   | List updates accurately; persona badges pair accent color with persona name; direct `/artifacts/[id]` URL survives reload                                               |
| A2  | US1, FR-004, SC-003 | Open a cited Markdown artifact; remove the underlying knowledge source; reload `/artifacts/[id]` and open the citation                                                  | Passage and context stay readable and highlighted, marked `removed`                                                                                                     |
| A3  | US2, FR-007, C-11   | In chat, trigger `propose_artifact` (new) and `propose_artifact_revision` (revise); inspect card before approving; decline one, approve another                         | Declined proposal writes nothing; revision card shows before/after diff; approved proposal creates `v1` / `v2` once                                                     |
| A4  | US2, FR-005/006     | On an artifact with `v1` and `v2`, open Version History, compare `v1` vs `v2`, then restore `v1`                                                                        | Line diff highlights changes accurately; restore creates immutable `v3` matching `v1`                                                                                   |
| A5  | US3, FR-010         | Download a Markdown artifact (`includeSources=1`) and a PDF artifact                                                                                                    | Response sends `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, and valid bytes                                |
| A6  | US3, FR-011, D3     | Confirm permanent deletion of a multi-version artifact (including one test with simulated Blob failure)                                                                 | Rows vanish immediately; Blob files are deleted, or stay in `pending_file_deletions` and clear on the next drain; linked research run stays intact                      |
| A7  | US4, FR-012         | Complete a mock 007 research run, click "Save to Artifacts" on the brief, then click again                                                                              | First click creates `research_brief` artifact with `research_citations` snapshotted; second click opens the same artifact without duplicating                           |
| A8  | US5, FR-014, C-11   | Connect fake Notion MCP (`FAKE_MCP_NOTION=1`), open a cited artifact, click "Save to Notion", pick a parent page, preview, and confirm (test concurrent double-confirm) | Preview shows exact Markdown + `## Sources`; fake Notion receives exactly one `notion-create-pages` call (`notion-update-page` never called); created page URL displays |

## Live Notion checks (L1–L4, owner with real Notion OAuth)

| #   | What to verify                            | Steps                                                                                                                                                                                 | Expected                                                                                                    |
| --- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| L1  | Recognition & search (Q12)                | Connect `https://mcp.notion.com/mcp` via 010 OAuth; set `notion-search`, `notion-fetch` (`Needs approval` or read), and `notion-create-pages` (`Needs approval`); open Save to Notion | Tool source is recognized; `searchNotionParents` returns accessible pages/databases with IDs and titles     |
| L2  | Create under parent page                  | Save a synthetic research brief to a chosen test Notion page                                                                                                                          | One new child page created with Markdown body and `## Sources`; `created_page_url` opens the Notion page    |
| L3  | Create without parent (private/top-level) | Save a synthetic Markdown artifact with parent unset (if workspace permits)                                                                                                           | Confirm whether `notion-create-pages` creates a private draft/page or requires a parent ID; record behavior |
| L4  | Expired sign-in & drift                   | Revoke Notion OAuth or turn off `notion-create-pages`, then try Save to Notion                                                                                                        | Refused cleanly before calling Notion, with prompt to reconnect or enable in Tools tab                      |
