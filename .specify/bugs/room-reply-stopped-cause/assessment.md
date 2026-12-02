# Bug Assessment: a room reply says "Response stopped" with no cause

- **Slug**: room-reply-stopped-cause
- **Created**: 2026-12-02
- **Source**: https://github.com/decision-crafters/Persona-Studio/issues/83 (host: github.com; allowlisted; read with `gh`)
- **Verdict**: valid (the missing cause is certain from the code; the trigger in the report is likely, not reproduced)
- **Severity**: medium

## Report (summarized)

Issue #83, "[Bug,Rooms] Replies end with 'Response stopped' without a cause, including on targeted retry" (2026-12-02). In a five-member room with independent rounds, four members replied and one reply ended "Response stopped". A follow-up message to that member alone, asking for something shorter, ended the same way. Nobody pressed Stop. The room became usable again. The Details panel showed the model but no reason. The report doesn't say which deployment or commit, how long the replies ran, or whether any partial text was kept.

## Symptom

A reply is saved as stopped, with nothing that says why, so the owner can't tell a time limit from a lost connection, nor whether to retry, shorten or change model. Expected: the reply says what ended it, keeps any partial text marked as incomplete, and the server records a safe reason.

## Reproduction

1. A room member on a model that is slow, or thinks at length before it writes.
2. A message that makes its turn run past 280 seconds.
3. The reply ends "Response stopped."; asking again, shorter, ends the same way if the model still takes that long.

[NEEDS CLARIFICATION: the reply's duration and the model. If the stopped replies took about 4 minutes 40 seconds, this is the cause.]

## Suspected Code Paths

- `app/api/rooms/[roomId]/turn/route.ts:31` with `lib/server/request-signal.ts`: the turn's signal combines the request's own signal (the page disconnecting) with a 280 s timeout (`lib/server/rooms/turn-limit.ts`, `ROOM_TURN_LIMIT_MS`). One signal, so which one fired is lost.
- `lib/server/chat/turn-core.ts:458` and `:609`: any abort saves `status: "stopped"`, with no reason.
- `lib/server/chat/turn-core.ts:613`: reasoning parts aren't saved, so a model that was still thinking at the limit leaves a reply with no text at all.
- `components/chat/message-item.tsx:256`: "Response stopped." is the only thing shown.
- `lib/chat/use-room-turn.ts:110` and `components/rooms/room-view.tsx:297`: the room's Stop ends the round but never cancels a turn's request, so **in a room the owner's Stop doesn't produce "Response stopped"**. A stopped room reply is a disconnect or the time limit.
- Production logs: no record of the turns in the report on the public deployment (`persona-studio-iota`) between 2026-12-01 20:00 and 2026-12-02 13:18 UTC; its only room-turn records are warnings at 03:03 UTC. The report's room was probably another deployment. No log records a stop's cause in any case.

## Root Cause Hypothesis

Two parts. **Certain:** the app never records why a reply stopped; the time limit and a lost connection end in the same state, and nothing is logged. **Likely (medium confidence):** the trigger was the 280-second turn limit. A retry that stopped again, while the page stayed open and the room recovered, fits a slow or long-thinking model over a long five-member context better than a dropped connection, which wouldn't usually repeat. A model thinking past the limit would also explain "no completed contribution", since its thinking isn't saved.

## Proposed Remediation

**Preferred**: record and show the reason.

1. Build the turn's signal so the reason survives: the request's signal and the timeout kept apart, and the combined signal knowing which fired (`time_limit` or `disconnected`).
2. Save it on the reply as `stopReason` (with `status: "stopped"`), in the message metadata and its schema, as #77 did with `notAnswered`.
3. Show it: "Stopped after 4 min 40 s, the longest a reply may take. Try a shorter request or a faster model." and "Stopped: the page closed or lost its connection." In direct chat, the owner's own Stop stays "Response stopped."
4. Keep partial text, marked incomplete. When nothing was written (only thinking), say so: "No text was written before it stopped."
5. Log one warning per stopped reply, `turn.stopped`, with the reason, the duration, the model id and the conversation and persona ids. No prompt, reply or source text (the redacting logger).

**Alternatives**:
- Only log the reason, and show nothing: fixes diagnosis, not the owner's view.
- Raise the limit: can't go past the route's 300-second maximum on this plan, and doesn't explain anything.

**Files likely to change**:
- `lib/server/request-signal.ts`, `app/api/rooms/[roomId]/turn/route.ts`, `app/api/chat/route.ts` (if direct chat gets a limit reason too)
- `lib/server/chat/turn-core.ts`
- `lib/chat/types.ts`, `lib/server/db/schema.ts` (`MessageMetadataJson`, no migration: JSON)
- `components/chat/message-item.tsx`
- tests: `tests/unit/request-signal.test.ts`, `tests/integration/rooms-round-close.test.ts` or a new `room-turn-stopped.test.ts`, `tests/unit/message-item*.test.ts`

**Tests to add or update**:
- A timeout ends the turn: saved stopped with `stopReason: "time_limit"`, partial text kept, warning logged without content.
- The request aborted: `stopReason: "disconnected"`.
- A turn that only thought before the limit: saved with no text and says so.
- A provider error stays `failed`, not stopped; an owner's Stop in direct chat stays as today.
- The room isn't held by either (with #78's rule).
- The page shows each reason; axe and 360 px in an e2e with a short limit set for tests.

## Risks & Considerations

- `AbortSignal.any` keeps no record of which source fired; the reason has to be read from the sources at the moment of abort.
- The 280-second limit sits 20 seconds under the route's 300; the extra work of saving must stay inside that margin.
- Logs must not include prompts or replies; ids and timings only.
- A new metadata field is optional, so old replies show "Response stopped." as before.

## Open Questions

- [NEEDS CLARIFICATION: which deployment and commit the report's room ran on, so its logs can be read.]
- [NEEDS CLARIFICATION: how long the stopped replies ran, and the member's model.]
- [NEEDS CLARIFICATION: whether partial text was visible on the stopped replies.]
