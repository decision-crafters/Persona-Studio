# Contract: Uptake header and correction

Read from the opening lines of the first text part that opens with a header line, after leading whitespace. One `key: value` per line, keys in any case, each at most once except `correction`, ending at the first blank line, other line or end of that part. Text parts are never joined first. A header-like line anywhere else (starting `responds_to:`, `restatement:` or `correction:`) stays in the text, isn't read, and its citation marks are ignored (`stray-header`).

| Key           | Value                                                                                               | Limit                   |
| ------------- | --------------------------------------------------------------------------------------------------- | ----------------------- |
| `responds_to` | `<turn id> "<exact words>"`                                                                         | 3–300 characters quoted |
| `move`        | `agree-and-extend`, `challenge`, `concede`, `clarify` or `answer`                                   |                         |
| `restatement` | the other member's point in the speaker's own words                                                 | 1–400 characters        |
| `correction`  | `<turn id> "<what I meant>"`, the id of the reply whose restatement is wrong; repeatable, at most 3 | 1–400 characters each   |

- **Turn id**: `t-` and the first 16 hexadecimal characters of SHA-256 of the message id, always, so an id never changes.
- **Exact words**: compared with the target's prose (its own header removed) after removing citation marks from both, collapsing whitespace and folding curly quotes. Nothing else is folded.
- **Marks**: what `normalizeMarkers` and `extractMarkers` accept, from one shared pattern, so the remover can't fall behind the reader. Removal repeats until none is left: one pass over `[[1]1]` would leave `[1]`.
- **Not just repeated**: the restatement, folded and lower-cased, isn't the quote.
- A `correction` may stand alone or with an uptake. `responds_to`, `move` and `restatement` count only together.

Notes (shown on the reply): `missing`, `incomplete`, `unknown-turn`, `own-turn`, `not-in-sequence`, `quote-not-found`, `unknown-move`, `restatement-repeats-quote` and `too-long` mean no uptake was recorded. `unsupported-move`, `stray-header` and `no-reply-text` sit beside one. `correction-not-yours`, `correction-not-shown` and `correction-unreadable` are about a correction only.

## Stored on the message

`metadata.uptake`: `{ turn, messageId, quote, move, restatement, supported }` · `metadata.uptakeNotes`: codes · `metadata.restatementsShown`: the message ids whose uptakes this reply was shown (FR-010) · `metadata.correctionsUnread`: message ids, or `all` when one can't be matched · `metadata.corrections`: `[{ messageId, text }]` · `metadata.uptakeRaw`: the removed lines, at most 2,000 characters, only when no uptake was recorded, so the owner can see what was written. The stored text never contains the header. State (FR-011) is derived from later replies, never stored.

## What a member sees

Others' replies: `<room_reply id="t-…" from="…" [move="…" responds_to="t-…"]>prose</room_reply>`. Uptakes of its own replies still to answer: `<restated of="t-…" in="t-…" by="…">…</restated>`. Both escaped. Its own earlier replies are shown with their headers, rebuilt from metadata. Ids appear only with the switch on. Both without citation marks, in every round with uptake on.

## Example (synthetic)

```text
responds_to: t-4f1a09c2b7d3e816 "start with the river crossing"
move: agree-and-extend
restatement: Mira wants the outline to open at the crossing, not the prologue.

Then chapter two can open on the far bank [1].
```
