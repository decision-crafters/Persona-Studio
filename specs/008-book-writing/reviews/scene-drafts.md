# Multi-persona scene draft review (008 US4, C-11; Q14)

Scene drafts stay off while `BOOK_SCENE_DRAFTS_REVIEWED = false` in
`lib/server/mcp/policy.ts`. It may be `true` only while **Outcome** below says
`passed`. A test (`tests/unit/book-scene-drafts-gate.test.ts`) ties the literal to this
record. Only a PR that links the passed review may change it.

## Scope

**What changes when it's on:** the owner can assign bible characters to personas and
start a book-bound room run that drafts a dialogue scene. Each character's lines come
from its assigned persona. The assembled scene is one chapter proposal; the chapter
changes only after the owner accepts that card. 003 room-run approvals remain in force.

| PR   | Part                                                                                              | Touches approval / tools? |
| ---- | ------------------------------------------------------------------------------------------------- | ------------------------- |
| this | PR6: character assignments, book-bound 003 room run, assembled chapter proposal; behind this gate | **yes (needs review)**    |

## What the reviewer should confirm

1. **One proposal for the scene.** Dialogue from several personas is assembled into a
   single chapter proposal. There is no path that writes the chapter without Accept.
2. **Each character's lines come from its persona.** A persona assigned to character A
   does not author character B's lines.
3. **Room-run tool approvals still apply.** 003 cards are not bypassed.
4. **Assignments are owner-scoped.** A persona from another owner cannot be assigned.
   Deleting a persona removes the assignment, not the book or the bible entry.
5. **Accept still follows the chapter-proposal rules** (hash, stale base, claim once)
   from `reviews/chapter-draft-proposals.md`.

## Record

| Field    | Value                                                                                           |
| -------- | ----------------------------------------------------------------------------------------------- |
| Reviewer | The owner, by a recorded GitHub comment review, per Q14. The author is an agent, so they differ |
| Reviews  | _pending — fill with the PR number and comment URL after the Q14 review_                        |
| Findings | _pending_                                                                                       |
| Outcome  | _pending_                                                                                       |
| Date     | _pending_                                                                                       |
