# Research: Room conversation mechanics

Code facts were read from this repo on 2026-11-29 (`main` after #15's fixes in #21 and #22). Literature is as cited in issue #26; titles and findings are the filer's summary, and preprints are marked. Nothing here has been tried live.

## R1 Why structure, and not debate

**Decision**: every mechanic is a constraint on discussion, not more discussion.

**Findings** (from #26):

- Coherence in human talk comes from sequential turns, each showing uptake of the last: the next-turn proof procedure (Sacks, Schegloff & Jefferson, 1974, _Language_ 50(4)).
- A contribution is complete only when grounded; silence is not acceptance (Clark & Brennan, 1991).
- Repair is initiated by others but preferably done by the speaker (Schegloff, Jefferson & Sacks, 1977, _Language_ 53(2)).
- Backchannels signal understanding cheaply (Yngve, 1970).
- Groups rehearse shared information and miss unshared information: the hidden profile (Stasser & Titus, 1985). A 2026 LLM-facilitation preprint raised correct hidden-profile consensus from 32.6% to 56.5% (N=414; directional).
- Counter-evidence: multi-agent debate can lower accuracy as agents abandon correct answers for persuasive peers (Wynn, Satija & Hadfield, 2025, "Talk Isn't Always Cheap"). Unguided homogeneous debate cost 2.1–3.4× the tokens of self-correction for equal or lower accuracy (Bertalanič & Fortuna, 2026, preprint).
- Positive results come with structure: Du et al. 2023 (arXiv:2305.14325); Liang et al., EMNLP 2024, with a judge and adaptive break; ChatEval, ICLR 2024, where diverse roles and sequential communication both mattered.
- 002 research R1 already found agents adopting the modal peer answer and one debate round erasing disagreement, which is why rooms default to independent rounds.
- The owner's comment cites a FAccT 2026 caution on facilitator influence. It is not in the issue body; the source should be added to #26 before release.

**Consequences**: protect round 1 (FR-002); require a cited reason to change position (FR-035); keep dissent verbatim (FR-036); stop when nothing settles (FR-037); cap cost (SC-005, FR-041).

**Honest limit**: no study A/B-tests these mechanics in open-ended persona rooms. Transfer from reasoning benchmarks is an inference, so SC-008's live run is directional and the help text says so (FR-046).

## R2 What the code does today

- `lib/server/rooms/speakers.ts`: `planSpeakers` fixes the round's slots at start (facilitator open, replies, facilitator close). `slotReady` runs sequential rounds strictly in order. "A model never decides who speaks."
- `lib/server/rooms/rounds.ts`: `room_rounds.speakers` is written once; `completeRoundIfDone` closes a round when every slot has a finished message. The room's `active_round_id` is the one-round lock.
- `lib/server/rooms/turn.ts`: a turn must be one of the stored slots and ready; claims a slot once; a refused turn ends its slot as failed so the round can close (#15, PR #21). The page waits for the server to close the round (PR #22).
- `lib/server/rooms/history-view.ts`: peers' replies go in escaped `<room_reply from>` blocks; independent rounds hide same-round peers except the facilitator's opening. #25 adds turn ids to these blocks.
- `lib/server/rooms/runs/plan.ts`: round 1 independent, later rounds discuss and in turn; `nextStep` ends a run on stop, members, goal met, failure or limits.
- `lib/server/rooms/outcomes.ts`: the drafter's structured output is checked against the room; HOLD comes from `outcome-rules.ts`.

**Consequence**: obligations and repairs need slots added to a running round (D2), and the close check must treat open obligations (D3) without reintroducing #15.

## R3 Who chooses the next speaker

Decided B by the owner on 2026-11-29 (FR-010). The options considered and their effect on the code:

| Option                    | Rule change                                       | Code change                                      |
| ------------------------- | ------------------------------------------------- | ------------------------------------------------ |
| A: nomination decides     | Amends 002 FR-005, 003 FR-005 and FR-019          | Slots after the current one are re-planned       |
| B: obligation, fixed rule | None: the server inserts by a rule, not by choice | Append an answer slot directly after the asker   |
| C: advisory               | None                                              | Nothing in `speakers.ts`; nominations shown only |

B is the smallest change that still gets questions answered, and it needs no amendment to 002 or 003.

## R4 Recognizing claims

**Decision**: members declare claims in a typed block; no extractor model.

**Rationale**: deterministic and cheap, matches #25's header, and works with any provider (constitution VI). An extractor model would add cost on every turn and its own errors.

**Alternative rejected**: model extraction after each turn; kept as a possible later add-on.

## R5 "Correct use" without judging meaning

**Decision**: a claim is used when a non-author's uptake chain reaches its turn and the author doesn't issue a third-position correction (#25) in its next turn. The function never judges whether a restatement is right; the author does.

**Risk**: an author may miss a wrong restatement. Repair (US3) and the owner's flag are the backstop, and the help text says settled is not true.

## R6 Facilitation prior art

AutoGen's GroupChatManager (a manager selects speakers), MetaGPT's structured message pool, and the blackboard architecture (Hearsay-II, 1980). Persona Studio takes the blackboard shape: the function keeps one shared state; personas read it and propose; only the function writes it. That is the owner's collision rule.

## R7 Cost

Without backchannel, the new cost is added answer, repair and close turns (bounded by `members + 2` per round) and a bounded ledger summary in each view.

With backchannel (FR-040, decided A: each member's own model, in persona), every turn that declares claims costs one short call per other member, covering all its claims: 4 calls per turn in a five-member room, each with that member's full room view, so input tokens dominate. The calls run in parallel, so latency is one extra model round-trip before the next turn (bounded by D9's time limit), and the slowest member's model sets it. Members on different providers are billed by their own providers. This is why backchannel stays off by default even though the other mechanics are on for new rooms (FR-041), and why it is charged to the run budget and skipped visibly when over it. SC-005's 1.5× ceiling applies with backchannel off; with it on, the replay records the cost without a ceiling until the owner sets one.
