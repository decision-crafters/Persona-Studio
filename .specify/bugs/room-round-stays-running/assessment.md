# Bug Assessment: Room round stays running after every member has answered

- **Slug**: room-round-stays-running
- **Created**: 2026-11-29
- **Source**: https://github.com/decision-crafters/Persona-Studio/issues/15 (host github.com, allowlisted; read with `gh issue view`)
- **Verdict**: likely valid, needs reproduction. The code shows a clear path to the symptom on Vercel. It has not been reproduced on a deployment, and local runs and the tests would not show it.
- **Severity**: high. Ordinary live rounds (002) are the studio's main room interaction. A room that stays locked for minutes blocks Send, Discuss, Draft outcome and runs, and Stop is hidden part of the time. No data is lost, and Stop or waiting eventually frees the room.

## Report (summarized)

This was moved from the private history (legacy #264), reported 2026-11-28 on the deployed studio and checked against `main` `86c0f56`. The setup was a room with four synthetic personas and one question for everyone. After every reply was visible:

- The room stayed on "A round is running" for minutes. In the first room it was still locked at about 8 minutes, and the status was still flapping at about 17 minutes.
- Send looked enabled but "did nothing". Text in the composer was gone after a reload.
- Stop appeared only some of the time, and twice it was stale.
- In a second room, rounds took about 5 minutes and about 2 minutes to close after the replies were visible.
- Nothing on the page explained the wait.

The reporter separates this from legacy #202 (stuck after a server restart, now closed) and legacy #203 (wrong round label, now closed).

## Symptom

- **Observed:** the round is still `running` on the server (`rooms.active_round_id` is set) after every slot's reply is on screen. The client and server disagree about whether the room is locked, so the status flaps between renders.
- **Expected:** the round completes, and the room is released, as soon as the last asked member's turn is saved or fails (002 FR-005, FR-008). Stop works while a round is running, and Send is enabled only when the server will accept it.

## Reproduction

The issue's steps (synthetic data):

1. Turn Rooms on. Create four personas with no special tools, and a room with all four.
2. Send one question that all four can answer, for example "Each of you, in one paragraph, propose one way a small neighbourhood cafe could reduce weekday morning wait time. Stay in character."
3. Wait until every reply is visible. Watch the status, then try Send, Stop and reload.

From the code analysis (not yet run):

- The main path should show only on a serverless deployment, where work that continues after the response has ended can be suspended. `pnpm dev`, `pnpm start` and the integration tests keep the Node process alive, so the round closes there within milliseconds.
- [NEEDS CLARIFICATION: the issue does not say whether any of the four turns failed, hit a rate limit, or took close to 60 s. Those are the secondary paths below. Vercel runtime logs for 28 Nov, about 11:00–11:25 ET, for `/api/rooms/[roomId]/turn` (status codes, durations, timeouts) would separate the paths.]

## Suspected Code Paths

- `app/api/rooms/[roomId]/turn/route.ts:26-41`: **the round is completed by a floating promise.** `runRoomTurn` returns `{ stream, done }`, but the route returns only `createUIMessageStreamResponse({ stream: r.stream })`. `r.done` is never awaited and never passed to `after()` or `waitUntil`.
- `lib/server/rooms/turn.ts:214-218`: `completeRoundIfDone` is chained on `result.done`. That is the only place where an ordinary (non-run) round ever becomes `complete` and frees `rooms.active_round_id`, apart from Stop.
- `lib/server/chat/turn-core.ts:410-425`: `onEnd` persists the reply in the UI stream's `flush` (AI SDK 7 `handleUIMessageStreamFinish`), then calls `markDone()`. So the HTTP response closes as soon as `flush` resolves. `completeRoundIfDone` runs in a later microtask: five DB round trips (`getRoundRow`, `getRoomConversation`, `listMessages`, the update, `releaseRoom`), all after the response has ended. On Vercel, this work is not guaranteed to run promptly without `waitUntil`, which `next/server` `after()` provides (see `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/after.md`, "Platform Support"). With Fluid compute, a suspended instance typically resumes when it next serves a request, which fits "closed after about 2 or 5 minutes" and "still locked at 8 or 17 minutes" in a quiet room. The repo already uses `after()` for this kind of work in `lib/server/queue.ts:31-39` and `:52-60`.
- `tests/integration/rooms-helpers.ts:99`: the integration helper does `await result.done` itself. So `tests/integration/rooms-turns.test.ts:46-61` ("completes after the last speaker") passes without exercising the route's handling of `done`. That is why no test caught this.
- `lib/server/rooms/rounds.ts:237-255` with `:216-233`: `completeRoundIfDone` completes the round only when every slot has a **stored** message (`slotMessages(...).every(isFinished)`). A slot whose turn failed before anything was saved never counts as finished:
  - `lib/server/rooms/turn.ts:106-107`: `resolveTurnModel` failed.
  - `lib/server/rooms/turn.ts:155-156`: `chargeReply` hit the rate limit. With four members and the default limit, this is possible.
  - The function was killed at `maxDuration = 60` (`route.ts:10`) before `onEnd` ran.

  In each case the server round stays `running` until Stop. There is no lease or timeout for an ordinary round. (A run's turns have the #202 escape at `turn.ts:144-151`, but only when `opts.runTurn` is set.)

- `lib/chat/use-room-turn.ts:78-86`: the client counts a slot as `failed` on any `chat.error`, including a 409 `turn_already_taken` or 429 response from the server.
- `components/rooms/room-view.tsx:142-157`: once every slot is `finished` or `failed`, the client does `setRound(null)` and `router.refresh()` straight away. It does not wait for the server to confirm that the round has closed.
- `components/rooms/room-view.tsx:97-102`: the client follows the server's `activeRound` only when its **id changes**. After the client clears `round`, a refresh that still returns the same running round id leaves the client unlocked while the server stays locked. That is the mismatch.
- `components/rooms/room-view.tsx:232` and `:489-495`: Send is gated on the client's `!!round`, not on the server's `activeRoundId`. So Send is enabled, and the POST to `/rounds` returns 409 `round_running` ("Wait for the current round to finish", `rounds.ts:162-163`). The message appears in a `role="alert"` paragraph and the text is kept, but it is easy to read as "nothing happened".
- `components/rooms/room-view.tsx:505-514`: Stop is rendered only while the client's `round` is set. So Stop disappears exactly when the client has cleared `round` but the server has not. On a reload, the page rebuilds `round` from the server (`lib/server/rooms/service.ts:144-153`) and Stop comes back. That fits "Stop appears only intermittently".
- **Flapping on reload:** after a reload mid-lock, the slots are rebuilt. A slot that was claimed but has no stored message gets no `initial`, so `TurnSlot` calls `start()`. The server answers 409 `turn_already_taken` (`turn.ts:136-137`), the slot becomes `failed`, and `done` clears `round` again. This loop matches "status still flapping at about 17 minutes".

## Root Cause Hypothesis

**Primary, confidence medium-high.** The turn route drops `result.done`, so `completeRoundIfDone` runs as unawaited work after the streamed response has closed. On Vercel that work can be suspended until the instance is next woken, which leaves `active_round_id` set for minutes after the last reply has been saved. Locally and in tests the process stays alive (and the tests await `done` themselves), so it never shows there.

**Secondary, confidence medium.** These two make the lock much worse:

1. A turn that fails before anything is stored (rate limit, model resolution, 60 s timeout) never satisfies `completeRoundIfDone`, and an ordinary round has no lease or other escape.
2. The client clears its own lock on local `finished`/`failed` states and ignores the server's still-running round when its id is unchanged. Send then looks enabled and Stop is hidden, and the room flaps on reload.

**Relationship to the earlier entries:**

- This is **not** `room-run-restart-stuck` (#202). That was a 003 _room run_ (a Workflow SDK run, `runId` set) stuck after a process restart. It was fixed with `instrumentation.ts` boot recovery and `memberTurnDurable.maxRetries = 1`. Here the round is an ordinary 002 round with no `runId`, driven by the browser through `/api/rooms/[roomId]/turn`. The Workflow engine never touches it. The #202 fix's change to `turn.ts:144-151` applies only to `opts.runTurn`.
- This is **not** `run-round-label-total` (#203), which was a display bug in run round labels.
- It is not a regression of either fix: neither touched the turn route, `completeRoundIfDone` or the client lock. It is a **different path** that has probably existed since 002 PR3b.

## Proposed Remediation

**Preferred:**

1. **Keep the completion inside the invocation.** In `app/api/rooms/[roomId]/turn/route.ts`, pass `r.done` to `after()` from `next/server`, which uses `waitUntil` on Vercel. Catch and `logError` its failure. An alternative is to call `completeRoundIfDone` inside the stream's `onEnd`, before `markDone()`, so the response closes only after the round is settled. That costs one DB check per turn before the response closes, and the client would then see the round close before it refreshes.
2. **Let a failed slot count as finished, server-side, for ordinary rounds.** Two ways:
   - When a turn fails after its claim (model error, timeout caught in `onEnd`), make sure a `failed` message is stored. This already happens for model errors (`tests/integration/rooms-failure.test.ts`).
   - For refusals _before_ the claim (rate limit, model resolution), the slot is unclaimed and nothing is saved. Either complete the round when every slot is finished **or** unclaimed-and-refused, or record a failed placeholder for that slot.
   - Add a **lease** for an ordinary round. If a claimed slot has no stored message after `maxDuration` plus a margin, treat it as failed in `completeRoundIfDone` and in `slotReady`, the same way the #202 fix does for run turns.
3. **Make the client follow the server's lock.** After `done`, keep the room locked until a refresh shows `activeRound` as `null`, or a different round id. Show a "Finishing the round…" status in the meantime. While the server still reports a running round, show Stop: base it on `room.activeRound ?? round`. Stop should also re-sync when the server reports the round as `complete` or `stopped`.
4. **Send and the composer:** disable Send while the server still reports a running round. If `/rounds` returns `round_running`, keep the text (it already does) and show a persistent message that explains the wait and offers Stop.

**Alternatives:**

- A periodic reconcile: a `GET` of the room's round status every few seconds while locked, which calls `completeRoundIfDone`. It would also heal rounds left behind by older deployments. This adds polling, and doesn't fix the cause.
- Complete the round in the `/rounds` handler when it finds an `active_round_id` whose slots are all finished. This is a lazy fix that unblocks the next Send, but Discuss, Draft and runs would still be locked.

**Files likely to change:**

- `app/api/rooms/[roomId]/turn/route.ts`
- `lib/server/rooms/turn.ts` and/or `lib/server/chat/turn-core.ts` (where completion runs)
- `lib/server/rooms/rounds.ts` (`completeRoundIfDone`: failed or expired slots)
- `components/rooms/room-view.tsx` (lock source, Stop visibility, "finishing" status)
- possibly `lib/chat/use-room-turn.ts`

**Tests to add or update (tests first, constitution IX):**

- **Integration:** call the route's `POST` handler (or a thin wrapper around it) for every slot, consume each response body, and **do not** await `done`. Then expect `room_rounds.status = "complete"` and `rooms.active_round_id = null`. With `after()`, this needs the request-scope mock or a test seam. Before the fix, it should fail on a held promise.
- **Integration:** one slot is refused before its claim (force `RATE_LIMIT_CHAT_PER_10_MIN` low). The round still completes, or becomes completable, and the next `startRound` succeeds.
- **Integration:** a claimed slot with no stored message past its lease counts as failed for an ordinary round.
- **Unit (room view or a helper):** when the local slots are done and the server's `activeRound` keeps the same id, Send stays disabled, Stop stays visible, and the "finishing" status is shown.
- **E2E (`tests/e2e/rooms.spec.ts`):** "all replies are in → the round is no longer running, and Send works", as the issue asks. Note that e2e runs `next start`, so it won't reproduce the serverless suspension. The integration test above is the regression test for the cause.

## Risks & Considerations

- `after()` keeps the invocation alive slightly longer, which has a small cost. It must not run when `runRoomTurn` is called from the workflow steps (`lib/server/rooms/runs/steps.ts:235-236` already awaits `result.done`). Keep the change in the route, or use the `queue.ts` pattern (import `next/server` lazily, and fall back to `await` when there is no request scope).
- Completing inside `onEnd` would change when the client sees the stream close. Watch the e2e timings and the approval-resume path, which persists and re-checks completion too.
- A lease for ordinary rounds must not mark a slot failed while its stream is genuinely still running. Use a margin above `maxDuration = 60`, and account for approvals waiting on the owner. Those are stored messages with `approval-requested` parts, so `isFinished` already treats them as not finished, by design.
- The client lock changes touch the Send, Discuss, Draft and Run buttons. Keep the axe and contrast rules, and keep names that contain the visible text.
- **Q14:** this changes no approval, memory or tool-permission behaviour, unless the lease is also applied to slots waiting for approval. It should not be.
- Rounds already stuck in production would be freed by Stop, or by the reconcile alternative. The preferred fix alone does not heal them.

## Open Questions

- [NEEDS CLARIFICATION: Did any turn in the reported rooms return an error, a 429, or run for close to 60 s? Vercel runtime logs for `/api/rooms/[roomId]/turn` around 2026-11-28 11:00–11:25 ET would say whether the secondary paths took part.]
- [NEEDS CLARIFICATION: Was the deployment on Fluid compute? This decides whether unawaited post-response work is suspended or dropped, and so whether the eventual close in the second room came from a later request waking the instance.]
- [NEEDS CLARIFICATION: When Send "did nothing", did the "Wait for the current round to finish" alert appear? If not, a different client path is involved.]
- [NEEDS CLARIFICATION: "Stop went stale": which round id did the stale Stop post, and what did it return? A `complete` status for an older round would fit the id-sync mismatch above; a 404 would point elsewhere.]
- Should an ordinary round get a visible per-slot progress cue ("Sam is answering…, 2 of 4 finished") as well as the "finishing" status? The issue's acceptance asks for progress or a clear "still finishing" state.
