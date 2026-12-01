# Contract: Uptake header and correction

A **header** is the run of header lines that opens a text part, after leading whitespace. Text parts are never joined first.

- It opens with a `responds_to` or `correction` line holding a turn id (`t-` and 16 hexadecimal characters) and, to the end of the line, words in quotation marks (which may contain quotation marks).
- After a `responds_to` line it may hold one `move` line (one word, letters and hyphens) and one `restatement` line. `correction` lines may repeat; `responds_to` may not.
- It ends at the first line that is none of these, which is kept. Keys are in any case.

Anything else is prose and is never removed, however it looks: `Correction: the bridge opened in 1912 [1].` keeps its text and its citation. The **first** header in the reply is read, whichever part opens with it, before or after a tool call or an approval. A later part's header is removed and not read (`repeated-header`). A `responds_to` or `correction` line of the exact shape inside a part stays in the text, isn't read, and its citation marks are ignored (`stray-header`).

| Key           | Value                                                                                                                       | Limit                   |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `responds_to` | `<turn id> "<exact words>"`                                                                                                 | 3–600 characters quoted |
| `move`        | `agree-and-extend`, `challenge`, `concede`, `clarify` or `answer`                                                           |                         |
| `restatement` | the other member's point in the speaker's own words                                                                         | 1–800 characters        |
| `correction`  | `<turn id> "<what I meant>"`, the id of the reply whose restatement is wrong; repeatable; lines after the third don't count | 1–800 characters each   |

- **Turn id**: `t-` and the first 16 hexadecimal characters of SHA-256 of the message id, always, so an id never changes.
- **Exact words**: compared with the target's prose (its own header removed) after removing citation marks from both, collapsing whitespace (none before `.`, `,`, `;`, `:`, `!` or `?`, where a removed mark leaves one) folding curly quotes, and undoing the escaping a member's view adds (`&amp;`, `&lt;`, `&gt;`, `&quot;`), since it may quote what it saw. Nothing else is folded.
- **Marks**: what `normalizeMarkers` and `extractMarkers` accept, from one shared pattern, so the remover can't fall behind the reader. Removal repeats until none is left: one pass over `[[1]1]` would leave `[1]`.
- **Not just repeated**: the restatement, folded and lower-cased, isn't the quote.
- A `correction` may stand alone or with an uptake. `responds_to`, `move` and `restatement` count only together.

Notes (shown on the reply): `missing`, `incomplete`, `unknown-turn`, `own-turn`, `not-in-sequence`, `quote-not-found`, `unknown-move`, `restatement-repeats-quote` and `too-long` mean no uptake was recorded. `unsupported-move`, `stray-header` and `repeated-header` sit beside one. `no-reply-text` means the reply says nothing, so no uptake was recorded either. Notes are decided when the reply finishes: none, `missing` included, while an approval is waiting. `correction-not-yours`, `correction-not-shown` and `correction-unreadable` are about a correction only.

## Stored on the message

`metadata.uptake`: `{ turn, messageId, quote, move, restatement, supported }` · `metadata.uptakeNotes`: codes · `metadata.restatementsShown`: the message ids whose uptakes this reply was shown (FR-010) · `metadata.correctionsUnread`: message ids, or `all` when one can't be matched: a `correction` line whose id isn't one this reply was shown, or, in a reply that was shown restatements, any other line starting `correction:` (which changes nothing else: its text and citations are kept) · `metadata.corrections`: `[{ messageId, text }]` · `metadata.uptakeRaw`: the removed lines, at most 6,000 characters, only when no uptake was recorded, so the owner can see what was written. The stored text never contains the header. State (FR-011) is derived from later replies, never stored.

## What a member sees

Others' replies: `<room_reply id="t-…" from="…" [move="…" responds_to="t-…"]>prose</room_reply>`. Uptakes of its own replies still to answer: `<restated of="t-…" in="t-…" by="…">…</restated>`. A correction in this sequence follows the author's reply in every other member's view: `<correction in="t-…" by="…">…</correction>`. All escaped. Its own earlier replies are shown with their headers, rebuilt from metadata. Ids appear only with the switch on. All without citation marks, in every round with uptake on.

## Example (synthetic)

```text
responds_to: t-4f1a09c2b7d3e816 "start with the river crossing"
move: agree-and-extend
restatement: Mira wants the outline to open at the crossing, not the prologue.

Then chapter two can open on the far bank [1].
```
