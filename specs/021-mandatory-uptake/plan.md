# Implementation Plan: Mandatory uptake in rooms

**Branch**: `docs/021-mandatory-uptake` | **Date**: 2026-11-30 | **Spec**: [spec.md](./spec.md)

## Summary

A pure module parses an opening header; the turn core splits it off before anything reads the text; the room view adds turn ids, the request and pending restatements; the page shows labels. One column, no new calls, turns or packages.

## Technical Context

**Language/Version**: TypeScript, Node.js 24. **Storage**: one boolean column; message metadata. **Testing**: Vitest (PGlite, scripted mock replies), Playwright with axe. **Constraints**: no change with the switch off; nothing can hold, fail or end a round.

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

- **D1** `lib/server/rooms/uptake.ts` (pure): split, parse, validate, turn ids, sequence, state.
- **D2** `runPersonaTurn` gains an optional `splitHeader` that returns prose and metadata. Citations, the refusal check and stored parts use the prose. Only room turns with the switch on pass it, so chat and runs of other kinds can't change.
- **D3** The header is removed from the reply's text before it is saved and kept only in metadata. 25 files read reply text directly; none has to know about headers. A member's view of its own earlier replies rebuilds the header from metadata. **To check first (T012)**: that the turn core can replace the first text part before saving, and that the streamed copy on the page is replaced by the saved one.
- **D4** A resumed reply (after an approval) is parsed once, from its first text part.
- **D5** `buildRoomView` takes the switch; with it off its output is byte for byte as before.
- **D6** The switch defaults on for new rooms only in the last PR.

## Delivery

| PR  | Content                                                          | Story      |
| --- | ---------------------------------------------------------------- | ---------- |
| 1   | Column, pure module, setting (off)                               | Foundation |
| 2   | Remove the header before citations, the refusal check and saving | US3        |
| 3   | Turn ids, request, validation, notes, labels                     | US1        |
| 4   | Restatements and corrections                                     | US2        |
| 5   | Threat rows, replay, docs, default on, live run                  | Release    |

PR 2 comes before anything asks a model for a header, so no reply can be wrongly cited in between. It changes how replies are grounded; the owner decides whether it needs a recorded review.

## Threat rows

| ID  | Risk                                                      | Control                              |
| --- | --------------------------------------------------------- | ------------------------------------ |
| UP1 | A quoted mark becomes a citation, or a refusal is misread | Split first (D2, D3)                 |
| UP2 | An invented turn or quote is accepted                     | Visible-turn and exact-words checks  |
| UP3 | Planted text in a header acts                             | Escaped data; no field has an effect |
| UP4 | Someone else's correction counts                          | Author check                         |
| UP5 | Uptake holds, fails or ends a round or run                | Nothing in the round code reads it   |
| UP6 | Behaviour changes with the switch off                     | D2, D5; existing tests unchanged     |
