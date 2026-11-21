/**
 * Approving a research source into knowledge (007 US2, research R12) is on: the owner's
 * Q14 review passed (#145, 2026-11-21), recorded in `specs/007-research-runs/reviews/source-proposals.md`. A test
 * (`tests/unit/research-proposal-review.test.ts`) ties this literal to that record; only
 * a PR that links the passed review may change it. Rejecting needs no review: it changes
 * nothing lasting.
 */
export const SOURCE_PROPOSALS_REVIEWED = true;
