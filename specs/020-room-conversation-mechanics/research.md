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
- The owner's comment cites a FAccT 2026 caution on facilitator influence. It is Parisi et al., "Real-Time Group Dynamics with LLM Facilitation" (FAccT '26, [doi:10.1145/3805689.3812253](https://dl.acm.org/doi/10.1145/3805689.3812253)): LLM facilitators shifted outcomes while participants felt more included and equity didn't improve (R8). It is not in the issue body yet.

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

**Risk**: an author may miss a wrong restatement. Repair (US4) and the owner's flag are the backstop, and the help text says settled is not true.

## R6 Facilitation prior art

AutoGen's GroupChatManager (a manager selects speakers), MetaGPT's structured message pool, and the blackboard architecture (Hearsay-II, 1980). Persona Studio takes the blackboard shape: the function keeps one shared state; personas read it and propose; only the function writes it. That is the owner's collision rule.

## R7 Cost

Without backchannel, the new cost is added answer, repair and close turns (bounded by `members + 2` per round) and a bounded ledger summary in each view.

With backchannel (FR-040, decided A: each member's own model, in persona), every turn that declares claims costs one short call per other member, covering all its claims: 4 calls per turn in a five-member room, each with that member's full room view, so input tokens dominate. The calls run in parallel, so latency is one extra model round-trip before the next turn (bounded by D9's time limit), and the slowest member's model sets it. Members on different providers are billed by their own providers. This is why backchannel stays off by default even though the other mechanics are on for new rooms (FR-041), and why it is charged to the run budget and skipped visibly when over it. SC-005's 1.5× ceiling applies with backchannel off; with it on, the replay records the cost without a ceiling until the owner sets one.

## R8 Evidence review (2026-11-29)

External sources were read on 2026-11-29 to test the owner's decisions and the guardrails. Most LLM results come from reasoning, evaluation or factual benchmarks, and the facilitation studies use human groups, so every implication below is an inference for open-ended persona rooms. Preprints are marked.

### Sources

| #   | Claim                                                                                                                                                                                                         | Source                                                                                                                                                                                                                                        | Implication for 020                                                                                                                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | Debate can lower accuracy over rounds; agents flip correct → incorrect under peer pressure, most often when isolated, more after round 2; prompting for correctness didn't prevent it                         | Wynn, Satija & Hadfield, "Talk Isn't Always Cheap" (ICML 2025 MAS workshop; [arXiv:2509.05396](https://arxiv.org/abs/2509.05396))                                                                                                             | Keep round 1 blind (FR-002), gate position changes on a cited reason (FR-035), keep lone dissent visible (FR-036)                                               |
| E2  | Unguided homogeneous debate cost 2.1–3.4× the tokens of isolated self-correction, for equal or lower accuracy                                                                                                 | Bertalanič & Fortuna, "The Cost of Consensus" (preprint; [arXiv:2605.00914](https://arxiv.org/abs/2605.00914))                                                                                                                                | Cost ceiling (SC-005); backchannel off by default (FR-041); persona diversity matters (FR-040)                                                                  |
| E3  | Debate didn't reliably beat cheaper single-agent methods and was sensitive to tuning; more calls, more cost                                                                                                   | Smit et al., "Should we be going MAD?" (ICML 2024; [PMLR v235](https://proceedings.mlr.press/v235/smit24a.html))                                                                                                                              | More conversation is not better by default; measure, don't assume (SC-001, SC-005, SC-008)                                                                      |
| E4  | Sycophancy collapses debates into premature consensus, below single-agent accuracy; it grows in later rounds; recommends 2–3 substantive exchanges and automatic diminishing-returns stopping                 | Yao et al., "Peacemaker or Troublemaker" (preprint; [arXiv:2509.23055](https://arxiv.org/abs/2509.23055))                                                                                                                                     | Supports two building rounds then convergence (FR-033) and the adaptive stop (FR-037)                                                                           |
| E5  | Agents herd most when unsure and peers look confident; showing peer views as counts or ratios herds less than listing reasons; disagreement shown first raises conformity                                     | Cho, Guntuku & Ungar, "Herd Behavior: Investigating Peer Influence in LLM-based Multi-Agent Systems" (preprint; [arXiv:2505.21588](https://arxiv.org/abs/2505.21588))                                                                         | Reactions given blind, shown to members as counts only (FR-039)                                                                                                 |
| E6  | Sequential (one-by-one) communication beat simultaneous talk; identical role prompts lost the multi-agent gain                                                                                                | Chan et al., "ChatEval" (ICLR 2024; [arXiv:2308.07201](https://arxiv.org/abs/2308.07201))                                                                                                                                                     | Supports sequential rounds after round 1 (FR-009) and in-persona reactions (FR-040)                                                                             |
| E7  | Multi-agent debate improved reasoning and factuality, starting from independent answers                                                                                                                       | Du et al., "Improving Factuality and Reasoning in Language Models through Multiagent Debate" ([arXiv:2305.14325](https://arxiv.org/abs/2305.14325))                                                                                           | Structure can help; independent first answers are the standard start (FR-002)                                                                                   |
| E8  | An adaptive break, decided by a judge, worked best; forcing more rounds hurt                                                                                                                                  | Liang et al., "Encouraging Divergent Thinking … through Multi-Agent Debate" (EMNLP 2024; [ACL Anthology](https://aclanthology.org/2024.emnlp-main.992/))                                                                                      | Supports the adaptive stop (FR-037), computed by the server rather than a model judge                                                                           |
| E9  | Group-chat frameworks offer round-robin, manual, random, custom-function or LLM ("auto") speaker selection; the docs recommend a custom function for more deterministic flows                                 | AutoGen 0.2 [GroupChat reference](https://microsoft.github.io/autogen/0.2/docs/reference/agentchat/groupchat/) and [Customize Speaker Selection](https://microsoft.github.io/autogen/0.2/docs/topics/groupchat/customized_speaker_selection/) | FR-010 B is a fixed custom-function rule, a supported pattern; model choice is optional, not required                                                           |
| E10 | LLM facilitators shifted allocations by up to 5.5 points by restating and formalizing proposals; participants felt more included, but participation equity didn't improve; trust rose where steering occurred | Parisi et al., FAccT '26 ([doi:10.1145/3805689.3812253](https://dl.acm.org/doi/10.1145/3805689.3812253); [arXiv:2605.14097](https://arxiv.org/abs/2605.14097))                                                                                | Function never synthesizes (FR-026); chair synthesis cites its claims and shows what it leaves out (FR-029); measure participation from the transcript (SC-009) |
| E11 | LLM facilitation (summaries, nudging quiet members, devil's advocate) raised correct hidden-profile decisions from 32.6% to 56.5% (138 groups, N=414)                                                         | Córdova et al., "LLM Facilitation of Group Decision-Making" (preprint; [arXiv:2611.19652](https://arxiv.org/abs/2611.19652))                                                                                                                  | Supports "not yet heard from" and the devil's advocate (FR-028, FR-031); suggests they could rank higher                                                        |
| E12 | Groups discuss shared information and under-use unshared information                                                                                                                                          | Stasser & Titus (1985), [doi:10.1037/0022-3514.48.6.1467](https://doi.org/10.1037/0022-3514.48.6.1467)                                                                                                                                        | The duplicate-outline failure; FR-028                                                                                                                           |
| E13 | A contribution is complete only when grounded; acceptance needs positive evidence, strongest when the partner uses it                                                                                         | Clark & Brennan (1991), [doi:10.1037/10096-006](https://doi.org/10.1037/10096-006)                                                                                                                                                            | Evidence-gated settling; silence never advances a claim (FR-015–FR-017)                                                                                         |
| E14 | Self-repair is preferred over other-repair; repair is initiated next turn                                                                                                                                     | Schegloff, Jefferson & Sacks (1977), [doi:10.1353/lan.1977.0041](https://doi.org/10.1353/lan.1977.0041)                                                                                                                                       | Repair goes to the author first (FR-022); self-correction counts positive (FR-024)                                                                              |
| E15 | Turn allocation includes current-selects-next; an addressed question makes an answer relevant next                                                                                                            | Sacks, Schegloff & Jefferson (1974), [doi:10.2307/412243](https://doi.org/10.2307/412243)                                                                                                                                                     | An obligation answered in the next added turn (FR-010, FR-011)                                                                                                  |
| E16 | Listeners' responses shape the speaker's story; distracted listeners made narrators tell worse endings                                                                                                        | Bavelas, Coates & Johnson (2000), [doi:10.1037/0022-3514.79.6.941](https://doi.org/10.1037/0022-3514.79.6.941)                                                                                                                                | Backchannel has a real benefit in human talk; its LLM value is untested                                                                                         |
| E17 | Nominal group technique and Delphi start with silent, independent generation to reduce conformity and dominance                                                                                               | McMillan, King & Tully (2016), "How to use the nominal group and Delphi techniques" ([PMC4909789](https://pmc.ncbi.nlm.nih.gov/articles/PMC4909789/))                                                                                         | Supports blind round 1 (FR-002) and blind reactions (FR-039)                                                                                                    |
| E18 | Defaults are sticky: most people keep whatever is preset                                                                                                                                                      | Johnson & Goldstein (2003), "Do Defaults Save Lives?" ([Science](https://www.science.org/doi/10.1126/science.1091721))                                                                                                                        | Whatever a new room defaults to is what most rooms will run; raises the stakes of FR-003 either way                                                             |

### Verdicts on the owner's decisions

- **FR-003 C, on for all new rooms: mixed, partly against.** For: unstructured multi-round discussion degrades through conformity and sycophancy (E1, E4), and this spec's structure targets exactly those failures (E7, E8, E13). Against: with mechanics on, rounds after round 1 become sequential (FR-009), so new rooms see more peer exposure than today's independent default, which 002 research R1 chose for conformity reasons; several studies find more discussion doesn't beat cheaper single-agent answers and can lower accuracy (E1, E2, E3). No study tests these mechanics against independent rounds in open-ended rooms. Defaults stick (E18), so this choice decides what most rooms run. Not changed; see the evidence note in the spec.
- **FR-010 B, fixed-rule answer turn: supported.** Sequential turns beat simultaneous talk (E6); an addressed question making an answer due next is the human norm (E15); deterministic selection is a documented framework pattern (E9). Found no evidence that model-chosen speakers do better.
- **FR-040 A, each member's own model reacts: supported on diversity, with a cost caution.** Diverse roles carry the multi-agent gain and homogeneous debate does poorly (E6, E2), which argues against one shared reaction model. The cost is real (E2, E3), so keeping backchannel off by default (FR-041) is also supported. Reactions can herd unless given blind and shown as counts (E5).
- **Existing rooms stay off unless turned on: neutral.** No direct evidence. It keeps owners' existing rooms on the independent behaviour chosen in 002 R1, and defaults research (E18) only says most will stay as they are.

### Changes made from this review

1. FR-039: reactions are given blind (no member sees others' reactions to the same claim first), and members see tallies as counts only (E5, E17).
2. FR-036: when the only member holding a position concedes, the draft still shows the original position in the dissent section, marked conceded, with the cited reason (E1).
3. FR-029: each line of a chair's proposed synthesis cites the claim it rests on, and the state note lists members whose settled or disputed claims it leaves out (E10).
4. SC-009 (new): the replay reports each member's share of turns, claims and settled claims, measured from the transcript, not from perceived inclusion (E10).

### Suggested, and what was decided

- **Ranking (made, owner 2026-11-29):** E11 is the strongest positive result in the set, for facilitation moves (nudging quiet members, devil's advocate, summaries). The owner moved the "not yet heard from" nudges and the devil's advocate to P1 as their own story, US3.
- **Round count:** E1 and E4 show harm growing after round 2. The defaults (two building rounds, adaptive stop, 003's 6-round limit) are consistent with that; a lower default round limit for runs with mechanics on is a possible later change.
