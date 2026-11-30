# Research: Mandatory uptake

Code read at `f4a034d`.

## R1 Rounds after the first are already sequential

`rounds.ts` sets every discuss round to in turn, and `runs/plan.ts` does the same for a run's later rounds. So uptake needs no change to the speaking order, and 002 FR-005a (the owner's round style) keeps governing round 1.

## R2 A quoted mark would become a citation

`turn-core.ts` passes the whole answer to `buildCitations`, which maps every `[n]` to the speaker's own passages. A header quoting another member's `[1]` would cite the speaker's source 1 and mark the reply grounded. **Decision**: split the header off before citations, the refusal check and everything after. **Rejected**: escaping marks in the header, which leaves each later reader of the text to remember it.

## R3 Where the header goes

**Decision**: plain lines at the start, as #25 asks, so it works with any model (constitution VI). Streaming shows them until the reply is saved; the page hides opening lines that match the format while it streams.

## R4 Turn ids

**Decision**: a short hash of the message id. Position numbers change: replies in an independent round are stored as they finish but shown in member order.

## R5 Correction without an added turn

**Decision**: in the author's next reply. An added turn per uptake would cost a call each and needs 020's added slots. The cost: an author with no further reply can't correct, so that uptake stays unconfirmed (FR-011), and 020 must not treat that as acceptance.

## R6 Where state lives

**Decision**: metadata, with state derived, and no header in the stored text: 25 files read reply text directly, and any that forgot to strip it would leak it into drafts, exports or citations. No table is needed until 020's ledger.

## R7 Members with no passages

#24 tells them to say so and give no recommendation. **Decision**: allow moves that assert nothing new. Detecting a challenge that asks is a question mark in the prose: simple and explainable, and wrong sometimes.

## R8 Limits of this

A valid header shows form. #18's follow-up found that patterns over prose misjudge real replies (14 of 16), so nothing here judges meaning, and no share of valid headers is promised.
