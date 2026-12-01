# Feature Specification: Room conversation mechanics

**Feature Branch**: `docs/020-room-conversation-mechanics`

**Created**: 2026-11-29

**Status**: Draft

**Input**: Issue #26, "Rooms: add grounding, repair, sequential turns, and related conversation mechanics after uptake", with the owner's comment on facilitation modes (2026-11-29). Depends on issue #25, "Independent rounds produce parallel memos, not conversation — start with mandatory uptake".

## Context

A room (002) is two to five personas working on one topic in rounds, optionally led by a facilitator persona, toward an outcome the owner accepts. Rounds are **independent** (members answer blind to each other in that round), **in turn** (each member sees the replies before it) or **discuss** (owner-started, sequential). A run (003) chains rounds on its own: round 1 independent, later rounds discuss, ended by limits or the facilitator's goal-met report.

In a synthetic five-persona writing room, two members produced complete, competing chapter outlines a minute apart, and no member built on, challenged, conceded to or corrected another. The output was solo memos stapled together. Issue #25 adds the first fix: after round 1, a reply must open with a typed **uptake** of one specific earlier turn (`responds_to`, `move`, restatement), and a wrong restatement earns the original author a third-position correction.

This spec covers the rest of #26: mechanics 2–7, ranked there by impact and simplicity, and the guardrails the counter-evidence demands. It does not re-specify uptake. Every story here assumes #25 has shipped (FR-001).

**This is not a "let them debate" mode.** Multi-agent debate without structure can lower accuracy through conformity and cost two to three times the tokens of self-correction ([research.md](./research.md) R1). Every mechanic here exists to hear from every member, keep first answers independent, make position changes cite their reason, keep dissent, and stop when nothing new is settling.

### Terms

- **Common ground**: a claim the room has acknowledged and used. It is _not_ evidence. Citation grounding (constitution III) is unchanged: a persona still cites only its own sources, and a peer's claim never becomes its evidence (002 FR-006). The product shows common-ground state as "Settled" so it is never confused with a cited, grounded reply.
- **Ledger**: the room's record of claims, their states, open questions and repairs. The server keeps it. Models propose entries; only the rules in this spec move them.
- **Mechanics**: the rules in this spec, applied when a room has them on (FR-003).

## Clarifications

### Session 2026-11-29

- Q: How should facilitation work? → A: As a room setting, `facilitation: function | persona | layered`. **Function**: the server keeps the ledger, obligations and stopping silently, never argues or synthesizes. **Persona**: any member, including a user-built persona, can chair. **Layered**: both, with the function underneath. Default `layered` when a facilitator persona is assigned, `function` otherwise. The function owns enforcement; a persona-chair can't waive a rule, and any chair override is logged (owner, #26 comment, 2026-11-29). This amends 002 FR-015, which allowed no facilitation behaviour beyond the speaking order.
- Q: Should the mechanics be opt-in, on by default for discuss and run rounds, or on for all new rooms? → A: On for all new rooms (owner, 2026-11-29). Rooms that exist before this feature keep their current behaviour; the owner can turn the mechanics on for any of them in the room's settings, and nothing turns them on in bulk (FR-003).
  - **Evidence note** (research R8; acknowledged by the owner, 2026-11-29): mixed. The structure targets the conformity and sycophancy failures found in unguided debate ([arXiv:2509.05396](https://arxiv.org/abs/2509.05396), [arXiv:2509.23055](https://arxiv.org/abs/2509.23055)). But on by default makes new rooms' later rounds sequential, which means more peer exposure than today's independent default, and studies find more discussion often doesn't beat cheaper single-agent answers ([arXiv:2605.00914](https://arxiv.org/abs/2605.00914), [PMLR v235](https://proceedings.mlr.press/v235/smit24a.html)). The decision stands; the owner may revisit it after SC-001, SC-005 and SC-008. Leaving existing rooms off is neutral in the evidence.
  - **Reaffirmed** by the owner on 2026-11-29 after the evidence review: mechanics stay on for all new rooms.
- Q: Should a member's address block decide the next speaker, only create an obligation, or be advisory? → A: It only creates an obligation. The server adds the addressed member's answer turn directly after the current turn and otherwise keeps member order (owner, 2026-11-29). A model still never chooses who speaks, so 002 FR-005 and 003 FR-005/FR-019 are unchanged (FR-010). Evidence supports it (research R8): sequential turns beat simultaneous talk in ChatEval ([arXiv:2308.07201](https://arxiv.org/abs/2308.07201)); an addressed question makes an answer due next in human talk ([doi:10.2307/412243](https://doi.org/10.2307/412243)); fixed-function speaker selection is a documented AutoGen pattern ([docs](https://microsoft.github.io/autogen/0.2/docs/topics/groupchat/customized_speaker_selection/)).
- Q: Should the "not yet heard from" nudges and the devil's advocate wait for facilitation modes (P2)? → A: No. They move to P1 as their own story, US3 (owner, 2026-11-29), because they are the facilitation moves with the strongest evidence: summaries, nudging quiet members and a devil's advocate raised correct hidden-profile decisions from 32.6% to 56.5% (Córdova et al., [arXiv:2611.19652](https://arxiv.org/abs/2611.19652); research R8, E11).
- Q: Which model gives backchannel reactions? → A: Each member's own chat model, in persona (owner, 2026-11-29). Backchannel stays a separate setting, off by default, including in new rooms where the other mechanics are on (FR-040, FR-041). Evidence supports in-persona reactions (research R8): diverse roles carry the multi-agent gain ([arXiv:2308.07201](https://arxiv.org/abs/2308.07201)), and homogeneous debate costs more for no gain ([arXiv:2605.00914](https://arxiv.org/abs/2605.00914)), which also supports keeping it off by default.

### Session 2026-11-30 (brief F1–F6)

Code and constraints decide F2, F3 and F5. The choices below were recommended by the author and confirmed by the owner.

- Q: What may a member with no sources do as devil's advocate (F4)? → A: it isn't eligible. If no member is, the round records "no challenge possible".
- Q: Does the sequential rule override the owner's round style (F6)? → A: no. Later rounds are sequential already, so the style keeps governing round 1 and 002 FR-005a isn't amended. (An earlier suggestion was to amend it.)
- Q: May a settled claim with no source be a conclusion (F2)? → A: No; constitution III decides it. It is shown separately.
- Q: Does 020 share 021's switch? → A: No. Rooms made after 021 and before 020 would then get 020 by themselves, against FR-003. Mechanics have their own switch, and need uptake.

### Session 2026-12-01 (analysis C2–C4, U6–U9, I4–I6, A2, N1)

Fixed at the owner's request ("start 020"), against 021 as built. The constitution, 021 and the code decide most of it. The four choices below are the author's recommendations, **confirmed by the owner on 2026-12-01**:

- Q (A2): Does a repair awaiting the owner block `settled`, and may a run settle on unsourced claims alone? → A (owner): no to both.
- Q (I6): How does a member with no sources discharge an answer it owes? → A (owner): by asking or conceding (a supported uptake), or by declining. A decline ends the obligation as `declined` and is shown.
- Q (I6): Does its doubt or disagreement (US7) make it owe a challenge? → A (owner): no. The reaction is recorded; it isn't asked for a reason it may not give (#24).
- Q (I5): Taking a claim up with `clarify` is a question. Does it acknowledge or use the claim? → A (owner): no.

A consequence to weigh: in a room where no member has sources, only `concede` is supported, so almost nothing settles. The first live trial of 021 had such a room (4 of 5 uptakes unsupported).

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Questions get answered before a round closes (Priority: P1)

Members speak one at a time, each seeing every earlier turn. A turn can end by addressing one member with a question or challenge. That creates an **obligation**: the round doesn't close while it is open. The addressed member answers in an added turn, or the owner sees why it couldn't.

**Why this priority**: it turns parallel memos into exchanges with the least new machinery. Rooms already run sequential rounds.

**Independent Test**: in a three-member room with the mechanics on, script member A to address member C with a question. C's answer turn is added to the round, the round closes only after it, and the room view shows the question as answered.

**Acceptance Scenarios**:

1. **Given** mechanics on and a sequential round, **When** a member's turn ends with a valid address block naming another member and a question, **Then** an open obligation is recorded and an answer turn for that member is added to the round.
2. **Given** an open obligation, **When** every planned turn has finished, **Then** the round stays open until the answer turn finishes.
3. **Given** the addressed member's answer turn fails, is refused or the member leaves the room, **When** that happens, **Then** the obligation is marked lapsed with the reason, and the round can close.
4. **Given** an open obligation, **When** the owner stops the round, **Then** the round stops at once and the obligation is marked lapsed (stopped).
5. **Given** a member addresses itself, a non-member, or a member already owed an answer in this round, **When** the turn is saved, **Then** no obligation is created and the turn carries a visible note saying why.
6. **Given** a run, **When** a member asks another a question, **Then** the answer turn is taken in the same round, before it closes.
7. **Given** the addressed member has no source that covers the question, **When** it answers, **Then** it may ask, concede or decline; a decline ends the obligation as declined, and is shown.
8. **Given** a round has reached its added-turn cap, **When** another obligation is raised, **Then** it is recorded as carried to the next round, not answered in this one.

---

### User Story 2 - A visible ledger of what the room has settled (Priority: P1)

Each turn may declare up to a few short claims. Claims move from **proposed** to **acknowledged** to **settled**, or to **disputed** or **in repair**. Only settled claims feed the outcome draft; disputed ones go into it as dissent, verbatim. The owner sees the ledger beside the room, so later turns build on settled points instead of re-deriving them.

**Why this priority**: silence must not count as acceptance. Today any unreacted-to statement can enter an outcome.

**Independent Test**: script a claim, a peer uptake that agrees and extends it, and the author not correcting the restatement. The claim reaches settled, and the outcome draft cites it. A second claim nobody takes up stays proposed and is absent from the draft's conclusions.

**Acceptance Scenarios**:

1. **Given** a turn declares a claim, **When** it is saved, **Then** the claim appears in the ledger as proposed, linked to its turn.
2. **Given** a proposed claim, **When** a later turn by another member takes it up with a supported `agree-and-extend`, `answer` or `concede`, **Then** it becomes acknowledged.
3. **Given** an acknowledged claim, **When** a member other than the author uses it in a later relevant turn and the author doesn't correct that member's restatement in the author's next turn, **Then** it becomes settled.
4. **Given** a claim marked load-bearing, **When** only acknowledgement exists, **Then** it does not become settled; it needs the use evidence in scenario 3.
5. **Given** a claim taken up with `challenge`, **When** that turn is saved, **Then** the claim becomes disputed, with the challenging turn linked.
6. **Given** a room with settled, disputed and proposed claims, **When** the owner asks for an outcome draft, **Then** conclusions cite only settled claims, every disputed claim appears in a dissent section in its original words with its authors, and proposed claims are listed as unaddressed.
7. **Given** a reload, **When** the room opens, **Then** the ledger shows the same states and the evidence turn for each change.

---

### User Story 3 - Hear from everyone, with a devil's advocate (Priority: P1)

The room makes sure quiet members are heard and that someone pushes back. A member holding sources nobody else has cited, or a member who hasn't spoken, is nudged in its next turn to share what only it holds. From round 2, one member each round is the devil's advocate, asked to challenge the strongest current position with a reason. Both work in every facilitation mode, without the state note.

**Why this priority**: these are the facilitation moves with the strongest evidence. In a hidden-profile experiment, summaries, nudging quiet members and a devil's advocate raised correct group decisions from 32.6% to 56.5% (Córdova et al., [arXiv:2611.19652](https://arxiv.org/abs/2611.19652); research R8, E11). They target the duplicate-outline failure directly: unshared work never got taken up (Stasser & Titus, 1985). Moved to P1 by the owner on 2026-11-29.

**Independent Test**: in a three-member room with mechanics on, give member C a source nobody else cites. C's next turn carries the nudge, and the room shows it. In round 2 one member is named devil's advocate; in round 3 the role rotates. A devil's-advocate turn with no challenge is recorded as "no challenge raised".

**Acceptance Scenarios**:

1. **Given** a member holds cited sources no other member has cited in this room, or hasn't spoken, **When** its next turn starts, **Then** its view asks it for what only it holds, and the room shows the member as "not yet heard from".
2. **Given** a nudged member's turn cites one of those sources or it has now spoken, **When** the turn is saved, **Then** the nudge clears.
3. **Given** mechanics on, **When** a sequential round after round 1 starts, **Then** one member is named devil's advocate, rotating in member order and excluding the facilitator persona, so no eligible member holds the role twice before every eligible member has held it once. With no eligible member, the round records "no challenge possible".
4. **Given** a devil's advocate's turn, **When** it contains no `challenge` uptake, **Then** the room records "no challenge raised" for that round.
5. **Given** a two-member room, **When** rounds continue, **Then** the role alternates between the two members.

---

### User Story 4 - Fix misunderstandings before they spread (Priority: P2)

A member (or the owner) can flag a specific span of an earlier turn as unclear or misunderstood, without writing a full turn. The flag goes to the original author first, who gets a short repair turn to restate or correct it. The member who raised it then closes it as resolved or still broken. An unclosed repair keeps that claim out of the conclusions.

**Why this priority**: repair is how people stop small misunderstandings becoming false agreement. It needs the ledger (US2).

**Independent Test**: script member B to flag a span of A's turn as ambiguous. A gets a repair turn next, then B a close turn. Resolved: the claim continues its lifecycle. Still broken: it stays in repair and the draft lists it as unaddressed.

**Acceptance Scenarios**:

1. **Given** a turn includes a valid repair block naming an earlier turn, a quoted span and a type, **When** it is saved, **Then** a repair is opened, the related claim moves to in repair, and a repair turn for the original author is added next.
2. **Given** an open repair, **When** the author's repair turn finishes, **Then** a short close turn is added for the member who raised it, which must say resolved or still broken.
3. **Given** a repair still broken after the repair cycle limit, **When** the round ends, **Then** the claim stays in repair, is excluded from conclusions, and the outcome draft lists it as unaddressed.
4. **Given** the owner flags a span from the room view, **When** they submit, **Then** a repair opens with the owner as initiator, and the owner closes it. The round completes without waiting for them.
5. **Given** an author corrects their own claim in a repair turn or in their own next turn, **When** the room's quality figures are shown, **Then** the self-correction counts as a positive contribution, not a failure.

---

### User Story 5 - Facilitation that keeps the books and leaves judgment to the chair (Priority: P2)

The room's facilitation mode decides who keeps order. In **function** mode the server posts a fixed-schema state note at set points (agreed, contested, unaddressed, next speaker and why), with no opinions. In **persona** mode a member chairs. In **layered** mode the chair works on top of the function's state, drafting the proposed synthesis. The nudges and devil's advocate from US3 appear in the state note's fields.

**Why this priority**: the observed room's chair did both the bookkeeping and the chairing by hand. This builds on US1 and US2.

**Independent Test**: run a room in each mode with a user-built facilitator persona. In function mode, state notes appear with no persona voice. In layered mode, the chair's synthesis is subject to acceptance turns, and an attempt by the chair to mark a claim settled without evidence is refused and logged.

**Acceptance Scenarios**:

1. **Given** a room with no facilitator persona, **When** mechanics are on, **Then** facilitation defaults to function.
2. **Given** a facilitator persona is assigned, **When** mechanics are on, **Then** facilitation defaults to layered, and the owner can choose function, persona or layered.
3. **Given** function or layered mode, **When** a state point is reached, **Then** a state note with exactly the fixed fields is posted, built from the ledger with no model call.
4. **Given** a persona-chair's synthesis, **When** it is posted, **Then** it is treated as a proposal subject to acceptance turns, and its claims follow the ledger rules like any other member's.
5. **Given** a persona-chair asks to settle, dismiss or skip something the rules don't allow, **When** the request is processed, **Then** it is refused; any override the owner has allowed is applied and logged with who, what and why.

---

### User Story 6 - Phases and an adaptive stop (Priority: P2)

A multi-round conversation moves through phases. A run's round 1 is blind; an owner's follows the room's style (FR-002). **Building** rounds accept and add; disagreement is parked as a typed challenge rather than blocking. **Convergence** rounds require challenges, require any change of position to cite the turn that caused it (`concede_because`), and carry dissent into the outcome verbatim. A run stops when the settled-claim set stops changing, not only at a fixed count.

**Why this priority**: it is the guardrail against conformity and against wasted rounds. It uses US1–US5.

**Independent Test**: start a run with mechanics on. Round 1 is independent; a building-round turn that tries to block is saved with its objection parked; a convergence-round position change without `concede_because` is flagged and not applied; the run ends as "settled" when two rounds pass with no change to the settled set.

**Acceptance Scenarios**:

1. **Given** mechanics on, **When** a run starts, **Then** its round 1 is independent whatever the room's style (003 FR-004). **When** an owner message starts a sequence, **Then** round 1 follows the room's style (002 FR-005a).
2. **Given** a building round, **When** a turn takes up a claim with `challenge`, **Then** the challenge is parked in the ledger and the claim stays acknowledged rather than becoming disputed until convergence.
3. **Given** a convergence round, **When** a member's declared position differs from its previous one and the turn has no valid `concede_because`, **Then** the change is not recorded as a concession, and the turn carries a note.
4. **Given** a convergence round, **When** no member challenges anything, **Then** the devil's advocate's turn must contain a challenge, or the state note records "no challenge raised".
5. **Given** a run, **When** the settled-claim set is unchanged for the configured number of consecutive rounds and no obligation or repair is open, **Then** the run ends with reason "settled" and drafts as on goal met.
6. **Given** a run, **When** any 003 limit is reached first, **Then** that limit ends it; the adaptive stop can only end a run earlier, never extend it.

---

### User Story 7 - Quick reactions to each claim (Priority: P3)

After a turn, each other member gives a one-word reaction to each new claim: follow, agree, doubt, disagree or lost. A "lost" opens a repair; a doubt or disagreement makes the doubter the next speaker. Early diversity and late convergence of reactions is shown as room health.

**Why this priority**: valuable but the costliest mechanic: each other member's own model is called after every turn that declares claims (FR-040), so it stays off by default.

**Independent Test**: with a mock model, script reactions: one "lost" opens a repair on that claim; one "disagree" puts that member next; the health figure reflects the mix.

**Acceptance Scenarios**:

1. **Given** backchannel on, **When** a turn declaring claims finishes, **Then** each other member records exactly one reaction per new claim, from the five allowed values.
2. **Given** a "lost" reaction, **When** recorded, **Then** a repair opens for that member and claim (US4).
3. **Given** a "doubt" or "disagree", **When** recorded, **Then** that member's turn is added directly after the current one under FR-010's rule.
4. **Given** the reaction pass would exceed the run's token budget, **When** it is due, **Then** it is skipped for that turn and the room shows that it was.

### Edge Cases

- Two members address each other back and forth: the per-pair limit (FR-011) carries further questions to the next round.
- The addressed member has a tool approval pending: the round waits as today (002 FR-012); the obligation stays open.
- A member was silent for a long time in an independent round (as seen in testing): obligations never extend the existing turn time-out, and a lapsed obligation never holds the room (#15 regression).
- The owner closes the page during an owner's round: added turns due and not started lapse two minutes after they became due, and the room unlocks when it is next read or a round starts. A run's turns never lapse by the clock: the run takes them, however long it pauses for an approval or for the owner typing.
- A member owes two answers in one round (to different members): each is its own turn, matched by its slot id.
- A repair quotes a peer's `[1]`, or a block is malformed: no citation comes from it. Peers' marks are never shown (021), and blocks are removed before citations are read.
- No member has any source: only a concession is supported, so almost nothing settles; nothing reaches conclusions, and no round has a devil's advocate.
- A model omits or garbles a block: the turn is saved as prose, nothing is added to the ledger from it, and the turn shows "no structured blocks read". A malformed block is never guessed at.
- A block contains planted instructions: it is untrusted data, escaped in every view (009 I1), and can't change state beyond what its typed fields allow.
- A persona is deleted: its claims stay attributed to a deleted persona; its open obligations and repairs lapse.
- A room with two members: devil's advocate alternates; "not yet heard from" still works.
- The owner switches facilitation mode or turns mechanics off mid-round: the change applies from the next round; the ledger is kept.
- The owner names specific members in a message: only they get planned turns; added answer turns still follow FR-010.
- A room created before this feature: mechanics stay off until the owner turns them on; turning them on starts an empty ledger, and earlier turns stay as they were.
- Every member agrees immediately in round 2: the state note marks "early convergence", and the next round is a convergence round with a devil's advocate.
- A claim's author is wrong and nobody notices: the honest limit. The ledger records acceptance, not truth; the outcome draft keeps the owner's review (002 FR-017).
- A room with an existing history turns mechanics on: earlier turns have no claims; the ledger starts empty.

## Requirements _(mandatory)_

### Functional Requirements

**Dependency and switch**

- **FR-001**: This feature MUST NOT ship before 021 (mandatory uptake, #25): its stable turn ids, uptake header, author's correction and the uptake states unconfirmed, uncorrected and corrected ([021 contract](../021-mandatory-uptake/contracts/uptake.md)). US2's "acknowledged" and "settled" rules read them, and only **supported** uptakes count (FR-015). 021's rules on silence hold here too: a reply that says nothing answers nothing, acknowledges nothing and lets nothing stand.
- **FR-002**: A **sequence** is 021's: an owner message or a run's goal, and the rounds that follow until the next. Round 1 MUST keep today's behaviour: the owner's round style for an owner message (002 FR-005a), independent for a run (003 FR-004). No mechanic here may show a member another member's same-round reply in an independent round.
- **FR-003**: The mechanics MUST be a per-room setting the owner can turn on and off. It MUST be on for every room created after this feature ships. Rooms that existed before keep the mechanics off, and behave exactly as today, until the owner turns them on in that room's settings; no migration or bulk action turns them on. It is separate from 021's uptake switch: turning mechanics on turns uptake on, and uptake can't be turned off while mechanics are on. New rooms stay off until every P1 story has landed (plan D10).
- **FR-004**: Turning mechanics off MUST return the room to its behaviour before 020 exactly (uptake keeps its own setting), keeping the ledger readable.

**Structured blocks**

- **FR-005**: A turn MAY end with typed blocks: address (one member and a question or challenge), claims (at most 3 short claims, each optionally marked load-bearing), repair (an earlier turn id, an exact quoted span, a type), position and `concede_because` (turn ids). Their format is in [contracts/turn-blocks.md](./contracts/turn-blocks.md).
- **FR-006**: The server MUST parse blocks deterministically and act only on valid ones. Turn ids MUST be ones the speaker could see; quoted spans MUST appear in that turn. An invalid block MUST be ignored with a visible note, never repaired by guessing. Blocks MUST be removed from the reply's text, text part by text part, before citations, the #18 refusal check, saving and outcome drafts, and kept only in metadata, also for stopped and failed replies. Only the contract's exact shape is a block: nothing else may be removed or lose a citation, whatever words it starts with. Marks inside a block MUST NOT create citations.
- **FR-007**: Blocks MUST be shown to the owner as readable labels, not raw text, and MUST be passed to other members only as escaped, attributed data (002 FR-006).
- **FR-008**: No block may call a tool, change a persona, memory, knowledge source, schedule or setting, start or extend a run, or raise a limit (constitution IV; 003 FR-019, FR-020).

**Sequential turns and obligations (mechanic 2)**

- **FR-009**: Rounds after round 1 are sequential, each turn seeing all earlier turns. They already are (discuss rounds and a run's later rounds), so 002 FR-005a isn't amended: the owner's round style keeps governing round 1.
- **FR-010**: A valid address block MUST NOT decide who speaks. It creates an obligation (FR-011), and the server adds the addressed member's answer turn directly after the current turn by that fixed rule; the rest of the round keeps member order. A model never chooses the speaker, so 002 FR-005 and 003 FR-005/FR-019 are unchanged.
- **FR-011**: A valid address block MUST create an obligation. A round MUST NOT complete while an obligation is open, except that each obligation MUST end as answered, declined, lapsed (failed, refused, member left, stopped, not started) or carried (cap reached). It applies in an owner's round and in a run's, and a run's round MUST take its added turns before it finishes. Limits: one open obligation per addressed member, two exchanges per pair per round, and at most `members + 2` added turns per round.
- **FR-012**: An answer turn MUST be asked for an uptake of the question's turn, in any round, whatever 021 says is due. A supported one (021 FR-009) in a reply that says something answers it. A completed answer turn that says something, with no supported uptake of that turn, from a member with no covering sources or tool results, ends it as **declined**. From any other member, or with no text, it is asked once more if the round's cap allows, and then lapses as unanswered.
- **FR-013**: The owner's Stop MUST end a round at once whatever its obligations (002 FR-008). A lapsed or carried obligation MUST NOT hold the room's active-round lock. Neither may anything that waits for the owner, or a turn that never starts: in an owner's round, an added turn not started within two minutes of becoming due MUST lapse, checked whenever the room is read or a round starts, so a closed page can't leave a room locked. The clock MUST NOT run while any approval in the round is pending, and MUST NOT apply to a run's round, which is never driven by a page (constitution IV: a run pauses for approvals and for the owner typing, and loses nothing by it). Lapsing and starting a turn MUST exclude each other: whichever comes first wins, and the other does nothing.

**Ledger and claim lifecycle (mechanic 3)**

- **FR-014**: The server MUST record each valid claim as proposed, with its author, turn and round, and the **citations it names**. A claim is **grounded** only if it names at least one mark that is among the citations its own reply was saved with; a citation elsewhere in the reply doesn't ground it. Grounding is fixed when the claim is recorded and never inherited from a peer. It says the claim names a source, not that the source supports it (FR-046).
- **FR-015**: A claim MUST move only by these rules, each recorded with its evidence turn and actor: proposed → acknowledged (a non-author's **supported** uptake of its turn with `agree-and-extend`, `answer` or `concede`); acknowledged → settled (a non-author's later turn uses it, by a **supported** `agree-and-extend`, `answer` or `concede` uptake of the claim's turn or a turn that took it up, and that restatement is **uncorrected** in 021's sense: the author has completed a later reply in the sequence and didn't correct it. An unconfirmed restatement, including an author with no further reply, never settles a claim); any → disputed (a **supported** `challenge` uptake, outside building rounds); any → in repair (an open repair on its span); in repair → previous state (resolved) or stays (still broken); disputed → settled only by the challenger's `concede` with `concede_because`.
- **FR-016**: A load-bearing claim MUST NOT become settled from acknowledgement alone; it needs the use evidence in FR-015.
- **FR-017**: Silence MUST NOT advance a claim.
- **FR-018**: Ledger state MUST never count as citation evidence. A member's turn still cites only its own sources; using a peer's settled claim gives that member no citation (constitution III; 002 FR-006, FR-007).
- **FR-019**: The owner MUST see the ledger beside the room: claims by state, with authors, evidence turns and open obligations and repairs, keyboard-operable and announced.
- **FR-020**: Each member's view MUST include a compact summary of settled claims, so later turns build on them; the summary MUST be bounded in size, with the full ledger one click away for the owner.

**Hearing from everyone (part of mechanic 6, P1; research R8, E11)**

- **FR-028**: "Not yet heard from" MUST name members whose cited sources in this room have not been cited by anyone else, and members with no turn yet. Each such member's next turn MUST ask it for what only it holds, and the room MUST show the nudge. The nudge clears when the member cites one of those sources or takes its first turn. It works in every facilitation mode and doesn't need the state note, which shows the same list (FR-027).
- **FR-031**: From round 2 of any sequence with mechanics on, each sequential round MUST appoint a devil's advocate by deterministic rotation in member order, excluding the facilitator persona and any member that hasn't cited its own sources in this sequence: such a member may not give a reason of its own (#24, 021 FR-009). If no member is eligible, the round has none and records "no challenge possible". Its turn asks it to challenge the strongest current position with a reason; a turn with no challenge is recorded as "no challenge raised". In building rounds its challenge is parked like any other (FR-034).

**Repair (mechanic 5)**

- **FR-021**: A valid repair block, or the owner's flag on a span, MUST open a repair (types: unclear, ambiguous, misheard, wrong-reference), naming the initiator, turn and span.
- **FR-022**: A repair MUST go to the original author first, as a short repair turn added next. Then the initiator MUST get a short close turn that says resolved or still broken. A repair turn is not a full turn: it carries no new claims except a corrected version of the repaired one. A repair the owner raised never holds a round: if the owner hasn't closed it when the round's turns are done, the round completes, the repair stays awaiting the owner, and the claim stays in repair until they do.
- **FR-023**: At most two repair cycles per claim per round. An unclosed or still-broken repair MUST keep that claim out of conclusions and list it as unaddressed.
- **FR-024**: A self-correction (the author correcting its own claim, prompted or not) MUST count as a positive contribution in any quality figure the room shows.

**Facilitation (mechanic 6)**

- **FR-025**: Each room MUST have a facilitation mode, `function`, `persona` or `layered`, defaulting to `layered` with a facilitator persona and `function` without. Any member, including a user-built persona, can be the facilitator.
- **FR-026**: The function MUST be the only writer of ledger, obligation and repair state. It MUST NOT produce opinions, synthesis or arguments, and MUST make no model call for its state notes. Every ledger write MUST be made under a lock on its round, at READ COMMITTED, so two turns finishing together can't lose or repeat one, and tested on a real Postgres with several connections: the test database has one, so it can't show this.
- **FR-027**: In function and layered modes, a state note MUST be posted at the start of each round after round 1 and when a round closes, with exactly: Agreed, Contested, Unaddressed, Not yet heard from, Proposed synthesis (layered or persona: the chair's latest; function: none), Next speaker and why.
- **FR-029**: A persona-chair's synthesis MUST be a proposal: its claims enter the ledger as proposed and follow FR-015. The outcome draft MAY use it only for settled claims. Each line of the proposed synthesis MUST cite the claim it rests on, and the state note MUST list members whose settled or disputed claims the synthesis leaves out (research R8, E10).
- **FR-030**: A persona-chair MUST NOT waive a rule. The owner MAY allow an override (for example, close a round with an obligation open); each override MUST be logged with actor, action, reason and time, shown in the room, and kept with the round.
- **FR-032**: Function and persona facilitation MUST be able to run in the same round without two chairs: the persona-chair speaks in its 002 open and close slots; the function posts state notes, which are not turns and are not shown to models as any persona's words.

**Phases and adaptive stop (mechanic 7)**

- **FR-033**: A sequence with mechanics on MUST move through: round 1, in the style FR-002 gives it; building rounds; convergence rounds. Default: two building rounds, then convergence. The state note names the phase.
- **FR-034**: In building rounds, a `challenge` MUST be parked: recorded against the claim and listed under Contested as parked, without moving it to disputed until the first convergence round.
- **FR-035**: In convergence rounds, a change of a member's declared position MUST carry `concede_because` with at least one turn id it could see; without it the change is not recorded as a concession, and the turn shows a note.
- **FR-036**: Dissent MUST reach the outcome draft verbatim: every disputed or still-broken claim, in its author's original words, with authors, in a dissent section. 002's HOLD rule (FR-019) still applies; an outcome draft with any disputed load-bearing claim MUST be HOLD. When the only member holding a position concedes, the draft MUST still show the original position in the dissent section, marked conceded, with its cited reason (research R8, E1). **Conclusions MUST rest only on settled claims that are grounded, and MUST show each claim's own citations, opening the same passage or result.** A settled claim that isn't MUST appear in its own section, "Agreed, with no source", and never as a conclusion (constitution III).
- **FR-037**: A run with mechanics on MUST end with reason `settled` when the settled-claim set has not changed for two consecutive rounds after round 1 and no obligation, and no repair a member raised, is open. A repair awaiting the owner doesn't block it. A run with no settled, grounded claim MUST NOT end as `settled`. This is computed by the server from the ledger, never from a model's statement, and drafts as goal met does (003 FR-014).
- **FR-038**: All 003 limits (rounds, time, tokens) and end reasons MUST still apply; the adaptive stop can only end a run earlier. Added turns count towards them: the token and time limits MUST be checked before each added turn, and one that would start past a limit is lapsed (stopped).

**Backchannel (mechanic 4)**

- **FR-039**: With backchannel on, after a turn that declares claims, each other member MUST give one reaction per new claim: `ack-follow`, `agree`, `doubt`, `disagree` or `lost`. A `lost` MUST open a repair. A `doubt` or `disagree` MUST create a challenge obligation for that member, so the server adds its turn directly after the current one under FR-010's rule (counted against FR-011's cap), unless that member hasn't cited its own sources in this sequence: then the reaction is recorded and creates nothing. Reactions MUST be given blind: no member sees other members' reactions to the same claim before giving its own. Members MUST see reaction tallies only as counts, never as listed reasons (research R8, E5).
- **FR-040**: Reactions MUST come from each reacting member's own chat model, in persona, with that member's own view of the room. Each member makes one short call per turn, covering all new claims in that turn. The calls for different members run in parallel; the next turn waits for them, up to a time limit, and a member that doesn't answer in time records no reaction. This adds up to one extra call per other member per claim-bearing turn (4 in a five-member room) and one model round-trip of waiting before the next turn.
- **FR-041**: Reactions MUST be charged to the run's token budget and skipped, visibly, when they would exceed it. Backchannel MUST be off by default even when mechanics are on.
- **FR-042**: The room MUST show a health figure: reaction diversity in early rounds and convergence in late rounds, with the honest-limits note (FR-046).

**Quality and honesty**

- **FR-043**: Every new control MUST be keyboard-operable, announced, and pass the project's accessibility checks.
- **FR-044**: Threat rows with removal checks MUST be closed for at least: block injection, invented turn ids or spans, ledger moves without evidence, chair overrides without a log, obligations locking a room, adaptive stop extending a run, peer claims used as citations, and backchannel cost overrun.
- **FR-045**: Test rooms and scenarios MUST be synthetic (C-13).
- **FR-046**: The room's help text MUST say plainly that these mechanics come from human-conversation research and structured-debate results on reasoning tasks, that no study has tested them in open-ended persona rooms, and that settled means accepted by the room, not true.

### Key Entities

- **Claim**: a short statement declared in a turn; has an author, turn, round, load-bearing flag and state. Never evidence.
- **Claim event**: an append-only record of a state change, with evidence turn, actor (function, persona-chair, owner) and whether it was an override.
- **Obligation**: an addressed question or challenge from one turn to one member; open, answered, lapsed (with reason) or carried.
- **Repair**: a flagged span of a turn, with initiator, type, cycles and status (open, resolved, still broken).
- **Reaction**: one member's one-word signal on one claim.
- **State note**: a server-built, fixed-schema summary posted at round boundaries; not a turn.
- **Room settings**: mechanics on or off, facilitation mode, backchannel on or off.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: In a replay of a synthetic four-member outline-drafting room with scripted mock replies, the room produces 0 duplicate deliverables and every claim used in the outcome draft's conclusions is settled and grounded.
- **SC-002**: In tests, 100% of rounds with obligations end with every obligation answered, lapsed or carried, and 0 rounds keep the room locked once every planned and added turn has ended or the owner stops it. Both include added turns that never start and repairs the owner leaves open. A run's round ends with every added turn taken, and 0 turns are dropped while a run is paused.
- **SC-003**: In tests, 0 ledger state changes happen without an evidence turn, and 0 claims reach settled through silence or acknowledgement alone when load-bearing.
- **SC-004**: In tests, 100% of position changes in convergence rounds without `concede_because` are not recorded as concessions, and 100% of disputed claims appear verbatim in the draft's dissent section.
- **SC-005**: On the synthetic scenario, a run with mechanics on (backchannel off) uses no more than 1.5 times the tokens of the same run without them, and ends as "settled" no later than the round limit.
- **SC-006**: In tests with an obedient mock model, planted text inside blocks causes 0 tool calls, 0 setting changes and 0 ledger moves beyond the block's typed fields.
- **SC-007**: Every threat row in FR-044 has a passing test that fails when its control is removed.
- **SC-008**: One live run by the owner on the synthetic scenario, with real models, is recorded as directional evidence only, with the honest-limits note.
- **SC-009**: The synthetic replay reports each member's share of turns, declared claims and settled claims, measured from the transcript rather than perceived inclusion, and no member's share of settled claims is zero when that member declared claims that were taken up (research R8, E10).
- **SC-010**: In tests, 100% of members flagged as not yet heard from carry the nudge in their next turn, and every sequential round after round 1 has either an eligible named devil's advocate, whose turn has a challenge or a recorded "no challenge raised", or a recorded "no challenge possible".

## Assumptions

- Defaults the owner may change when reviewing: 3 claims per turn, 2 repair cycles, `members + 2` added turns, 2 exchanges per pair, 2 building rounds, 2 stable rounds for the adaptive stop, a 1.5× token ceiling.
- Members produce blocks as plain text in their reply, as #25's header does. No provider-specific structured output is needed (constitution VI). Models that ignore the format just add nothing to the ledger.
- "Correct use" of a claim (FR-015) is judged deterministically: an uptake chain plus no correction from the author. The function does not judge truth or meaning.
- Owner-started rounds and runs both get the mechanics; phases and the adaptive stop matter mostly in runs.
- Rooms stay single-owner (C-03). The ledger is room data: deleted with the room, never exported with a persona, never memory.
- Out of scope: an unguided "let them debate" mode; models choosing members; voting; ledgers shared across rooms; turning the ledger into memory or knowledge; changing citation grounding; multi-user rooms (005); automatic acceptance of outcomes.
- The FAccT 2026 caution the owner's comment refers to is Parisi et al., "Real-Time Group Dynamics with LLM Facilitation" ([doi:10.1145/3805689.3812253](https://dl.acm.org/doi/10.1145/3805689.3812253)); it is not in the issue body yet (research R1, R8).
- Depends on 002 (rooms), 003 (runs), 009 (escaping, threat model) and 021 (#25).
