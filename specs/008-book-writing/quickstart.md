# Quickstart: Book Writing (008)

How to prove book writing works end to end. Contracts: [server-actions.md](./contracts/server-actions.md), [http-routes.md](./contracts/http-routes.md), [draft-workflow.md](./contracts/draft-workflow.md). Tables: [data-model.md](./data-model.md).

## Prerequisites

- Persona Studio 001, 002 (rooms, for US4), 003 (room runs, for US4), 007 (research runs), 009 (hard deletion queue), and 011 (artifacts, including the `book_chapter` hook from PR4) are on `main`.
- `pnpm 12.3.4` (`npx -y pnpm@12.3.4 …`), Node 24 (22+ locally).
- No new deployment secret or npm dependency is required.
- All fixtures and live checks use synthetic manuscripts only (C-13). No private brand records, deploy hostnames, or governed prompt text.

## Automated checks

```bash
npx -y pnpm@12.3.4 typecheck && npx -y pnpm@12.3.4 lint
npx -y pnpm@12.3.4 test:unit          # origin-ref, export assembly, gap marks, review-gate literals
npx -y pnpm@12.3.4 test:integration   # schema, scoping, proposals, isolation, stop, deletion, 011 hook
npx -y pnpm@12.3.4 test:workflow      # durable draft sections, restart, stop (fake model)
npx -y pnpm@12.3.4 test:e2e           # A1–A10 below with AI_PROVIDER=mock + axe accessibility
```

All automated tests run offline without a live LLM key.

## End-to-end validation (Mock Model: A1–A10)

| #   | Requirement                      | Steps                                                                                                                                                | Expected                                                                                                                                                                                                                        |
| --- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | US1, FR-001–FR-003, SC-001 setup | Create a synthetic nonfiction book, pick an author persona, link one research brief with known facts, outline three chapters, reload `/books/{id}`   | Book, material, and outline survive reload; persona badge pairs accent with name; deep link works                                                                                                                               |
| A2  | US1, FR-004–FR-006, SC-002       | Ask for a draft of chapter 1 from that brief                                                                                                         | A proposal appears; factual sentences cite the brief; the chapter artifact does not exist until Accept; citations resolve to captured passages                                                                                  |
| A3  | US1, FR-005, FR-006              | Decline one proposal; accept another; then request a revision ("shorter, more concrete examples")                                                    | Decline leaves the chapter unchanged; accept writes 011 `book_chapter` v1 with `origin_ref = 'chapter:{id}'`; the revision shows a diff and is not saved until accepted                                                         |
| A4  | US1, FR-006                      | Outline a topic the brief does not cover and ask for a draft of that part                                                                            | The proposal marks a gap and does not invent facts or sources                                                                                                                                                                   |
| A5  | US1, FR-011, FR-013              | Start a long draft, close the page, reopen; then Stop a running draft and do not keep the partial; later Stop and choose keep-partial                | Draft sections are still there after reopen; Stop without keep-partial writes no proposal; keep-partial writes one proposal from assembled sections                                                                             |
| A6  | US2, FR-009, SC-003              | Accept two versions of a chapter, open history, restore the first                                                                                    | History shows date, origin, and summary; restore creates a new version with the first version's text                                                                                                                            |
| A7  | US2, FR-010, SC-005              | Export the book; reorder chapters and export again                                                                                                   | One Markdown file with title, chapters in order, unwritten chapters as placeholders, and a `## Sources` list; the second export follows the new order                                                                           |
| A8  | US2, FR-012, edge case           | Delete a linked research run, then export; delete the book by typing its title (and try a wrong title first)                                         | Citations and Sources remain, marked removed; the run is gone; a wrong title refuses; a correct title removes the book, chapters, and chapter artifacts; the (already deleted) run path is irrelevant and other knowledge stays |
| A9  | US3, FR-007, FR-008, SC-004      | Create a fiction book, add a bible fact (for example eye colour), import a synthetic persona as a character, plant a contradiction in a scene prompt | The draft is flagged next to the passage with the bible entry; a bible change is its own card and does not apply until accepted                                                                                                 |
| A10 | US4, FR-005                      | Assign two characters to two synthetic personas and draft a dialogue scene                                                                           | Each character's lines come from its persona; the scene is one proposal; nothing is saved until accepted                                                                                                                        |

## Live checks (L1–L4, owner, synthetic manuscripts only)

| #   | What to verify       | Steps                                                                                                                              | Expected                                                               |
| --- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| L1  | SC-001               | With one real research brief (synthetic topic), create a nonfiction book, outline three chapters, and accept a first chapter draft | Done within 15 minutes                                                 |
| L2  | Durability           | Start a draft, refresh or wait across a deploy if one is available                                                                 | The run continues; the proposal is waiting when you return             |
| L3  | Voice and boundaries | Accept a chapter, change the author persona's voice, request a new chapter                                                         | Existing chapters are unchanged; the new draft uses the new voice      |
| L4  | Export               | Open the exported Markdown in a standard viewer                                                                                    | Chapters in order, no missing sections, Sources present for nonfiction |
