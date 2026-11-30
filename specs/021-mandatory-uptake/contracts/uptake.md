# Contract: Uptake header and correction

Read only from the start of a reply, after leading whitespace. One `key: value` per line, keys in any case, each at most once, ending at the first blank line or other line. Nothing else in the reply is read.

| Key           | Value                                                                                               | Limit                   |
| ------------- | --------------------------------------------------------------------------------------------------- | ----------------------- |
| `responds_to` | `<turn id> "<exact words>"`                                                                         | 3–300 characters quoted |
| `move`        | `agree-and-extend`, `challenge`, `concede`, `clarify` or `answer`                                   |                         |
| `restatement` | the other member's point in the speaker's own words                                                 | 1–400 characters        |
| `correction`  | `<turn id> "<what I meant>"`, the id of the reply whose restatement is wrong; repeatable, at most 3 | 1–400 characters each   |

- **Turn id**: `t-` and the first 8 hexadecimal characters of SHA-256 of the message id; if two replies in a room share it, both use 16.
- **Exact words**: compared with the target's prose (its own header removed) after collapsing whitespace and folding curly quotes. Nothing else is folded.
- **Not just repeated**: the restatement, folded and lower-cased, isn't the quote.
- A `correction` may stand alone or with an uptake. `responds_to`, `move` and `restatement` count only together.

Notes (shown on the reply): `missing`, `incomplete`, `unknown-turn`, `own-turn`, `not-in-sequence`, `quote-not-found`, `unknown-move`, `restatement-repeats-quote`, `too-long`, `correction-not-yours`, `unsupported-move`. `unsupported-move` is recorded beside an uptake; every other one means none was recorded.

## Stored on the message

`metadata.uptake`: `{ turn, messageId, quote, move, restatement, supported }` · `metadata.uptakeNotes`: codes · `metadata.corrections`: `[{ messageId, text }]` · `metadata.uptakeRaw`: the removed lines, at most 2,000 characters, only when no uptake was recorded, so the owner can see what was written. The stored text never contains the header. State (FR-011) is derived from later replies, never stored.

## What a member sees

Others' replies: `<room_reply id="t-…" from="…" [move="…" responds_to="t-…"]>prose</room_reply>`. Uptakes of its own replies still to answer: `<restated of="t-…" in="t-…" by="…">…</restated>`. Both escaped. Its own earlier replies are shown with their headers, rebuilt from metadata. Ids appear only with the switch on.

## Example (synthetic)

```text
responds_to: t-4f1a09c2 "start with the river crossing"
move: agree-and-extend
restatement: Mira wants the outline to open at the crossing, not the prologue.

Then chapter two can open on the far bank [1].
```
