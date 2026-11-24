# Bug Fix: Run round label shows the wrong total, and repeats after an owner message

- **Slug**: run-round-label-total
- **Fixed**: 2026-11-24
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

A run's round labels now always show the run's round limit ("round 2 of 6"). Each round is labelled once, at its first message, even when the owner's message lands in the middle of the round.

## Changes

| File | Change | Notes |
|------|--------|-------|
| `lib/server/rooms/runs/round-labels.ts` | added | Pure helpers `firstOfRunRounds` and `runRoundOf`. |
| `components/rooms/room-view.tsx` | modified | Works out the label positions once over `history`, and uses the limit for the total. |
| `tests/unit/room-run-round-labels.test.ts` | added test | Once per round, owner message mid-round, other rounds ignored, limit shown. |
| `tests/e2e/room-runs.spec.ts` | updated test | After the mid-run send and Stop, the stopped run's labels are unique and read "of 3". |

## Local Verification

- `pnpm typecheck` and `pnpm lint` pass; `pnpm test:unit` 435 passed.
- The e2e test runs in CI. The local build stops at the Next.js security-advisory check.

## Deviations from Assessment

- The total is always the round limit, including after the run ends. The assessment suggested showing the rounds done once a run has ended, but the issue asks for "round N of 6" throughout, and a run that ended early reports its round count in the run panel.
- Fixing the repeated label also removes the duplicate `id` it created in the DOM.

## Follow-ups

- Rerun quickstart V6 by hand once #202 and #205 are fixed.
