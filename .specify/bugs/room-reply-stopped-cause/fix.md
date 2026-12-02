# Bug Fix: a room reply says "Response stopped" with no cause

- **Slug**: room-reply-stopped-cause
- **Fixed**: 2026-12-02
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

A room reply that stops now records why, `time_limit` or `disconnected`, shows it in plain words, keeps the text it had written, and logs one warning with ids and timings only. Direct chat is unchanged: there the owner's own Stop also stops a reply.

## Changes

| File | Change | Notes |
|------|--------|-------|
| `lib/chat/stop-reason.ts` | added | `stopReasonOf(signal)`: a TimeoutError is the time limit, anything else the request going away; `stopText(reason, wroteText)` |
| `lib/server/chat/turn-core.ts` | modified | `describeStop` input: a stopped reply saves `stopReason` and logs `turn.stopped` (reason, ms, model, conversation and persona ids) |
| `lib/server/rooms/turn.ts` | modified | room turns, owner's and run's, set `describeStop` |
| `lib/chat/types.ts`, `lib/server/db/schema.ts` | modified | optional `stopReason` in message metadata and its schema; no migration (JSON) |
| `components/chat/message-item.tsx` | modified | a stopped reply shows `stopText(...)`; with no reason recorded, "Response stopped." as before |
| `tests/unit/stop-reason.test.ts` | added | the reason from real signals, the words, and the rendered reply |
| `tests/integration/room-turn-stopped.test.ts` | added | a real room turn stopped by the time limit and by the request; partial text kept; a reply with no text; the log carries no reply text; a finished reply gets nothing |
| `tests/integration/chat-abort.test.ts` | modified | direct chat's stopped reply has no reason |

## Tests Added or Updated

- `stop-reason.test.ts`: `stopReasonOf` with a combined signal's timeout, a request abort, and a running signal; `stopText` for each reason with and without text; `MessageItem` shows each.
- `room-turn-stopped.test.ts`: time limit, disconnect, nothing written, finished.
- `chat-abort.test.ts`: no reason in direct chat.

## Local Verification

- Seen failing before the fix: 6 tests.
- Removal checks: 11, against a passing baseline; 10 caught. Not caught: removing the `isAborted` guard, which is redundant (a reason exists only once the signal has aborted, which is what saves a reply as stopped). Kept as a guard.
- `format:check`, `typecheck`, `lint`, `design:check`, `build`, `licence:check` pass; unit 1225, integration 1206, workflow 24, 274 room tests with uptake on. E2e: the room and two-tab specs locally (3 passed); the full suite runs in CI.

## Deviations from Assessment

- The words don't give the exact limit: an owner's round stops a turn at 280 seconds, a run's at 5 minutes, so the text says "about 5 minutes".
- Direct chat gets no reason (its Stop button is a third cause the server can't tell from a disconnect). Assessment listed `app/api/chat/route.ts` as possible; not changed.
- No change to `request-signal.ts`: the abort reason (TimeoutError) already survives `AbortSignal.any`, so the sources needn't be kept apart.
- Partial text was already kept; now tested.

## Follow-ups

- The cause in the report isn't confirmed: its deployment's logs weren't available. The next stopped reply will say, and log, which it was.
- If it is the time limit: background rounds (raised by the owner, 2026-12-02) don't lift the per-call limit; a faster model or shorter requests do.
