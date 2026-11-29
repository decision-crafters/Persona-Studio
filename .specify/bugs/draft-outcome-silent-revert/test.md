# Bug Verification: Draft outcome shows "Drafting…" then reverts with no draft and no error

- **Slug**: draft-outcome-silent-revert
- **Tested**: 2026-11-29
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: partial

## Summary

The reported symptom did not reproduce on a Vercel deployment of `main` at 846b9c4 (#21 and #22). After
two four-persona rounds closed, **Draft outcome** produced a draft. The result is partial, not verified:
the issue's original failure was never reproduced before the fix, so the cause is inferred (hypothesis 1).
Its other acceptance items (a styled, specific failure message; a retry after a failed draft) were not
exercised and have no tests yet.

## Checks Performed

| Check                                                        | Command / Action                                                                                                                                                         | Result        | Notes                                                                                                                                                     |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reproduction (post-fix), deployed                            | Production deployment `dpl_Goj9CTHoU6bSRH6nV8UZWFSg5tCw` (Ollama Cloud): room of four synthetic personas, two rounds, then **Draft outcome** with Example Dov as drafter | pass          | "Drafting…", then a draft group appeared within about 10 s ("Drafted by Example Dov · judged from 4 replies"), with an editable summary. No silent revert |
| Draft blocked while the server holds a round                 | Not exercised on the deployment                                                                                                                                          | not-run       | Covered indirectly: `canDraft={!locked && hasReplies}` and the lock test below                                                                            |
| Lock tests from the #15 fix                                  | `pnpm exec vitest run tests/unit/room-round-lock.test.ts`                                                                                                                | pass          | 5 tests; the page stays locked until fresh data shows the round closed                                                                                    |
| Round-close tests from the #15 fix                           | `pnpm test:integration tests/integration/rooms-round-close.test.ts`                                                                                                      | pass          | 5 tests                                                                                                                                                   |
| Existing draft e2e                                           | `tests/e2e/room-runs.spec.ts` "…drafts an outcome", `tests/e2e/rooms.spec.ts`                                                                                            | pass (at #22) | 5 passed locally; CI green. Not re-run today; `main` unchanged since                                                                                      |
| Failed draft shows an alert and can be retried (legacy #204) | e2e with a `MOCK_FAIL_DRAFT` drafter                                                                                                                                     | not-run       | No such test exists yet (fix.md follow-ups)                                                                                                               |
| Runtime errors                                               | Vercel `get_runtime_errors` for the project                                                                                                                              | pass          | No errors on `/api/rooms/[roomId]/outcome-draft`; one AI SDK warning that Ollama doesn't support `responseFormat`; the draft still succeeded              |

## Output Excerpts

```text
Test Files  2 passed (2)   Tests  8 passed (8)      # unit (room-round-lock + request-signal)
Test Files  1 passed (1)   Tests  5 passed (5)      # integration (rooms-round-close)
```

## Residual Risks

- The original failure wasn't captured (no network response, no deployed commit), so hypotheses 2 to 4
  (a 200 that the refresh doesn't render, a missed alert, a platform timeout) are not ruled out.
- A slow drafter can still be cut off at 60 s, with a generic message and nothing logged.
- The failure alert is still unstyled and far down the page.

## Recommendation

Close #16 as fixed by #21 and #22. The reported symptom no longer occurs on a deployment and the likely
cause is removed. Track the remaining remediation (fix.md follow-ups: draft shown without the refresh,
styled and specific errors, drafter timeout, and the two tests) as a separate, lower-priority issue.
