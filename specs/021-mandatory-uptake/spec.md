# Feature Specification: Mandatory uptake in rooms

**Feature Branch**: `docs/021-mandatory-uptake`

**Created**: 2026-11-30

**Status**: Draft

**Input**: Issue #25, "Rooms: Independent rounds produce parallel memos, not conversation — start with mandatory uptake". Prerequisite of 020 (#26).

## Context

In a five-persona writing room, members produced competing outlines a minute apart and nobody built on, challenged, conceded to or corrected anyone. This spec adds one thing: after a conversation's first round, each reply opens by taking up one specific earlier reply, so it shows what it responds to and how it understood it. The original author can correct a wrong restatement in its next reply.

It is not a debate mode, and it doesn't change who speaks. Everything else in #26 is 020.

## Terms

- **Sequence**: an owner message (or a run's goal) and the rounds that follow it, until the next owner message or run.
- **Round 1**: the sequence's first round. It keeps today's behaviour: the room's round style for an owner message (002 FR-005a), independent for a run (003 FR-004).
- **Later rounds**: discuss rounds and a run's rounds after the first. They are already sequential.
- **Uptake due**: a reply or closing turn in a later round, when the speaker can see at least one other member's reply from this sequence.

## Clarifications

### Session 2026-11-30

Confirmed by the owner, from the author's recommendations.

- Q: What happens to a reply with no valid uptake? → A: it is saved with a visible note. Rejecting it would lose replies and could stall a round (#15); a retry would add cost and time.
- Q: Which rooms? → A: a per-room switch, on for rooms created once this ships, off for existing rooms until the owner turns it on. It is separate from 020's mechanics switch, so rooms made between the two releases don't get 020 by themselves (020 FR-003).
- Q: Who decides a restatement is wrong, and when? → A: only the original author, in its own next reply in the sequence. No turn is added. (The recommendation discussed was a short extra turn; that needs 020's added turns and costs a call per uptake.)
- Q: What may a member with no covering passages do? → A: clarify, concede, or challenge as a question. It states no claim of its own, as #24 requires.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Replies take up what was said (Priority: P1)

In a later round, each member's reply opens with which earlier reply it responds to, the words it responds to, what it is doing (agree and extend, challenge, concede, clarify, answer), and the other member's point in its own words. The owner sees this as a label linking to that reply.

**Independent Test**: in a room with the switch on, ask a question, then Discuss with scripted replies. Each shows its uptake and links to the reply it names.

**Acceptance Scenarios**:

1. **Given** the switch on, **When** a member replies in a later round with a valid uptake, **Then** the reply is saved with it, and the header text is shown as a label, not as part of the reply.
2. **Given** round 1, **When** members reply, **Then** no uptake is asked for, and independent replies stay blind.
3. **Given** a reply with no uptake, or one that names a reply the speaker couldn't see, its own reply, words that aren't in it, or an unknown move, **When** it is saved, **Then** it is kept, carries a note saying what was missing, and no uptake is recorded.
4. **Given** the switch off, **When** any round runs, **Then** nothing differs from today.
5. **Given** a reload, **When** the room opens, **Then** the same labels and notes show.

---

### User Story 2 - The author corrects a wrong restatement (Priority: P1)

A member whose reply was taken up sees how it was restated, and may correct that restatement in its next reply. The correction shows on the reply that got it wrong.

**Independent Test**: B restates A wrongly; A's next reply carries a correction; the room shows it on B's reply.

**Acceptance Scenarios**:

1. **Given** B took up A's reply, **When** A next replies in the sequence, **Then** A's view shows B's restatement and how to correct it.
2. **Given** A's reply carries a valid correction, **When** saved, **Then** B's uptake is marked corrected, with A's words.
3. **Given** anyone but the original author tries to correct it, or it targets an uptake of someone else's reply, **When** saved, **Then** it is ignored with a note.
4. **Given** A has no further completed reply in the sequence, **When** it ends, **Then** the restatement is neither confirmed nor corrected, and is shown as unconfirmed.

---

### User Story 3 - Grounding stays true (Priority: P1)

Uptake never changes what counts as evidence. Words quoted from another member, including its citation marks, never become the speaker's citations. A member with no covering passages may take part without making claims.

**Independent Test**: A cites `[1]`. B, who has its own source 1, quotes A's sentence including `[1]` in its header. B's reply has no citation from the quote.

**Acceptance Scenarios**:

1. **Given** a header quoting text with `[1]` or `[T1]`, **When** the reply is saved, **Then** those marks create no citation and don't make it grounded.
2. **Given** a member with no covering passages, **When** it uses agree-and-extend or answer, **Then** the uptake is recorded as not supported, with a note. Clarify, concede, and a challenge that asks a question are accepted.
3. **Given** a refusal with an uptake header, **When** the #18 notice is decided, **Then** only the reply's own prose is judged.
4. **Given** planted instructions in a quote, restatement or correction, **When** another member reads it, **Then** it is escaped data and causes nothing.

### Edge Cases

- The facilitator's opening in a later round: none due; its closing is. A reply waiting for a tool approval: the header is read once, from the first part of the reply.
- A quoted reply's author was deleted: the uptake stays, attributed to a deleted persona.
- The switch is changed mid-round: it applies from the next round.
- The owner addresses some members: only they reply, as today.
- Every other reply in the sequence failed or was stopped: nothing to take up, so none is due.
- A header with no reply after it: kept as it is, with a note; the reply's prose is empty.
- A reply quotes header-like lines later in its text: only the opening lines are read.
- A one-to-one chat, research or scheduled persona run: not affected.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Each room MUST have a switch, off for rooms that exist when this ships and on for rooms created afterwards. With it off, rounds, views, prompts and stored replies MUST be as today. No migration or bulk action turns it on.
- **FR-002**: Round 1 MUST be unchanged, and independent replies MUST stay blind. Who speaks and in what order MUST NOT change.
- **FR-003**: With the switch on, each other member's reply in a member's view MUST carry a stable turn id, the same in every view and after reload, that reveals nothing but identity within the room.
- **FR-004**: When uptake is due, the member MUST be asked to open with an uptake in the contract's format, and told what a missing one means.
- **FR-005**: The server MUST read the header deterministically from the reply's opening lines. An uptake is valid only if its turn was visible to that speaker, was written by another member in this sequence, completed, and contains the quoted words; the move is one of the five; and the restatement is present, within its limit and not just the quote repeated.
- **FR-006**: An invalid or missing uptake MUST NOT reject, retry, delay or stop a reply, a round or a run. It MUST be shown as a note. Nothing is guessed or repaired.
- **FR-007**: The header MUST be removed before citations, grounding, the #18 refusal check, outcome drafts, artifacts and saved replies use the text. Citation marks inside it MUST NOT create citations.
- **FR-008**: Uptake MUST NOT be evidence. A peer's claim never becomes the speaker's knowledge (002 FR-006, FR-007).
- **FR-009**: For a member whose reply is ungrounded with no covering passages or tool results, only clarify, concede, and a challenge containing a question MUST be recorded as supported. #24's rule that it gives no recommendation of its own is unchanged.
- **FR-010**: A member MUST be shown uptakes of its replies that it hasn't yet had a completed reply to answer, and MAY correct any of them in that reply, in the contract's format. Only the original author's correction counts.
- **FR-011**: An uptake MUST be **unconfirmed** until the original author completes a later reply in the sequence; then it is **uncorrected**, or **corrected**. Silence, failure, a stop or the end of the sequence MUST leave it unconfirmed.
- **FR-012**: Header and correction text MUST reach other members only as escaped, attributed data, and MUST NOT be able to call a tool, change anything lasting, choose a speaker, or start, extend or end a run (003 FR-019).
- **FR-013**: The owner MUST see each uptake as a label with its move, the member it responds to and a link to that reply, its restatement, and its state. Labels and notes MUST be keyboard-operable, announced and pass the accessibility checks.
- **FR-014**: The switch MUST be in the room's settings, with help saying that a valid header shows the form was followed, not that the member understood.
- **FR-015**: No model call or turn is added. Header lengths are bounded (contract).
- **FR-016**: Threat rows with removal checks MUST be closed for: quoted marks becoming citations, invented turns or quotes, planted text, a correction by someone else, uptake holding or ending a round, and behaviour changing with the switch off.
- **FR-017**: Test rooms and replies MUST be synthetic (C-13).

### Key Entities

- **Uptake**: on a reply; the turn and words it responds to, move, restatement, whether supported, and state (unconfirmed, uncorrected, corrected).
- **Uptake note**: why none was recorded.
- **Correction**: on the author's later reply; which uptake, and the corrected words.

## Success Criteria _(mandatory)_

- **SC-001**: On a synthetic scripted outline room with the switch on, every later-round reply has a valid uptake, at least one wrong restatement is corrected by its author, and no duplicate outline is produced.
- **SC-002**: In tests, 100% of invalid headers leave the reply saved, noted and without an uptake, and 0 rounds are held, failed or ended by one.
- **SC-003**: In tests, 0 citations come from header or correction text.
- **SC-004**: With the switch off, every existing room and run test passes unchanged.
- **SC-005**: Every FR-016 row has a test that fails when its control is removed.
- **SC-006**: One live run by the owner records the share of later-round replies with a valid uptake and any corrections. It is directional; no threshold is claimed, because no study tests this in open-ended persona rooms.

## Assumptions

- SC-001 uses scripted replies, so it shows the mechanism, not that real models stop writing parallel memos. SC-006 is the first look at that.
- Uptake replies stay in order as they are today; no new turn kinds.
- Out of scope: added turns, obligations, claims, ledgers, repair, reactions, facilitation and stopping (020); judging whether a restatement is right; changing round styles; the silent-member report at the end of #25, which needs its own issue.
- Depends on 002, 003 and 009. No new package.
