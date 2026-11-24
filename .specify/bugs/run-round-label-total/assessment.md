# Bug Assessment: Run round label shows the wrong total, and repeats after an owner message

- **Slug**: run-round-label-total
- **Created**: 2026-11-24
- **Source**: https://github.com/decision-crafters/Persona-Studio/issues/203 (github.com, allowlisted)
- **Verdict**: valid
- **Severity**: low. The label is misleading during a run and nothing is lost.

## Report (summarized)

This came from 003 V6/V11. During a 6-round run, the labels read "round 2 of 1" or "round 1 of 4". They are correct only after the run ends. An owner message in the middle of a round makes that round's label appear again.

## Symptom

- The total shows `roundsDone` while the run is going.
- The label repeats after an owner message.

## Reproduction

1. Start a 6-round run and look at the labels during round 2.
2. Send a message during a round.

## Suspected Code Paths

- `components/rooms/room-view.tsx:368–370`: the code is `runOf.roundsDone || runOf.limits.rounds`. During a run, `roundsDone` is greater than 0 and smaller than the limit.
- `components/rooms/room-view.tsx:345–346`: `firstOfRound` compares only with the message just before it. The owner's message has no `roomRoundId`, so the next member reply counts as "first".

## Root Cause Hypothesis

Confidence: **high**. Both causes are visible in the code.

## Proposed Remediation

**Preferred:**
- Show `runOf.limits.rounds` while the run is active, and `roundsDone` once it has ended, for example "round 2 of 2 (ended early)". At minimum, use the limit while the run is active.
- Draw the label only for the first message carrying that `roomRoundId`. Track the ids already seen with a `Set` built over `history`, instead of comparing with `history[i-1]`.

**Files likely to change:** `components/rooms/room-view.tsx`, and possibly a small helper in `lib/rooms/` so it can be unit-tested.

**Tests to add or update:**
- A unit test of the label helper: active and ended runs, and a round broken up by an owner message.
- Extend the `tests/e2e/room-runs.spec.ts` mid-run send case to assert exactly one label per round.

## Risks & Considerations

- The anchors `#run-<id>` and `#run-<id>-round-N` must stay unique. Fixing the repeat also fixes a duplicate `id` in the DOM.

## Open Questions

- None.
