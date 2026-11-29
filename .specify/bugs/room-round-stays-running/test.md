# Bug Verification: Room round stays running after every member has answered

- **Slug**: room-round-stays-running
- **Tested**: 2026-11-29
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: verified

## Summary

The issue's reproduction (a four-persona round on a Vercel deployment) no longer reproduces on `main` at
846b9c4 (PR A #21 and PR B #22). After every member replied, the room unlocked by itself, a second message
was accepted without a `round_running` refusal, and that round closed too. The fix's tests pass, and the
deployment logged no errors for the room routes.

## Checks Performed

| Check                             | Command / Action                                                                                                                                                                                                  | Result             | Notes                                                                                                                                                                                                                                                                              |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reproduction (post-fix), deployed | Vercel production deployment `dpl_Goj9CTHoU6bSRH6nV8UZWFSg5tCw` (commit 846b9c4, Ollama Cloud): room of four synthetic personas (Example Dov, Cleo, Bram, Ada), Independent style, asked one question to everyone | pass               | All four replied (honest "sources don't cover that"; no knowledge uploaded). Stop disappeared and Discuss enabled within seconds of the last reply, without pressing Stop                                                                                                          |
| Next round accepted               | Sent a second message right after                                                                                                                                                                                 | pass               | All four answered; no `round_running` refusal; that round closed on its own too                                                                                                                                                                                                    |
| Draft outcome after rounds (#16)  | Pressed Draft outcome after round 2                                                                                                                                                                               | pass               | Draft appeared ("Drafted by Example Dov · judged from 4 replies"), editable summary; no silent revert                                                                                                                                                                              |
| New / updated tests               | `pnpm exec vitest run tests/unit/room-round-lock.test.ts tests/unit/request-signal.test.ts`                                                                                                                       | pass               | 2 files, 8 tests                                                                                                                                                                                                                                                                   |
| New integration tests             | `pnpm test:integration tests/integration/rooms-round-close.test.ts`                                                                                                                                               | pass               | 1 file, 5 tests                                                                                                                                                                                                                                                                    |
| Regression suite                  | Full unit, integration and e2e (`rooms.spec.ts`, `room-runs.spec.ts`)                                                                                                                                             | pass (at fix time) | Run for #21/#22: unit 677, integration 826, e2e 5 passed; CI green on both PRs. Not re-run today; `main` is unchanged since                                                                                                                                                        |
| Runtime errors on the deployment  | Vercel `get_runtime_errors` for the project                                                                                                                                                                       | pass               | No errors on `/api/rooms/[roomId]/turn`. One AI SDK warning on `outcome-draft` (Ollama doesn't support `responseFormat`; the draft still worked). A Blob "not configured" error on `/studio` belongs to the earlier deployment before the store was connected (separate open item) |

## Output Excerpts

```text
Test Files  2 passed (2)   Tests  8 passed (8)      # unit
Test Files  1 passed (1)   Tests  5 passed (5)      # integration
```

## Residual Risks

- A turn that hits the 50 s limit is saved as `stopped`, which looks the same as a Stop. This test had no slow turn.
- A process crash mid-turn in an ordinary round is still not healed automatically; Stop frees the room.
- Rooms already stuck on older deployments need one Stop.
- `/api/chat` has the same `maxDuration` risk for direct chat (follow-up in fix.md).
- Tested once, with one model (Ollama Cloud, `deepseek-v4.1-flash`), on the Pro plan.

## Recommendation

Close #15. The reproduction from the issue was exercised on a real Vercel deployment and no longer occurs;
the fix's tests pass. #16 (`draft-outcome-silent-revert`) did not reproduce in the same session. Close it
as fixed by #22 once its own fix and test notes are recorded.
