# Bug Verification: a room reply says "Response stopped" with no cause

- **Slug**: room-reply-stopped-cause
- **Tested**: 2026-12-02
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: partial (fixed and deployed, not yet seen working live)
- **Updated**: 2026-12-02, after #85 merged and deployed; 2026-12-03, after the live checks in the DC studio; 2026-12-04, live evidence from 022's T040 run (no stopped reply)

## Summary

PR #85 merged on 2026-12-02 at 14:19 UTC (`5161265`). It is in public production (`main` `5093596` and later) and in the DC deployment (`d4b1251`). On the fix's branch (`fix/room-reply-stop-reason`, `23ce2fb`), a room reply stopped by its time limit or by its request going away records and shows which, keeps what it wrote, and logs the reason without content; nothing else broke. The live checks of 2026-12-02 found that on Vercel only the time limit can stop a room reply: a closed page can't, because the project doesn't turn on request cancellation (see below). **The report's own case was not reproduced**: it happened on a deployment whose logs weren't available, with a model and duration not known. So the fix is shown to work, not shown to explain the report.

## Checks Performed

| Check                                         | Command / Action                                                                                                                                                                                                                                     | Result  | Notes                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reproduction (post-fix), automated equivalent | `vitest run tests/integration/room-turn-stopped.test.ts`                                                                                                                                                                                             | pass    | Real room turns against a slow mock model, stopped by a 600 ms limit and by an aborted request: `stopReason` saved, partial text kept, `turn.stopped` logged without reply text                                                                                                                                                       |
| Reproduction, as reported                     | a five-member room, a slow model, a reply past 280 s, on the reporter's deployment                                                                                                                                                                   | not-run | Deployment, model and duration unknown; public deployment's logs have nothing for it; needs the owner's studio                                                                                                                                                                                                                        |
| New / updated tests                           | `vitest run tests/unit/stop-reason.test.ts tests/integration/room-turn-stopped.test.ts tests/integration/chat-abort.test.ts`                                                                                                                         | pass    | 17 tests; seen failing before the fix (fix.md)                                                                                                                                                                                                                                                                                        |
| Regression suite                              | `pnpm test:unit`, `test:integration`, `test:workflow`; room tests with `ROOM_TEST_UPTAKE=on`                                                                                                                                                         | pass    | 1225, 1206, 24, 274                                                                                                                                                                                                                                                                                                                   |
| Lint / type-check                             | `pnpm typecheck`, `pnpm lint`                                                                                                                                                                                                                        | pass    |                                                                                                                                                                                                                                                                                                                                       |
| E2e                                           | room and two-tab specs locally (fix.md); full suite                                                                                                                                                                                                  | pass    | CI's `check` passed on #85 and again on `main` after the merge                                                                                                                                                                                                                                                                        |
| Live: Stop in a room (check 1)                | DC studio, 2026-12-02 about 23:07 UTC: Stop pressed while a member was replying                                                                                                                                                                      | pass    | As designed: the round ended and the reply finished (2,123 output tokens; a retry 3,521). It vanished from view, then came back complete once saved                                                                                                                                                                                   |
| Live: page closed mid-reply (check 2)         | DC studio, 2026-12-02 about 23:09 UTC: tab closed while a member was replying, then reopened                                                                                                                                                         | not-run | Can't happen on Vercel as configured: the reply ran to the end. `vercel.json` has no `supportsCancellation`, so a closed page never aborts the request's signal                                                                                                                                                                       |
| Live: a room in normal use (022 T040)         | DC deployment (`main` `910420d`, through #110), 2026-12-03 11:00–11:22 PM EST, the owner's run: one room, three members, independent, no facilitator; independent round, Discuss, independent round. The room page read by Claude Code on 2026-12-04 | pass    | 9 replies of 9 completed, each ending with its grounding line; "Response stopped" appears 0 times; every round settled by itself in 22 minutes in all (the 2026-12-02 run never settled). Ezra replied in all three rounds. No reply came near the 280 s limit, so this doesn't exercise the reported case. Counts only, no room text |
| Live: logs                                    | Vercel runtime logs for the DC project, the 6 hours to 2026-12-02 23:30 UTC                                                                                                                                                                          | pass    | No lines. The app logs only warnings and errors, so no reply was recorded as stopped and no turn logged an error                                                                                                                                                                                                                      |

## Output Excerpts

```
Test Files  3 passed (3)      Tests  17 passed (17)
test:unit        Tests  1225 passed (1225)
test:integration Tests  1206 passed (1206)
test:workflow    Tests  24 passed (24)
uptake on        Tests  274 passed (274)
```

## Residual Risks

- The report's trigger is a hypothesis (the time limit, medium confidence). It's now the only cause a deployment can produce: without `supportsCancellation` on Vercel, a closed page or dropped connection never aborts a room turn, so `disconnected` appears only locally and in tests.
- One member (Ezra) gave no reply in an Independent round during the live checks of 2026-12-02. In 022's T040 run (2026-12-03) he replied in all three rounds, so it hasn't recurred. Most likely the stopped round or the closed page meant the browser never asked for that turn (it asks for each speaker in order); no error was logged. Not yet confirmed from the room's records.
- Direct chat's Stop relies on the same signal, so on Vercel it may only stop the screen while the model keeps writing. Unconfirmed; a separate bug to assess, not part of #83.
- The words say "about 5 minutes" for both limits (280 s in an owner's round, 5 minutes in a run).
- Direct chat still says "Response stopped." by design.
- Deployed, but no live stopped reply has shown its reason yet.
- The time limit can't be forced on a deployment (280 s, fixed in code), so the 600 ms test is its controlled check.

## Recommendation

Hold issue 83 open. The fix is merged and deployed; what's left is seeing it work live:

1. **Stop in a room**: done 2026-12-02; behaved as designed.
2. **Page closed mid-reply**: dropped. It can't happen on Vercel unless the room turn route opts in to `supportsCancellation`, which would also let a closed page stop room replies. That's a design choice for the owner, not part of this fix.
3. **Time limit**: covered by the 600 ms tests above. It can't be forced on a deployment (280 s, fixed in code; even slow models take about a minute a reply).
4. **Standing watch**: keep an eye out for a natural stopped reply in normal room use. Its `turn.stopped` log line names the model, the time taken and the reason, which tells a slow model from a long chain of tool calls.

**2026-12-04:** the watch has one clean live run: 022's T040, 9 replies over three rounds, none stopped, every round settled. It doesn't reach the 280 s limit, so the report's case is still not reproduced, and the result stays partial.

Close #83 once the watch has shown a cause, or after a quiet period with no stopped reply. Whether T040 is quiet period enough is the owner's call. If the cause turns out to be the time limit, that's a model-speed limit, not a defect: a faster model or a shorter request avoids it. 022's research (R7) adds a 180 s guard so automatic lookups can't carry a reply into the limit.
