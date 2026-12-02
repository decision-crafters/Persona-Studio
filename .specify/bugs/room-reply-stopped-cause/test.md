# Bug Verification: a room reply says "Response stopped" with no cause

- **Slug**: room-reply-stopped-cause
- **Tested**: 2026-12-02
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: partial (fixed and deployed, not yet seen working live)
- **Updated**: 2026-12-02, after #85 merged and deployed

## Summary

PR #85 merged on 2026-12-02 at 14:19 UTC (`5161265`). It is in public production (`main` `5093596` and later) and in the DC deployment (`d4b1251`). On the fix's branch (`fix/room-reply-stop-reason`, `23ce2fb`), a room reply stopped by its time limit or by its request going away records and shows which, keeps what it wrote, and logs the reason without content; nothing else broke. **The report's own case was not reproduced**: it happened on a deployment whose logs weren't available, with a model and duration not known. So the fix is shown to work, not shown to explain the report.

## Checks Performed

| Check                                         | Command / Action                                                                                                             | Result  | Notes                                                                                                                                                                           |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reproduction (post-fix), automated equivalent | `vitest run tests/integration/room-turn-stopped.test.ts`                                                                     | pass    | Real room turns against a slow mock model, stopped by a 600 ms limit and by an aborted request: `stopReason` saved, partial text kept, `turn.stopped` logged without reply text |
| Reproduction, as reported                     | a five-member room, a slow model, a reply past 280 s, on the reporter's deployment                                           | not-run | Deployment, model and duration unknown; public deployment's logs have nothing for it; needs the owner's studio                                                                  |
| New / updated tests                           | `vitest run tests/unit/stop-reason.test.ts tests/integration/room-turn-stopped.test.ts tests/integration/chat-abort.test.ts` | pass    | 17 tests; seen failing before the fix (fix.md)                                                                                                                                  |
| Regression suite                              | `pnpm test:unit`, `test:integration`, `test:workflow`; room tests with `ROOM_TEST_UPTAKE=on`                                 | pass    | 1225, 1206, 24, 274                                                                                                                                                             |
| Lint / type-check                             | `pnpm typecheck`, `pnpm lint`                                                                                                | pass    |                                                                                                                                                                                 |
| E2e                                           | room and two-tab specs locally (fix.md); full suite                                                                          | pass    | CI's `check` passed on #85 and again on `main` after the merge                                                                                                                  |

## Output Excerpts

```
Test Files  3 passed (3)      Tests  17 passed (17)
test:unit        Tests  1225 passed (1225)
test:integration Tests  1206 passed (1206)
test:workflow    Tests  24 passed (24)
uptake on        Tests  274 passed (274)
```

## Residual Risks

- The report's trigger is a hypothesis (the time limit, medium confidence). If its stopped replies had another cause, such as a proxy closing long responses, they would now say "the page closed or lost its connection", which is truer than before but not specific.
- The words say "about 5 minutes" for both limits (280 s in an owner's round, 5 minutes in a run).
- Direct chat still says "Response stopped." by design.
- Deployed, but no live stopped reply has shown its reason yet.
- The time limit can't be forced on a deployment (280 s, fixed in code), so the 600 ms test is its controlled check.

## Recommendation

Hold issue 83 open. The fix is merged and deployed; what's left is seeing it work live:

1. **Stop in a room** (controlled): in an owner's round, press Stop while a member is replying. The round ends and the reply still finishes. There should be no stopped reply, because Stop never cancels a reply in a room.
2. **Page closed mid-reply** (controlled): start a round, close the tab while a member is replying, reopen it. That reply says "the page closed or lost its connection", and the logs show `turn.stopped` with `disconnected` (ids and timings only).
3. **Time limit**: covered by the 600 ms tests above. It can't be forced on a deployment.
4. **Standing watch**: keep an eye out for a natural stopped reply in normal room use, and see that it shows and logs its cause.

Close #83 once check 2 is done and the watch has shown a cause, or after a quiet period with no stopped reply. If the cause turns out to be the time limit, that's a model-speed limit, not a defect: a faster model or a shorter request avoids it. 022's research (R7) adds a 180 s guard so automatic lookups can't carry a reply into the limit.
