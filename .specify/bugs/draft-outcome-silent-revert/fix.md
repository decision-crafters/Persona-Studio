# Bug Fix: Draft outcome shows "Drafting…" then reverts with no draft and no error

- **Slug**: draft-outcome-silent-revert
- **Fixed**: 2026-11-29
- **Assessment**: ./assessment.md
- **Status**: partial. The likely cause (hypothesis 1, the page's lock disagreeing with the server's) is
  fixed by the #15 work, PR A #21 and PR B #22, both merged. Remediation steps 2 to 4 are not applied.

## Summary

No code change was made for this bug on its own. The assessment's leading hypothesis was the #15 coupling:
the page unlocked **Draft outcome** while the server still held the round, so the draft request was
refused. The #15 fix removes that state from both sides. The server now closes rounds reliably (#21), and
the page stays locked ("Finishing the round…") until fresh server data shows the round closed (#22). Since
`canDraft` is `!locked && hasReplies`, **Draft outcome** can no longer be pressed while the server holds a
round.

## Changes

| File                                   | Change         | Notes                                                                                                                                                                              |
| -------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `components/rooms/room-view.tsx`       | modified (#22) | `finishing` state keeps `round` set, so `locked` stays true until the server's round closes (`finishingStep` in `lib/chat/room-round-lock.ts`); `canDraft={!locked && hasReplies}` |
| `lib/chat/room-round-lock.ts`          | added (#22)    | the wait / release / stuck decision                                                                                                                                                |
| `app/api/rooms/[roomId]/turn/route.ts` | modified (#21) | the turn's completion runs inside `after()`, so the round actually closes on Vercel                                                                                                |
| `lib/server/rooms/turn.ts`             | modified (#21) | a refused slot is ended as failed, so the round still completes                                                                                                                    |
| `components/rooms/outcome-panel.tsx`   | not changed    | still relies on `router.refresh()` to show a new draft; the alert is still an unstyled `<p role="alert">`                                                                          |

## Tests Added or Updated

From #22 and #21 (see `../room-round-stays-running/fix.md`):

- `tests/unit/room-round-lock.test.ts`: the room stays locked until fresh data shows the round closed.
- `tests/integration/rooms-round-close.test.ts`: rounds close on the route path and after a refused slot.
- `tests/e2e/room-runs.spec.ts` "…drafts an outcome" and `tests/e2e/rooms.spec.ts`: pass with the new lock.

No test was added for this bug's own acceptance items (the visible failure alert with `MOCK_FAIL_DRAFT`, a
disabled button with "wait for the round" text, or a draft that shows without the refresh).

## Local Verification

- With #21 and #22: unit 677, integration 826, e2e `rooms.spec.ts` + `room-runs.spec.ts` 5 passed; CI green.
- Deployed check, 2026-11-29 (commit 846b9c4): after two four-persona rounds closed on their own, **Draft
  outcome** produced a draft ("Drafted by Example Dov · judged from 4 replies") within about 10 s. The
  symptom did not reproduce.

## Deviations from Assessment

- The fix came from the #15 work rather than a change for this bug. The page's lock now follows the
  server's round through `finishing`, not by adding `room.activeRound` to `locked` as step 1 proposed.
  The effect is the same: the button is disabled while the server holds a round.
- Step 1's "Wait for the round to end, or stop it" text next to the button was not added. The room's
  status line says "Finishing the round…", or "This round hasn't closed yet. Stop it to carry on." after
  90 s.

## Follow-ups

Remaining remediation, for a later small PR if the owner wants it (not needed for the reported symptom):

- Step 2: show the returned `OutcomeDraftDTO` at once, rather than waiting for `router.refresh()`.
- Step 3: style the alert with destructive tokens, and map `round_running` and a 504 to specific messages.
- Step 4: give the drafter a timeout below `maxDuration`, so a slow model is logged instead of killed.
- Tests: an e2e for the `MOCK_FAIL_DRAFT` alert and retry (legacy #204 non-regression), and an
  integration test that `draftOutcome` returns `round_running` while `activeRoundId` is set.
- Ollama logs "responseFormat is not supported" on `outcome-draft`; the JSON recovery from #204 handles it.
