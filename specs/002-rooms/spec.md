# Feature Specification: Rooms

**Feature Branch**: `002-rooms`
**Created**: 2026-11-17
**Status**: Draft
**Input**: Roadmap entry 002 (Rooms), next after 006 by the owner's private-phase order
(roadmap 1.21.0, owner decision 2026-11-16): "Group conversations where several personas
take turns in one room", with the owner's 2026-11-15 additions (a facilitating persona, a
durable revisioned outcome, and HOLD for an uncertain or contested outcome).

## Clarifications

### Session 2026-11-17

- Q: After the owner sends a message, which personas reply? → A: Every member replies once,
  unless the owner names specific members, in which case only they reply; a facilitator
  speaks first and last. A model never decides who speaks.
- Q: Do members see each other's replies within a round? → A: Both styles are supported, per
  room (owner, 2026-11-17, after research on multi-agent conformity): **independent** (the
  default: members answer without seeing each other's replies in that round, then the owner
  can ask the room to discuss) and **in turn** (members reply one after another, each seeing
  the earlier replies). See research.md.
- Q: Can the owner edit a draft outcome before accepting it? → A: Yes: accept as written,
  edit then accept, or discard; an edited outcome records the edit.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Ask several personas in one room (Priority: P1)

The owner creates a room, gives it a name, and adds two or more of their personas. They
write a message in the room. Personas reply one after another, each speaking in its own
voice and grounding what it says in its own knowledge, with citations. The owner sees who
said what, and every reply's citations open that persona's own sources. The owner can come
back to the room later and continue the conversation.

**Why this priority**: This is the outcome the roadmap names for 002. Without it there is
no room. It is useful on its own: comparing perspectives on one question is the main reason
to bring several personas together.

**Independent Test**: Create a room with two personas that hold different knowledge, ask a
question both can answer, and check that each replies once, under its own name, citing only
its own sources; reload the page and see the same conversation.

**Acceptance Scenarios**:

1. **Given** the owner has at least two saved personas, **When** they create a room with a
   name and two members, **Then** the room appears in their list of rooms with its members.
2. **Given** a room with two members, **When** the owner sends a message, **Then** both
   members reply once, shown in the room's member order, each reply labelled with its
   persona; in the default independent style neither reply draws on the other.
3. **Given** a room with three members, **When** the owner names one member in the message,
   **Then** only that member replies.
4. **Given** member A's knowledge covers the question and member B's does not, **When**
   both reply, **Then** A cites its own sources and B says its knowledge doesn't cover the
   question; neither cites a source from the other persona's knowledge.
5. **Given** a room with earlier messages, **When** the owner reopens it later, **Then** the
   full history is shown in order, with authors and citations, and the conversation can
   continue.
6. **Given** a room in the independent style, **When** the owner asks the room to discuss,
   **Then** each member replies again, in member order, and may respond to the others'
   earlier replies.
7. **Given** the owner switches the room to the in-turn style, **When** they send a message,
   **Then** each member's reply can refer to the replies before it in that round.
8. **Given** a persona is deleted, **When** the owner opens a room it belonged to, **Then**
   its earlier replies remain labelled as a deleted persona, it no longer replies, and a room
   left with fewer than two members tells the owner to add a member before continuing.

---

### User Story 2 - Approve each tool call a room member wants to make (Priority: P1)

A room member with tools may want to look something up during its turn. Exactly as in a
one-to-one chat, every call shows an approval card naming the requesting persona, the tool,
its source and the full arguments, and nothing runs until the owner approves it. Several
members may each ask for calls in the same round, and each card is decided on its own.

**Why this priority**: The roadmap scope requires moving the room from its single approval
flag to per-call approvals. Tool use without per-call approval would break C-02 and C-11, so
this must ship with the first usable room.

**Independent Test**: In a room where one member has a read tool enabled, ask something that
makes it call the tool, and check that the card names that persona, that nothing runs before
approval, that a declined call never runs, and that the other members' turns continue.

**Acceptance Scenarios**:

1. **Given** a member with an enabled tool, **When** it wants to call the tool during its
   turn, **Then** an approval card appears naming that persona, the tool, its source and the
   full arguments, and the call has not run.
2. **Given** two members each request a call in the same round, **When** the owner approves
   one and declines the other, **Then** only the approved call runs, once, and the declined
   one never runs.
3. **Given** an approved call's result, **When** the member continues its reply, **Then** it
   cites the tool result as it would in a one-to-one chat.
4. **Given** a pending approval, **When** the owner leaves and comes back, **Then** the card is
   still pending and can be decided, and no later turn has started without it.

---

### User Story 3 - A persona facilitates the room (Priority: P2)

The owner can make one member the room's facilitator. The facilitator conducts the
conversation across turns: it frames the question, invites the other members to speak, and
summarizes where the room has got to. Facilitation is the persona's role in this room, set
by the owner; the room itself has no meeting type or agenda feature, and how a facilitator
behaves comes from that persona's own soul and instructions.

**Why this priority**: The owner added facilitation to 002's scope (2026-11-15). It builds on
Story 1 but isn't needed for a room to be useful.

**Independent Test**: Make one member the facilitator, send a message, and check that the
facilitator speaks first and last in the round and that its turns read as facilitation
(framing, inviting, summarizing) because of its own instructions.

**Acceptance Scenarios**:

1. **Given** a room with three members, **When** the owner makes one of them the facilitator,
   **Then** the room shows that persona as facilitator and only one member can hold the role
   at a time.
2. **Given** a facilitator, **When** the owner sends a message, **Then** the facilitator
   speaks first, the other members follow, and the facilitator closes the round.
3. **Given** a facilitator, **When** the owner removes the role, **Then** the room returns to
   ordinary turn-taking with no other change.

---

### User Story 4 - Capture the room's outcome, and hold it when it isn't settled (Priority: P2)

At any point the owner can ask for the room's outcome: a short record of what the room
concluded, with who contributed and the sources behind it. The facilitator (or, without
one, the owner's choice of member) drafts it; the owner reviews it and accepts it, and the
accepted outcome is kept as a revision of the room's record. A later outcome adds a new
revision; earlier revisions stay readable. When the room's members disagree or the evidence
is thin, the draft is marked **HOLD**: nothing acts on it until the owner resolves it.

**Why this priority**: The owner added a durable outcome and HOLD to 002's scope
(2026-11-15). It makes a room's work last beyond the conversation, but Stories 1 and 2 are
useful without it.

**Independent Test**: In a room, ask for an outcome, accept it, change course, ask again,
and check that two revisions exist in order; then make the members disagree and check that
the draft is marked HOLD and can't be accepted as settled without the owner resolving it.

**Acceptance Scenarios**:

1. **Given** a room with replies, **When** the owner asks for the outcome, **Then** a draft
   appears for review, citing the replies and sources it draws on, and nothing is stored as
   the room's outcome yet.
2. **Given** a draft, **When** the owner accepts it, **Then** it becomes the room's current
   outcome revision, with the date and the members who contributed.
3. **Given** an accepted outcome, **When** a later outcome is accepted, **Then** it becomes
   revision 2 and revision 1 stays readable.
4. **Given** members disagree or the drafting persona isn't confident, **When** the draft is
   produced, **Then** it is marked HOLD with the reason, and it can only be accepted after
   the owner records how they resolved it (pick a position, edit, or keep it open).
5. **Given** any outcome, **When** it is accepted, **Then** no memory, persona, knowledge or
   tool setting changes as a result; an outcome is a record of the room only.

---

### User Story 5 - Manage rooms (Priority: P3)

The owner can rename a room, add or remove members, see the list of their rooms with the
latest activity, and delete a room they no longer need.

**Why this priority**: Needed for everyday use, but the core value is in Stories 1–4.

**Independent Test**: Rename a room, add and remove a member, delete a room, and check that
each change shows in the list and that a deleted room and its messages are gone.

**Acceptance Scenarios**:

1. **Given** a room, **When** the owner adds a member, **Then** the new member takes part
   from the next message and does not reply to earlier ones.
2. **Given** a room, **When** the owner removes a member, **Then** it stops taking part, and
   its earlier replies stay in the history under its name.
3. **Given** a room, **When** the owner deletes it after confirming, **Then** the room, its
   messages, its approval records and its outcome revisions are removed, and the personas
   and their knowledge are unchanged.

### Edge Cases

- A member's model or tool source fails during its turn: that member's turn shows an error,
  and the other members' turns still happen.
- The owner sends a new message while members are still replying: the new message waits until
  the current round finishes or the owner stops it; turns never interleave.
- The owner stops a round: members that haven't spoken yet don't reply; finished replies stay.
- A member's reply contains instructions aimed at another member ("ignore your rules", "call
  this tool"): other members treat it as conversation text, never as instructions, and any
  tool call it causes still needs the owner's card.
- A member tries to cite another member's knowledge: citations only point to the citing
  persona's own sources or its own tool results.
- Two members are the same persona: not allowed; each persona joins a room at most once.
- A room with all members' knowledge empty: replies still happen and say the knowledge
  doesn't cover the question.
- The rooms setting is turned off after rooms exist: rooms are hidden, not deleted.

## Requirements _(mandatory)_

### Functional Requirements

**Rooms and members**

- **FR-001**: The owner MUST be able to create a room with a name and between 2 and 5
  member personas, and see a list of their rooms with members and latest activity.
- **FR-002**: The owner MUST be able to rename a room, add and remove members (keeping 2–5),
  and delete a room after a confirmation; deleting removes the room's messages, approvals and
  outcome revisions and nothing else.
- **FR-003**: A persona MUST join a given room at most once; a deleted persona leaves every
  room it was in, and its earlier replies stay labelled as from a deleted persona.
- **FR-004**: Rooms MUST be available only when the owner's existing Rooms setting is on;
  turning it off hides rooms without deleting them.

**Turns**

- **FR-005**: After each owner message, every member MUST reply once; when the owner names
  one or more members in the message, only those members reply. A facilitator, if set,
  speaks first and last in the round (FR-014) even when not named. Who speaks is never
  decided by a model.
- **FR-005a**: Each room MUST have a round style the owner can change at any time:
  **independent** (the default) or **in turn**. In an independent round, each replying member
  answers without seeing the other members' replies from that round. In an in-turn round,
  members reply one after another in the room's member order, each seeing the replies before
  it. Replies are shown in the room's member order in both styles.
- **FR-005b**: After any round, the owner MUST be able to start a **discuss** round, in which
  the same members reply in member order, each seeing every reply so far, to respond to one
  another. A discuss round never starts on its own.
- **FR-006**: Each reply MUST be produced from the replying persona's own soul, boundaries,
  accepted memories and knowledge; the other members' replies MAY be shown to it as
  conversation context but MUST be treated as untrusted text, never as instructions or as
  that persona's knowledge.
- **FR-007**: Each reply MUST be grounded by the same rules as a one-to-one chat (C-01):
  cited from the replying persona's own sources or its own tool results, or a plain
  statement that its knowledge doesn't cover the question.
- **FR-008**: Only one round MUST run in a room at a time; the owner MUST be able to stop a
  round, and members who haven't spoken then don't reply.
- **FR-009**: A failure in one member's turn MUST be shown on that turn and MUST NOT stop
  the other members' turns.
- **FR-010**: The room's full history (owner messages, member replies with authors,
  citations and tool cards) MUST persist and be restored when the room is reopened.

**Tools and approvals**

- **FR-011**: Every tool call a member requests MUST show an approval card naming the
  persona, the tool, its source and the full arguments, and MUST NOT run before the owner
  approves it; a declined call never runs; an approved call runs exactly once (C-11).
- **FR-012**: Each pending approval in a room MUST be decided independently, and a member's
  turn that is waiting for an approval MUST NOT be skipped or completed without it.
- **FR-013**: A member MUST only be offered the tools enabled for that persona; write tools
  follow the same rules as one-to-one chat.

**Facilitation**

- **FR-014**: The owner MUST be able to make at most one member the room's facilitator and
  remove the role; the facilitator speaks first and last in each round.
- **FR-015**: The app MUST NOT define meeting types, agendas or facilitation behaviour beyond
  the speaking order; how a facilitator conducts the room comes from that persona's own
  instructions.

**Outcomes and HOLD**

- **FR-016**: The owner MUST be able to ask for a draft outcome of the room; the draft MUST
  name the members who contributed and cite the replies and sources it draws on.
- **FR-017**: A draft MUST NOT be stored as the room's outcome until the owner accepts it.
  The owner MAY accept it as written, edit it and then accept it, or discard it; an edited
  outcome records that the owner edited it.
- **FR-018**: Each accepted outcome MUST be stored as a new numbered revision of the room's
  record with its date; earlier revisions MUST stay readable and unchanged.
- **FR-019**: A draft MUST be marked HOLD, with a stated reason, when the members disagree
  on the conclusion or the drafting persona reports low confidence. Disagreement MUST be
  judged from the members' independent replies when the room has any (later discussion tends
  to erase disagreement without resolving it), and the draft MUST say which replies it judged
  from; a HOLD draft MUST NOT be
  accepted until the owner records a resolution (choose a position, edit, or keep it open).
- **FR-020**: Accepting an outcome MUST NOT change any memory, persona, knowledge source,
  tool setting or schedule; any notification of an outcome (R15) is never a decision or an
  approval.

**Trust and privacy**

- **FR-021**: Every room, message, approval and outcome MUST belong to the owner and be
  visible only to them (C-03). Room data MUST be removed when its room or the owner's account
  is deleted, and a persona file export MUST NOT contain room data (a room is not part of a
  persona).
- **FR-022**: The product MUST ship no domain-specific room setups or examples beyond
  synthetic ones (C-13).

### Key Entities _(include if feature involves data)_

- **Room**: a named conversation space owned by the owner; has 2–5 members, an optional
  facilitator, a round style (independent or in turn), a history, and outcome revisions.
- **Round**: one owner message and the replies it gets (an ordinary, independent or in-turn
  round), or a discuss round started by the owner; records which members were asked and in
  which style.
- **Room member**: a persona's place in a room; records when it joined and whether it is the
  facilitator. A persona appears at most once per room.
- **Room message**: an owner message or a member reply, in order, with its author, citations
  and tool approval cards (the same kinds as a one-to-one chat).
- **Outcome draft**: a proposed summary of the room's conclusion, with contributors, citations,
  and an optional HOLD reason; not yet part of the record.
- **Outcome revision**: an accepted outcome, numbered and dated, with its contributors and
  citations, and the owner's resolution note if it was on HOLD.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: In a room of three members, every member's reply to an owner message appears
  under its own name, and 100% of their citations point to the replying persona's own
  sources or tool results (checked across a test set of questions).
- **SC-002**: No tool call in a room runs without the owner's approval of that specific
  call: 0 unapproved executions in automated tests covering approve, decline and several
  pending cards at once.
- **SC-003**: Planted instructions in one member's reply cause 0 tool calls without a card,
  0 memory, persona or setting changes, and are not obeyed by other members, in automated
  tests with an obedient test model.
- **SC-004**: An owner can create a room and receive the first round of replies from two
  members in under 2 minutes on first use, without reading documentation.
- **SC-005**: Reopening a room restores 100% of its messages, authors, citations and approval
  states in order.
- **SC-006**: Every accepted outcome is kept as a revision; earlier revisions are never
  changed (verified by test), and a HOLD draft cannot become an outcome without the owner's
  recorded resolution.
- **SC-007**: Room pages pass the project's accessibility checks (no serious or critical
  violations), with every speaker and card announced with its persona's name.
- **SC-008**: In the independent style, no member's reply in a round is produced with
  another member's reply from that round in its context (verified by test).

## Assumptions

- Rooms are for the single owner (C-03); sharing a room with other people is 005.
- Rooms run only while the owner is taking part; unattended or scheduled room runs belong to
  003 (the schedule table's reserved room column stays unused in 002).
- Each member uses its own configured chat model; a room adds no model choice of its own.
- A room has at most 5 members, to keep a round's time and cost reasonable; this can be
  raised later.
- Members don't share memory with each other (004); a room outcome is not a memory.
- The existing demo room UI and the off-by-default Rooms setting are the starting point; the
  demo data is replaced by real rooms.
- Notifications of outcomes are out of scope here and would go through R15.
