# Implementation Plan: Mandatory uptake in rooms

**Branch**: `docs/021-mandatory-uptake` | **Date**: 2026-11-30 | **Spec**: [spec.md](./spec.md)

## Summary

A pure module parses an opening header; the turn core splits it off before anything reads the text; the room view adds turn ids, the request and pending restatements; the page shows labels. Two columns, no new calls, turns or packages.

## Technical Context

**Language/Version**: TypeScript, Node.js 24. **Storage**: two boolean columns; message metadata. **Testing**: Vitest (PGlite, scripted mock replies), Playwright with axe. **Constraints**: no change with the switch off; nothing can hold, fail or end a round.

## Constitution Check

| Principle            | How                                                      | Result |
| -------------------- | -------------------------------------------------------- | ------ |
| II Solo-first        | No required step; a per-room switch                      | Pass   |
| III Grounded         | R2; header text is never evidence; FR-009 keeps #24      | Pass   |
| IV User approves     | Header text can do nothing (FR-012); approvals unchanged | Pass   |
| V Privacy            | Room data only; synthetic tests                          | Pass   |
| VI Provider-agnostic | Plain text; models that ignore it still work             | Pass   |
| VII Serverless       | Stored with the reply; state derived                     | Pass   |
| VIII Accessible      | Labels keyboard-operable and announced                   | Pass   |
| IX Tested            | Tests first; UP1–UP6 with removal checks                 | Pass   |

## Design

- **D1** `lib/chat/uptake-header.ts` (pure, shared with the page): split and parse. `lib/server/rooms/uptake.ts` (pure): validate, turn ids, sequence, state.
- **D2** `runPersonaTurn` gains an optional `splitHeader`. It is given the reply's text parts separately, never the joined `answer`, and returns the parts to keep and the metadata. Citations are read from the kept parts, joined with a blank line, with stray header lines left out. The refusal check and saving use the kept parts. Only room turns in a round with uptake on pass it, so nothing else can change.
- **D3** The header is removed from the reply's text before it is saved and kept only in metadata. 25 files read reply text directly; none has to know about headers. A member's view of its own earlier replies rebuilds the header from metadata. Read at `04f353e`: `persist` already rewrites the text parts before saving, so this is possible. The page keeps the copy it streamed until it loads the saved one, so it hides the header itself, with the same pure reader in `lib/chat/uptake-header.ts`, while streaming and after. T002 proves both by test before anything is built on them.
- **D4** `splitHeader` runs on the parts a turn produced, in the first pass and in each resumed one. It is told whether a header was already read; if not, it reads the first it finds, and it always removes repeats. Notes are decided only when no approval is waiting. `persist` removes headers too, because a stopped or failed reply clears `answer` but still saves its streamed parts; nothing is recorded from such a reply. On resume, `uptake`, `uptakeNotes`, `corrections`, `correctionsUnread`, `restatementsShown` and `uptakeRaw` are copied from the previous metadata, which the turn core otherwise rebuilds without them.
- **D5** `buildRoomView` takes the round's uptake setting; with it off its output is byte for byte as before.
- **D7 Marks never reach a peer.** In a round with uptake on, `buildRoomView` removes citation marks from other members' replies and restatements with `stripMarkers` in `lib/chat/markers.ts`, built on the pattern the reader uses. This is the main control for UP1: whatever shape a header takes, there is no peer mark in it to misread. D2 is the second.
- **D8 The round's setting.** `startRound` copies `rooms.uptake` in the update that claims the room, for owner and run rounds alike.
- **D9 The Discuss suggestion** is derived from the latest round and its replies, in a pure function, and shown with the existing Discuss button and its explanation in `room-view.tsx`. Nothing is stored or dismissed, and no second button is added.
- **D6** The setting is refused until both P1 stories that use it are in (`ROOM_UPTAKE_READY`, PR4), and shown only then. It defaults on for new rooms only in the last PR. Set to false again, it is an off switch: no new round has uptake, whatever its room's setting. While it is false a room can still be turned off, and only off, so it doesn't resume when the gate returns (independent review, 2026-11-30).

## Delivery

| PR  | Content                                                                                                                   | Story      |
| --- | ------------------------------------------------------------------------------------------------------------------------- | ---------- |
| 1   | Columns (room and round), pure module, setting (off)                                                                      | Foundation |
| 2   | Keep peers' marks out of views; wire header removal in, with its metadata, before citations, the refusal check and saving | US3        |
| 3   | Turn ids, request, validation, notes, labels                                                                              | US1        |
| 4   | Restatements and corrections                                                                                              | US2        |
| 5   | Threat rows, replay, docs, default on, live run                                                                           | Release    |

PR 2 comes before anything asks a model for a header, so no reply can be wrongly cited in between. It changes how replies are grounded; the owner decides whether it needs a recorded review.

## Threat rows

| ID  | Risk                                                                          | Control                                                                                                                        |
| --- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| UP1 | A quoted mark becomes a citation, a real one is lost, or a refusal is misread | Peers' marks never shown (D7); parts read separately, header and stray lines excluded (D2, D3). Each has its own removal check |
| UP2 | An invented turn or quote is accepted                                         | Visible-turn and exact-words checks                                                                                            |
| UP3 | Planted text in a header acts                                                 | Escaped data; no field has an effect                                                                                           |
| UP4 | Someone else's correction counts                                              | Author check                                                                                                                   |
| UP5 | Uptake holds, fails or ends a round or run                                    | Nothing in the round code reads it                                                                                             |
| UP6 | Behaviour changes with the switch off                                         | D2, D5; existing tests unchanged                                                                                               |
