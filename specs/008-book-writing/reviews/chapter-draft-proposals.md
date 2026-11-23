# Chapter draft proposal review (008 US1, C-11; Q14)

Chapter draft and revision tools stay off while
`BOOK_CHAPTER_PROPOSALS_REVIEWED = false` in `lib/server/mcp/policy.ts`. It may be
`true` only while **Outcome** below says `passed`. A test
(`tests/unit/book-chapter-proposals-gate.test.ts`) ties the literal to this record.
Only a PR that links the passed review may change it.

## Scope

**What changes when it's on:** a `book_draft` run can call `propose_chapter_draft` or
`propose_chapter_revision`. Each call writes only a `book_proposals` row (`proposed`)
and shows a card. Accepting the card creates the 011 `book_chapter` artifact (`v1`) or
appends `vN+1` once, with `origin_ref = 'chapter:{chapterId}'`. Rejecting writes no
artifact version. Stopped drafts propose nothing unless the owner asks to keep the
partial text.

| PR   | Part                                                                                               | Touches approval / tools? |
| ---- | -------------------------------------------------------------------------------------------------- | ------------------------- |
| PR1  | Schema and owner-scoped repository                                                                 | no                        |
| PR2  | Books workspace, material, outline                                                                 | no                        |
| this | PR3: draft workflow, proposal tools, the approval card, and `decideBookProposal`; behind this gate | **yes (needs review)**    |

## What the reviewer should confirm

1. **A proposal writes no chapter artifact.** `propose_chapter_draft` and
   `propose_chapter_revision` insert only `book_proposals` with status `proposed`. The
   011 artifact appears only after Accept.
2. **Reject writes nothing.** The proposal becomes `rejected`. No version is created.
3. **Accept runs once.** The decision claims `proposed` with one conditional update. A
   second accept, including a concurrent one, does not create another version.
4. **The bytes match the card.** Accept hashes the stored proposal file and refuses if
   it differs from the hash shown when the card was created.
5. **A stale revision does not overwrite.** If the chapter's current artifact version
   is no longer the `base_version` on the card, accept does not write a version and
   tells the owner the chapter has changed since the draft started.
6. **A run cannot flood proposals.** At most three book proposals are accepted in one
   reply, counted before any await. Text planted in material cannot raise that cap.
7. **Citations and gaps.** Nonfiction factual claims cite linked material; a gap is
   marked instead of inventing facts or sources. Citations resolve after a linked run
   is deleted.
8. **Stop is safe.** A stopped draft writes no proposal unless the owner confirms
   keep-partial. Closing the browser does not stop the run, and the proposal is
   waiting when they return.
9. **Linked material is not copied** into the author persona's knowledge, and a draft
   cannot read unlinked knowledge from another persona.

## Record

| Field    | Value                                                                                           |
| -------- | ----------------------------------------------------------------------------------------------- |
| Reviewer | The owner, by a recorded GitHub comment review, per Q14. The author is an agent, so they differ |
| Reviews  | _pending — fill with the PR number and comment URL after the Q14 review_                        |
| Findings | _pending_                                                                                       |
| Outcome  | _pending_                                                                                       |
| Date     | _pending_                                                                                       |
