# Bug Fix: Room round stays running after every member has answered

- **Slug**: room-round-stays-running
- **Fixed**: 2026-11-29
- **Assessment**: ./assessment.md
- **Status**: applied. The server half shipped in PR A (#21, merged 2026-11-29); the client half is PR B (below).

## Summary

The server now closes an ordinary round reliably, in three changes:

- The turn route hands the turn's completion to `after()`, so the step that saves the reply and closes the round runs inside the function's lifetime and isn't left to run after the response.
- A turn refused before it starts (the reply limit, or no model) now ends its slot as failed, so the round can still complete.
- A turn stops 10 s before the route's 60 s limit, so it is saved as `stopped` instead of being cut off with nothing saved.

## Changes

| File                                          | Change   | Notes                                                                                                                                                                                                                                                                                                                 |
| --------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/api/rooms/[roomId]/turn/route.ts`        | modified | `after(r.done.catch(logError))`; the turn signal carries a 50 s limit (`TURN_LIMIT_MS = (maxDuration - 10) * 1000`)                                                                                                                                                                                                   |
| `lib/server/request-signal.ts`                | modified | optional `{ timeoutMs }`: `AbortSignal.any([request.signal, AbortSignal.timeout(ms)])`, with the request held against the **combined** signal so a Stop still reaches it after garbage collection                                                                                                                     |
| `lib/server/rooms/turn.ts`                    | modified | in an owner's round (not a run), a refusal for the slot whose turn it is goes to `endRefusedSlot()`: it claims the slot, saves an empty `failed` reply for it, and calls `completeRoundIfDone`. Model resolution is still checked before anything is claimed; its failure is now handled with the reply-limit refusal |
| `tests/integration/rooms-round-close.test.ts` | added    | 5 tests (below)                                                                                                                                                                                                                                                                                                       |
| `tests/unit/request-signal.test.ts`           | updated  | the TypeScript-stripping replacement now matches the new signature; one new case covers garbage collection with a time limit                                                                                                                                                                                          |

## Diff Highlights

```ts
// route.ts
after(r.done.catch((e) => logError("rooms.turn.done", e, { roomId })));
return createUIMessageStreamResponse({ stream: r.stream });
```

```ts
// turn.ts (an owner's round, the slot whose turn it is)
const refused = !resolved.ok ? resolved : await chargeReply(db, ownerId, "chat_reply");
if (refused) {
  if (!opts.runTurn) await endRefusedSlot(deps, { … });
  return refused;
}
```

## Tests Added or Updated

- `tests/integration/rooms-round-close.test.ts`:
  - **"the turn route keeps the round's completion alive with after()"**: calls the real route `POST` (owner mocked, `next/server` `after` captured) for every slot, reads each body, and checks that `after` received every turn's completion. Once those finish, the round is `complete` and the room free. It failed before the fix (`after` was never called).
  - **"a turn refused by the reply limit ends that slot, so the round still closes"**: with a limit of 1, the second member gets 429. Its slot has one empty `failed` reply (no refusal text for other members to read), the round completes, the room is free, and a retry is refused. It failed before the fix (no stored reply, round still running).
  - **"a refusal for a turn that isn't ready yet changes nothing"**: an early in-turn request gets `not_your_turn`. Nothing is claimed and the round keeps running.
  - **"aborts the request signal before the platform's limit"** and **"still follows the request's own abort"** (`requestSignal`). The first failed before the fix.
- `tests/unit/request-signal.test.ts` **"keeps a Stop connected with a time limit too (#15)"**:
  - removal check: with the request held against `request.signal` instead of the combined signal, this test fails;
  - the file was restored byte for byte (checksum `ee2576d1…` before and after).

## Local Verification

- `pnpm format:check`, `pnpm typecheck`, `pnpm lint`, `pnpm design:check`: pass.
- `pnpm test:unit`: 99 files, 672 tests pass.
- `pnpm test:integration`: 137 files, 826 tests pass, including the existing rooms, room-run, approvals, outcomes and route-sweep suites.
- Not verified: on a Vercel deployment. Suspended work after a response can't happen locally; `/speckit-bug-test` should include a deployed check (the issue's four-persona round).

## Deviations from Assessment

- **No lease for ordinary rounds.** Instead, a turn now aborts itself before the platform's limit. turn-core already saves an aborted reply as `stopped`, which counts as finished, so a claimed slot can't be left with nothing saved by a timeout. This needs no claim timestamps and no schema change. A process crash mid-turn (rare on Vercel; covered for runs by the #202 recovery) is still not covered for ordinary rounds; Stop frees the room.
- **A refused slot is recorded with an empty `failed` reply,** rather than changing `completeRoundIfDone` to count refused-and-unclaimed slots. The round's own rules stay unchanged. The reply looks exactly like a model failure, which already stores an empty `failed` reply, and it shows "Response failed." after a reload instead of the reload loop that tried the slot again.
- Model-resolution refusals (`provider_not_configured`) end the slot too. Before, they also left the round stuck; nothing in the client retries them.
- A timed-out turn is saved as `stopped`, the same status a Stop gives. The page can't tell them apart. That's acceptable for now; see Follow-ups.

## Follow-ups

- **PR B (client), as planned:**
  - keep the room locked until the server reports no running round (or a different one), with a "Finishing the round…" status;
  - show Stop from `room.activeRound ?? round`;
  - disable Send while the server holds a round;
  - make the `round_running` refusal persistent and explain it.

  This likely also fixes #16 (`draft-outcome-silent-revert`).

- Rounds already stuck on a deployment are freed by Stop. This fix doesn't heal them.
- `/api/chat` has the same `maxDuration` cut-off risk for direct chat (nothing saved if killed at 60 s). It's out of scope here; consider the same `timeoutMs` there.
- Optional: a distinct `timed_out` status, if the owner wants to tell a timeout from a Stop.

## PR B: the page follows the server's lock

Before, once every turn had ended on the page, the page cleared its own lock and refreshed. It followed the server's round only when the round's id changed. So while the server still held the round, Send looked enabled (and got 409 `round_running`), Stop was hidden, Draft outcome was refused (#16), and a reload made the page try the turns again.

### Changes

| File                                 | Change   | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `lib/chat/room-round-lock.ts`        | added    | `finishingStep()`: `release` only when page data that arrived after the turns ended shows a different server round (none, or another); otherwise `wait`, and `stuck` after `FINISH_STUCK_MS` (90 s), which still doesn't unlock                                                                                                                                                                                                                                                                                                                                                                        |
| `components/rooms/room-view.tsx`     | modified | when every slot has ended, the room enters "finishing":<br>• `round` stays set, so Send, Discuss, Draft outcome, the @-buttons and Start a run stay disabled, and Stop stays visible;<br>• the page refreshes, then again every 2 s;<br>• a new `room` prop object marks fresh data;<br>• on release, it follows the server's round, so a round started in another tab is picked up;<br>• the status reads "Finishing the round…" (visible), then "This round hasn't closed yet. Stop it to carry on.";<br>• a `round_running` refusal on Send also refreshes, so the page picks up the server's round |
| `tests/unit/room-round-lock.test.ts` | added    | 5 cases: waits for fresh data; releases when closed or moved on; waits while held; stuck after the limit; stale data never unlocks                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

The state is derived while rendering (the pattern the page already uses to follow the server), and the effect only runs the timer and the refresh (lint `react-hooks/set-state-in-effect`). The poll count stands in for time, so rendering never reads the clock.

### Local verification

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`: pass.
- `pnpm test:unit`: 100 files, 677 tests pass.
- `E2E_PORT=3210 pnpm exec playwright test tests/e2e/rooms.spec.ts tests/e2e/room-runs.spec.ts --project desktop`: 5 pass. That covers the ten-round room journey: every round's release now goes through "finishing", plus Discuss, in turn, the facilitator, outcomes, keyboard-only approvals and room runs.
- Not covered by an automated test: the page itself while the server keeps holding the round (a component test would need a DOM environment, which the unit project doesn't have). The decision logic is unit-tested; the deployed check in `/speckit-bug-test` should watch the status line.

### Deviations

- No separate per-slot progress cue ("2 of 4 finished"). The slots already show each member's state; the new status line covers the "still finishing" state the issue asks for.
- The `round_running` message keeps the existing alert and kept text. The page now also picks up the server's round, which shows Stop.

### Effect on #16 (draft-outcome-silent-revert)

Draft outcome is enabled only when `!locked`, and the room now stays locked until the server has released the round. So the suspected 409 path can no longer be reached from the page. The rest of #16's remediation is not done here:

- showing the returned draft at once;
- styling the error;
- specific messages.

Verify #16 with `/speckit-bug-test` before closing it.
