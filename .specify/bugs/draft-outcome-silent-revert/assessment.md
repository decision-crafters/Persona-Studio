# Bug Assessment: Draft outcome shows "Drafting…" then reverts with no draft and no error

- **Slug**: draft-outcome-silent-revert
- **Created**: 2026-11-29
- **Source**: https://github.com/decision-crafters/Persona-Studio/issues/16 (host github.com, allowlisted; read with `gh issue view`)
- **Verdict**: likely valid, needs reproduction. The reported symptom matches a real gap: the page's draft lock and the server's lock can disagree, and no test covers the failure UI. But on the code as checked out, every non-ok response, and every thrown fetch, sets the panel's `role="alert"`. A truly silent revert therefore needs a path not visible in the code (see the hypotheses below), or a deployed build that differs from `main`.
- **Severity**: medium. FR-016 (draft an outcome) is blocked for the room, and the owner can't tell why. No data is lost or corrupted, and a reload or a fixed round may get past it. It is likely tied to #15 (stuck rounds), which is the bigger blocker.

## Report (summarized)

On the deployed studio (28 Nov 2026), in a multi-persona room that already had replies, clicking **Draft outcome** showed "Drafting…" and then went back to the idle button. There was no draft, no error and no saved outcome. The reporter checked it against `main` `86c0f56`. They suspect a link to the stuck-round bug filed at the same time (#15: "Room rounds stay running after every member has answered, and the room locks"). They say this is not legacy #204 or #221, which were provider JSON-mode failures that are now closed. Acceptance asks for four things: a draft or a visible error, never a silent revert; a plain "round still running" message instead of a "Drafting…" flash; a failed draft that can be retried; and no regression of legacy #204's visible failure.

## Symptom

**Observed:** the button goes busy ("Drafting…"), then idle. Nothing else changes in the Outcome section.
**Expected:** either a draft group appears (FR-016), or an error message the owner can see, with a retry. If a round is still open, the page says so before or instead of trying.

## Reproduction

Not reproduced yet. These steps come from the report (synthetic data):

1. Open a room with at least two personas that have already replied (the reporter used the cafe-planning room from #15).
2. In **Outcome**, pick a drafter and click **Draft outcome**.
3. Watch the button and the Outcome section.

A likely route to a related symptom, based on the code (needs confirming): end a round so that the page's own `done` effect clears the round (`components/rooms/room-view.tsx:151–157`) while the server's `rooms.active_round_id` stays set (#15). **Draft outcome** is then enabled, and the server refuses with 409 `round_running`. On this code that should show "Wait for the current round to finish". If the deployed page shows nothing, that confirms a client-side visibility gap.

[NEEDS CLARIFICATION: the deployed build's commit on 28 Nov, the drafter's provider and model, the network response of `POST /api/rooms/{id}/outcome-draft` (status and body), and whether the page was reloaded or navigated during "Drafting…".]

## Suspected Code Paths

- `components/rooms/room-view.tsx:232` and `:548`: `canDraft={!locked && hasReplies}`, where `locked = !!round || running`. `round` is client state. The server's `room.activeRound` only feeds it when the round **id** changes (`:97–102`).
- `components/rooms/room-view.tsx:151–157`: when every slot reports finished or failed, the page sets `round` to null and refreshes. If the server still has `activeRoundId` set (#15), `seenRoundId === serverRoundId`, so the page never re-locks. The button is enabled even though the server will refuse.
- `lib/server/rooms/outcomes.ts:85–86`: the server refuses with `conflict("round_running", "Wait for the current round to finish")`, which is a 409 through `lib/server/rooms/http.ts:8–15`. This is the server half of the mismatch.
- `components/rooms/outcome-panel.tsx:55–67` and `:69–80`: `run()` sets `error` when `!r.ok` or when the fetch throws. It calls `router.refresh()` either way. If the response is ok, it relies on the refresh alone to show the draft. A 200 whose refresh fails or comes back stale gives exactly "Drafting…" followed by idle, with no message.
- `components/rooms/outcome-panel.tsx:203`: the error is a plain `<p role="alert">` with no styling. A search of `app/globals.css` for `room-outcome` or `role="alert"` found nothing. It sits low on a long page (below the run panel, settings and schedules), so it is easy to miss, as the reporter suggests.
- `app/api/rooms/[roomId]/outcome-draft/route.ts:8`: `maxDuration = 60`. A slow drafter on Vercel gets killed with a 504. The panel shows only the generic "Something went wrong. Try again.", and nothing is logged in `draftOutcome`, because the function never reaches its `catch`.
- `lib/server/rooms/outcomes.ts:159–182`: the legacy #204 and #221 fixes are present (a JSON instruction line, `recoverJsonObject`, and `logError("room-outcome", …)`). The provider path has **not** regressed in source.

## Root Cause Hypothesis

Confidence: **low to medium**. Ranked:

1. **Client and server round state disagree (#15 coupling): medium.** The page unlocks **Draft outcome** while the server still holds the round, so the click is guaranteed to fail. On this code the 409 message should appear. The acceptance criterion "don't flash Drafting… when a round is running" is still unmet, because the page doesn't know.
2. **A 200 whose refresh doesn't render the draft: low to medium.** The panel has no draft from the response itself. It discards the returned DTO and waits on `router.refresh()`. If that refresh fails or is overtaken (for example by the run panel's 5 s poll, `components/rooms/run-panel.tsx:102–106`, or by a server error while rendering the page), the panel goes back to idle with no draft and no error. A draft row would then exist in the database and show after a reload. [NEEDS CLARIFICATION: did a reload show a draft?]
3. **The alert was rendered but missed: low to medium.** It is unstyled and far down the page.
4. **The deployed build differs from `main`: unknown.**

It is **not** the same bug as `outcome-draft-json-mode` (legacy #204): that provider path is fixed and logs its failures. Nothing in source shows a regression of it. This is a different failure path that the #204 fix didn't cover. #204 made **provider errors** visible and logged. It did not cover the page's lock disagreeing with the server, a success that doesn't render, or a platform timeout.

## Proposed Remediation

**Preferred** (tests first, constitution IX):

1. **Lock from the server's view as well.** In `room-view.tsx`, compute `locked` from `!!round || !!room.activeRound || running`, so **Draft outcome** stays disabled while the server holds a round. Next to the disabled button, show "Wait for the round to end, or stop it" (the acceptance item for a blocked draft). Coordinate with #15's fix, which should clear `activeRoundId` when the round really ends.
2. **Make success render without depending on the refresh.** In `outcome-panel.tsx`, keep the returned `OutcomeDraftDTO` in local state and show it at once. Let `router.refresh()` reconcile it afterwards. If the response is ok but carries no `outcomeId`, treat that as an error.
3. **Make the failure hard to miss.** Style the alert with the existing destructive tokens (DESIGN.md; no literal colours) and keep it next to the button. Map `round_running` and a 504 or HTML response to specific messages ("The draft took too long. Try again."). Keep the generic text as the fallback.
4. **Log the platform-timeout case:** consider a `logWarn` on the client-observed timeout path, or lower the drafter's own timeout below `maxDuration`, so `draftOutcome` reaches its `catch` and logs (redacted, room id only, per AGENTS.md).

**Alternatives:**

- Disable **Draft outcome** whenever `room.activeRound` is set, without touching the round effect. This is smaller, but the page can still claim a round is running when it is stuck. The #15 fix covers that.
- Use a Server Action instead of the route, so the result returns typed. That is a bigger change and not needed.

**Files likely to change:**

- `components/rooms/room-view.tsx`
- `components/rooms/outcome-panel.tsx`
- `app/globals.css` (alert style through tokens)
- possibly `lib/server/rooms/outcomes.ts` (a model call timeout, to log before the platform kills the function)

**Tests to add or update:**

- e2e (`tests/e2e/rooms.spec.ts`): a drafter named with `MOCK_FAIL_DRAFT` (an existing mock hook, `lib/server/ai/mock-model.ts:328–330`). Clicking **Draft outcome** shows the alert "The drafter couldn't produce an outcome. Try again." and the button works again. That covers the legacy #204 non-regression and the retry.
- e2e: with a round held open on the server, **Draft outcome** is disabled and the "wait for the round" text is visible. The spec currently sidesteps this state with `page.goto(roomUrl)` before drafting (`tests/e2e/rooms.spec.ts:164`).
- Integration (`tests/integration/rooms-outcomes.test.ts`): `draftOutcome` returns `conflict`/`round_running` while `activeRoundId` is set. A search of `tests/` found no current test for this.
- Component or e2e: an ok response shows the draft without waiting for the refresh.

## Risks & Considerations

- Locking on `room.activeRound` makes a stuck round (#15) block drafting visibly instead of failing on click. That is correct, but it puts more weight on #15's fix and on the round's **Stop** control working.
- Showing the returned DTO before the refresh could, in a race, briefly show a draft that a concurrent run-end draft (`lib/server/rooms/runs/steps.ts:330–356`, which replaces the open draft) has already discarded. The refresh would correct it.
- Not Q14: approval, memory and tool-permission behaviour don't change, and neither do the outcome rules (FR-017 HOLD).
- Logging must keep out room content and secrets.

## Open Questions

- [NEEDS CLARIFICATION: Which commit was deployed on 28 Nov 2026, and does it include the legacy #204 and #221 fixes?]
- [NEEDS CLARIFICATION: What did the network tab show for `POST /api/rooms/{id}/outcome-draft`: status, body and duration?]
- [NEEDS CLARIFICATION: Did a later reload show a draft? That would confirm hypothesis 2.]
- [NEEDS CLARIFICATION: Was #15's stuck round present at the time? That is, did the server still report an active round while the page showed the composer unlocked?]
- [NEEDS CLARIFICATION: Should this be fixed together with #15 in one PR, or separately after it? Recommended: separately, after #15, because steps 2 and 3 stand alone.]
