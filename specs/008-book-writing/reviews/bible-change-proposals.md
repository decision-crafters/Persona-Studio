# Story bible change review (008 US3, C-11; Q14)

Bible change tools stay off while `BOOK_BIBLE_PROPOSALS_REVIEWED = false` in
`lib/server/mcp/policy.ts`. It may be `true` only while **Outcome** below says
`passed`. A test (`tests/unit/book-bible-proposals-gate.test.ts`) ties the literal to
this record. Only a PR that links the passed review may change it.

## Scope

**What changes when it's on:** a fiction draft can call `propose_bible_change`. Each
call writes only a `book_proposals` row (`bible_change`, `proposed`) and shows a card.
Accepting the card writes exactly one new `story_bible_versions` row. Rejecting leaves
the bible unchanged. Owner-created entries and persona-import snapshots still write v1
directly as an owner action.

| PR   | Part                                                                                      | Touches approval / tools? |
| ---- | ----------------------------------------------------------------------------------------- | ------------------------- |
| this | PR5: story bible, continuity flags, persona import, bible proposal card; behind this gate | **yes (needs review)**    |

## What the reviewer should confirm

1. **A proposal writes no bible version.** The entry changes only after Accept.
2. **Reject writes nothing.** The current bible version is unchanged.
3. **Accept runs once.** A second or concurrent accept does not create another version.
4. **Each change is approved individually.** There is no "accept all" for bible flags
   or entries.
5. **Import is a snapshot.** Adding an existing persona as a character copies identity,
   voice, and values once. Later persona edits do not change the bible.
6. **Continuity flags point at a bible entry.** A planted contradiction is shown next
   to the passage with the entry it conflicts with. A flag cannot be recorded without
   a `bible_entry_id`.
7. **The bytes or payload match the card.** Accept refuses if the stored payload
   differs from the hash shown on the card.

## Record

| Field    | Value                                                                                           |
| -------- | ----------------------------------------------------------------------------------------------- |
| Reviewer | The owner, by a recorded GitHub comment review, per Q14. The author is an agent, so they differ |
| Reviews  | _pending — fill with the PR number and comment URL after the Q14 review_                        |
| Findings | _pending_                                                                                       |
| Outcome  | _pending_                                                                                       |
| Date     | _pending_                                                                                       |
