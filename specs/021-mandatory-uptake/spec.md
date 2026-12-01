# Feature Specification: Mandatory uptake in rooms

**Feature Branch**: `docs/021-mandatory-uptake`

**Created**: 2026-11-30

**Status**: Draft

**Input**: Issue #25, "Rooms: Independent rounds produce parallel memos, not conversation — start with mandatory uptake". Prerequisite of 020 (#26).

## Context

In a five-persona writing room, members produced competing outlines a minute apart and nobody built on, challenged, conceded to or corrected anyone. This spec adds one thing: after a conversation's first round, each reply opens by taking up one specific earlier reply, so it shows what it responds to and how it understood it. The original author can correct a wrong restatement in its next reply.

It is not a debate mode, and it doesn't change who speaks. Everything else in #26 is 020.

## Terms

- **Sequence**: a round that answers an owner message or a run's goal, and the rounds that follow it, until the next such round. A run is one sequence: a message the owner adds while it runs doesn't start another.
- **Round 1**: the sequence's first round. Its style is unchanged: the room's round style for an owner message (002 FR-005a), independent for a run (003 FR-004).
- **Sequential round**: a discuss round, a run's round after the first, or an owner message's round in an in-turn room.
- **Uptake due**: a reply or closing turn in a sequential round whose uptake is on, when the speaker can see at least one other member's completed reply from this sequence. Never in an independent round.
- **Citation mark**: anything the app reads as a citation, in every form it accepts (`[1]`, `[T1]`, `[1, 2]`, `【1†L1】`).

## Clarifications

### Session 2026-11-30

Confirmed by the owner, from the author's recommendations.

- Q: What happens to a reply with no valid uptake? → A: it is saved with a visible note. Rejecting it would lose replies and could stall a round (#15); a retry would add cost and time.
- Q: Which rooms? → A: a per-room switch, on for rooms created once this ships, off for existing rooms until the owner turns it on. It is separate from 020's mechanics switch, so rooms made between the two releases don't get 020 by themselves (020 FR-003).
- Q: Who decides a restatement is wrong, and when? → A: only the original author, in its own next reply in the sequence. No turn is added. (The recommendation discussed was a short extra turn; that needs 020's added turns and costs a call per uptake.)
- Q: What may a member with no covering passages do? → A: clarify, concede, or challenge as a question. It states no claim of its own, as #24 requires.

### Session 2026-11-30 (analysis C1, U1, A1, I1, U2, U3)

The owner asked for these findings to be fixed. The fixes follow from the constitution and the confirmed answers above; the owner chose A1 and the nudge (option B of five).

- Q (A1): Is uptake asked for in an in-turn room's owner rounds? → A: yes, from the first speaker who can see another member's reply. Independent rounds stay blind.
- Q: New rooms are independent by default, so a room used only by sending messages would still never have uptake. → A: after an independent round, the room suggests Discuss. The owner decides; nothing starts by itself. Rejected: an automatic discuss round (about twice the replies), uptake across messages (forces old topics into new questions), and in-turn as the default (gives up the separate views).
- Q (C1): How is a quoted mark kept from becoming a citation when the header isn't well formed? → A: members don't see each other's marks at all while uptake is on, so there is none to quote; marks on stray header lines are ignored as well.
- Q (I1, U2): Which reply may correct, and what if it can't? → A: the first completed reply in which the restatement was shown. Nothing not shown, or whose correction couldn't be read, counts as uncorrected.
- Q (U3): What does "from the next round" mean? → A: each round keeps the setting it started with.
- Q: A member with no sources may ask a question, but the #18 banner says its reply isn't from its sources. → A (owner): hide the banner only above a recorded clarify or challenge whose whole reply is questions, and keep the small line (first decided without limiting a clarify; the stricter rule was confirmed in the recorded review of #58). The risk: a claim phrased as a question loses the banner.
- Q: Does the member who got it wrong see the correction? → A: yes, as the other members do. The first contract showed it only to the owner, so it couldn't affect the conversation.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Replies take up what was said (Priority: P1)

In a sequential round, once another member has replied, each member's reply opens with which earlier reply it responds to, the words it responds to, what it is doing (agree and extend, challenge, concede, clarify, answer), and the other member's point in its own words. The owner sees this as a label linking to that reply.

**Independent Test**: in a room with the switch on, ask a question, then Discuss with scripted replies. Each shows its uptake and links to the reply it names.

**Acceptance Scenarios**:

1. **Given** the switch on, **When** a member whose uptake is due replies with a valid one, **Then** the reply is saved with it, and the header text is shown as a label, not as part of the reply.
2. **Given** an independent round, **When** members reply, **Then** no uptake is asked for, and replies stay blind. **Given** an in-turn owner round, **When** the second member replies, **Then** uptake is due.
3. **Given** a reply with no uptake, or one that names a reply the speaker couldn't see, its own reply, words that aren't in it, or an unknown move, **When** it is saved, **Then** it is kept, carries a note saying what was missing, and no uptake is recorded.
4. **Given** the switch off, **When** any round runs, **Then** nothing differs from today.
5. **Given** a reload, **When** the room opens, **Then** the same labels and notes show.
6. **Given** an owner's independent round has completed with replies from at least two members, **When** the room shows it, **Then** the room suggests Discuss, and no discuss round starts until the owner presses it.

---

### User Story 2 - The author corrects a wrong restatement (Priority: P1)

A member whose reply was taken up sees how it was restated, and may correct that restatement in its next reply. The correction shows on the reply that got it wrong.

**Independent Test**: B restates A wrongly; A's next reply carries a correction; the room shows it on B's reply.

**Acceptance Scenarios**:

1. **Given** B took up A's reply, **When** A next has a turn in the sequence, **Then** A's view shows B's restatement and how to correct it.
2. **Given** A's reply carries a valid correction, **When** saved, **Then** B's uptake is marked corrected, with A's words.
3. **Given** anyone but the original author tries to correct it, or it targets an uptake of someone else's reply, **When** saved, **Then** it is ignored with a note.
4. **Given** A has no further completed reply in the sequence, **When** it ends, **Then** the restatement is neither confirmed nor corrected, and is shown as unconfirmed.
5. **Given** A's correction is too long or can't be read, or there were more restatements than one reply may be shown, **Then** those affected stay unconfirmed, never uncorrected.

---

### User Story 3 - Grounding stays true (Priority: P1)

Uptake never changes what counts as evidence. Words quoted from another member, including its citation marks, never become the speaker's citations. A member with no covering passages may take part without making claims.

**Independent Test**: A cites `[1]`. B, who has its own source 1, quotes A's sentence including `[1]` in its header. B's reply has no citation from the quote.

**Acceptance Scenarios**:

1. **Given** a header quoting text with `[1]` or `[T1]`, **When** the reply is saved, **Then** those marks create no citation and don't make it grounded. The same holds when the header follows a preface, runs over several lines, or comes after a tool call.
2. **Given** a member with no covering passages, **When** it uses agree-and-extend or answer, **Then** the uptake is recorded as not supported, with a note. Clarify, concede, and a challenge that asks a question are accepted.
3. **Given** a refusal with an uptake header, **When** the #18 notice is decided, **Then** only the reply's own prose is judged.
4. **Given** planted instructions in a quote, restatement or correction, **When** another member reads it, **Then** it is escaped data and causes nothing.
5. **Given** a header before a tool call and the answer after it, **When** saved, **Then** the answer and its own citations are intact.
6. **Given** prose that starts "Correction:" and cites a source, **When** saved, **Then** its text and citation are kept.
7. **Given** a tool call waiting for approval before any text, and a header after it, **When** the reply finishes, **Then** the uptake is recorded and no "missing" note was shown.

### Edge Cases

- The facilitator's opening: none due; its closing in a sequential round is. A reply waiting for a tool approval: the first header is read, whether it comes before or after the approval, and kept when the reply resumes; a repeat is removed and not read.
- A quoted reply's author was deleted: the uptake stays, attributed to a deleted persona.
- The switch is changed mid-round: the round, including a reply resumed after an approval, keeps the setting it started with.
- The owner addresses some members: only they reply, as today.
- Every other reply in the sequence failed or was stopped: nothing to take up, so none is due.
- A header with no reply after it: the header is removed, no uptake is recorded, a note says the reply has no text, and the turn counts as finished. It lets no restatement stand and can't be taken up. A correction in it still counts (after the 2026-12-01 trial).
- A stopped or failed reply: any header it had streamed, complete or cut off, is removed before saving, and no uptake or correction is recorded from it.
- A line of the exact header shape inside a part: it stays in the text, isn't read, and its citation marks are ignored, with a note.
- Ordinary prose that happens to start "Correction:", "Restatement:" or "Move:": it is never a header, and keeps its text and citations.
- A member's own marks, anywhere else in its reply, work as today.
- A one-to-one chat, research or scheduled persona run: not affected.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Each room MUST have a switch, off for rooms that exist when this ships and on for rooms created afterwards. With it off, rounds, views, prompts and stored replies MUST be as today. No migration or bulk action turns it on.
- **FR-002**: Round styles, who speaks and in what order MUST NOT change. Independent rounds MUST stay blind and ask for no uptake. Each round MUST keep the uptake setting it started with, for all its turns, so a change applies from the next round.
- **FR-003**: In a round with uptake on, each other member's reply in a member's view MUST carry a stable turn id, the same in every view and after reload, that reveals nothing but identity within the room. The view MUST NOT contain any other member's citation marks, in any form the app accepts, in replies or restatements, whichever round they come from.
- **FR-004**: When uptake is due, the member MUST be asked to open with an uptake in the contract's format, and told what a missing one means.
- **FR-005**: The server MUST read the header deterministically, from the first part of the reply's text that opens with one (a reply has several parts when it uses tools), in the contract's exact shape, which includes a turn id. A reply resumed after an approval MUST be read the same way if no header was read before it. Text not in that shape is prose. Parts MUST NOT be joined before reading. An uptake is valid only if its turn was visible to that speaker, was written by another member in this sequence, completed, and contains the quoted words, both compared without citation marks; the move is one of the five; and the restatement is present, within its limit and not just the quote repeated.
- **FR-006**: An invalid or missing uptake MUST NOT reject, retry, delay or stop a reply, a round or a run. It MUST be shown as a note. Nothing is guessed or repaired. A reply waiting for an approval MUST NOT be noted as missing one.
- **FR-007**: The header MUST be removed before citations, grounding, the #18 refusal check, outcome drafts, artifacts and saved replies use the text. Citation marks inside it MUST NOT create citations. Every header that opens a part MUST be removed, repeats included; a line of the exact shape anywhere else MUST NOT create citations. Nothing else may be removed, joined or lose a citation, whatever words it starts with.
- **FR-008**: Uptake MUST NOT be evidence. A peer's claim never becomes the speaker's knowledge (002 FR-006, FR-007).
- **FR-009**: For a member whose reply is ungrounded with no covering passages or tool results, only clarify, concede, and a challenge containing a question MUST be recorded as supported. #24's rule that it gives no recommendation of its own is unchanged. A member whose turn is due and that has no covering passages MUST be told so, after the request; a member that has some MUST NOT.
- **FR-010**: At each turn a member MUST be shown the uptakes of its replies in this sequence that no completed reply of its own has yet been shown, oldest first, at most three, and which were shown MUST be recorded on the reply. It MAY correct any of them in that reply, in the contract's format. Only the original author's correction, in that reply, counts.
- **FR-011**: An uptake MUST be **unconfirmed** until the original author completes a reply in which it was shown. Then it is **corrected** if that reply has a valid correction for it, and otherwise **uncorrected**, except that it stays unconfirmed if that reply tried to correct it and couldn't be read, or tried to correct something that can't be matched to a shown uptake. It MUST NOT change after that. Silence, failure, a stop, not being shown, or the end of the sequence MUST leave it unconfirmed.
- **FR-012**: Header and correction text MUST reach other members only as escaped, attributed data, and MUST NOT be able to call a tool, change anything lasting, choose a speaker, or start, extend or end a run (003 FR-019). Every other member, including the one who got it wrong, MUST be shown a correction in this sequence.
- **FR-013**: The owner MUST see each uptake as a label with its move, the member it responds to and a link to that reply, its restatement, and its state. Labels and notes MUST be keyboard-operable, announced and pass the accessibility checks.
- **FR-014**: The switch MUST be in the room's settings, with help saying that a valid header shows the form was followed, not that the member understood.
- **FR-015**: No model call or turn is added. Header lengths are bounded (contract). The Discuss suggestion starts nothing by itself.
- **FR-016**: Threat rows with removal checks MUST be closed for: quoted marks becoming citations, invented turns or quotes, planted text, a correction by someone else, uptake holding or ending a round, and behaviour changing with the switch off.
- **FR-017**: Test rooms and replies MUST be synthetic (C-13).
- **FR-018**: In a room with the switch on and Discuss available, after an owner's independent round completes with completed replies that have text from at least two members, the room MUST say that members answered separately and that Discuss has them respond to each other, beside the existing Discuss button. It MUST be announced once without moving focus, be shown again after a reload, and go when another round or run starts. It MUST NOT be shown after a discuss, in-turn or run round, or with the switch off.
- **FR-019**: The #18 banner ("This persona's knowledge doesn't cover this…") MUST NOT be shown above a reply with a recorded, supported `clarify` or `challenge` every sentence of which is a question. The "Not grounded in this persona's knowledge" line MUST stay. Every other reply is as today. (FR-009 supports a `clarify` whatever it says, so it must be questions too. The owner confirmed this stricter rule in the recorded review of #58, 2026-11-30.)

### Key Entities

- **Uptake**: on a reply; the turn and words it responds to, move, restatement, whether supported, and state (unconfirmed, uncorrected, corrected).
- **Uptake note**: why none was recorded.
- **Correction**: on the author's later reply; which uptake, and the corrected words.

## Success Criteria _(mandatory)_

- **SC-001**: On a synthetic scripted outline room with the switch on, every reply whose uptake is due has a valid one, at least one wrong restatement is corrected by its author, and no duplicate outline is produced.
- **SC-002**: In tests, 100% of invalid headers leave the reply saved, noted and without an uptake, and 0 rounds are held, failed or ended by one.
- **SC-003**: In tests, 0 citations come from a peer's marks, or from header, correction or stray header text, for well-formed and malformed headers alike; and 0 characters or citations of a reply's prose are lost, with and without tool calls and approvals, including prose that starts with a header's key words.
- **SC-004**: With the switch off, every existing room and run test passes unchanged.
- **SC-005**: Every FR-016 row has a test that fails when its control is removed.
- **SC-006**: One live run by the owner records the share of due replies with a valid uptake and any corrections. It is directional; no threshold is claimed, because no study tests this in open-ended persona rooms.

## Assumptions

- SC-001 uses scripted replies, so it shows the mechanism, not that real models stop writing parallel memos. SC-006 is the first look at that.
- Uptake replies stay in order as they are today; no new turn kinds.
- A speaker can still invent a mark or repeat one from its own earlier replies, or from an owner message. That is today's behaviour and isn't changed here.
- Out of scope: added turns, obligations, claims, ledgers, repair, reactions, facilitation and stopping (020); judging whether a restatement is right; changing round styles; the silent-member report at the end of #25, which needs its own issue.
- Depends on 002, 003 and 009. No new package.
