# Research: Mandatory uptake

Code read at `f4a034d`.

## R1 Rounds after the first are already sequential

`rounds.ts` sets every discuss round to in turn, and `runs/plan.ts` does the same for a run's later rounds. So uptake needs no change to the speaking order, and 002 FR-005a (the owner's round style) keeps governing round 1. An in-turn owner round is sequential too, so uptake is due there from the first speaker who can see another's reply (A1).

## R2 A quoted mark would become a citation

`turn-core.ts` passes the whole answer to `buildCitations`, which maps every `[n]` to the speaker's own passages. A header quoting another member's `[1]` would cite the speaker's source 1 and mark the reply grounded. **Decision**: two controls. Peers' marks are removed from the member's view (the analysis of 2026-11-30 showed that removing the header alone fails when it isn't well formed: after a preface, or over two lines). The header is also split off, and stray header lines don't count. **Rejected**: cleverer parsing alone, since some shape would always be missed; escaping marks, which leaves each later reader to remember it.

**Parts**: `turn-core.ts` joins every text delta with nothing between, so a header before a tool call would run into the answer after it. Parts are read separately.

## R3 Where the header goes

**Decision**: plain lines at the start, as #25 asks, so it works with any model (constitution VI). The page hides them, while streaming and after (plan D3).

**The shape is strict on purpose.** An earlier draft matched key words alone, so prose starting "Correction:" would have been removed or have lost its citation. A turn id can't be written by accident. A throwaway prototype of the rule (not committed) passed 20 cases on 2026-11-30: prose with each key word, short ids, CRLF, tool calls, approvals, repeats and inner quotation marks, with no citation lost; T003 repeats them. The cost: a header with a mistyped id stays in the text as prose, and is noted as missing. Peers' marks are never shown (R2), so it can't cite from a quote.

## R4 Turn ids

**Decision**: a short hash of the message id. Position numbers change: replies in an independent round are stored as they finish but shown in member order.

## R5 Correction without an added turn

**Decision**: in the author's next reply. An added turn per uptake would cost a call each and needs 020's added slots. The cost: an author with no further reply can't correct, so that uptake stays unconfirmed (FR-011), and 020 must not treat that as acceptance. Which restatements a reply was shown is recorded on it, so one that was never shown can't count as let stand.

## R6 Where state lives

**Decision**: metadata, with state derived, and no header in the stored text: 25 files read reply text directly, and any that forgot to strip it would leak it into drafts, exports or citations. No table is needed until 020's ledger.

## R7 Members with no passages

#24 tells them to say so and give no recommendation. **Decision**: allow moves that assert nothing new. Detecting a challenge that asks is a question mark in the prose: simple and explainable, and wrong sometimes.

## R8 Limits of this

A valid header shows form. #18's follow-up found that patterns over prose misjudge real replies (14 of 16), so nothing here judges meaning, and no share of valid headers is promised.

## R9 T002's checks of D3 (2026-11-30, at `db93aab`)

A throwaway patch that removed a header in `persist` was run through real room turns, with and without a citation. Both times the saved text had no header and the streamed text had it. `room-view.tsx` shows the streamed copy until the round ends, and `toViewMessage` joins a reply's text parts, so the page must remove the header before that call (T019). With a citation the turn core first saves the whole answer as one part, which `persist` then replaces, so T013 must remove it there too.

**PR2 found:** the AI SDK already carries a reply's metadata across an approval when saving, so copying it on resume (D4) is needed only where the turn core reads its own copy: the read-once rule and the `no-reply-text` note. A repeat removed before an approval isn't noted after it.
