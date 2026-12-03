# Feature Specification: Read tools without a card in a room's rounds

**Feature Branch**: `docs/022-room-preapproval`

**Created**: 2026-12-01

**Status**: Draft. The owner answered Q1–Q4 on 2026-12-01, and changed the round cap and the coverage on 2026-12-02 (one switch per room); no plan or code yet

**Input**: the owner, 2026-12-01, after the second uptake trial: "we may need to have auto approve on room rounds". Every lookup waits for a card, and in a Discuss round the later speakers wait behind it.

## Context

Today every tool call a room member makes waits for the owner's card (002 FR-011). The constitution allows an exception for read-only tools the owner has allow-listed for that persona, and never for a tool that writes, sends or spends. 012 built such an exception for scheduled runs (roadmap C-11 as amended; threat rows SR5–SR7, accepted risk SR-A2). Nothing pre-approves a call in a room.

**A room is a harder case than a schedule.** In a schedule one persona reads its own sources. In a room members read each other, and one may have just read a web page. Threat row RM1 says planted text in one member's reply can't make another act, partly because any call it causes "still needs a card". This feature removes that card for the calls it covers. A read can't change anything, but its **arguments go to the tool's server**: planted text could make a member put the room's words into a search. This spec limits that; it can't prevent it. Whether what is left is acceptable is the owner's decision (FR-019).

## Terms

- **Pre-approval**: a room's switch, "Read tools without a card in this room", with the list the owner confirmed when turning it on: each member's read-only tools, by member and server, fixed at that moment. Each entry is one tool of one member, so the list is still an allow-list for that persona (constitution, tools).
- **Automatic call**: a call that ran under one.
- **Covered round**: an independent round the owner started with Send. Discuss, an in-turn round and a run's rounds aren't (Q1, Q3).

## Clarifications

### Session 2026-12-01

Answered by the owner.

- Q1: In a run too? → A: **no**. Nobody is watching what leaves, and a run may follow a schedule.
- Q2: How many? → A: ~~6 per round~~ and 4 per reply (the trial's one researcher used 4). Past either, a card, as today. _Round cap changed to 8 on 2026-12-02; see that session._
- Q3: In which rounds? → A: **independent rounds only**. Members can't see each other's replies from that round, so what one has just read can't reach another before it calls. They do see earlier rounds', so this narrows the risk and doesn't remove it. Widening it later needs its own review.
- Q4: How long may an automatic call's arguments be? → A: **200 characters**, the longest text value and all of them together. Longer, a card. At most 1,600 characters a round can leave (8 × 200; 1,200 before 2026-12-02).

**What Q3 costs.** The wait that prompted this is mostly in Discuss, where speakers go one at a time, and Discuss isn't covered. In an independent round members already reply at the same time, so a card there holds up only its own reply, and the facilitator's turns. It saves the owner's clicks (4 in the trial), not the wait.

**The owner also said they accept the condition in FR-019 on these settings.** That is agreement to build on it. The accepted risk itself is recorded by the owner's review on GitHub of the PR that opens the gate, with the risk as built in front of them. That agreement was given for 1,200 characters a round; the PR that opens the gate puts the new figure, 1,600, in front of the owner.

### Session 2026-12-02

Answered by the owner, after the DC check of 2026-12-02: one independent round, two members with read-only Notion tools, 11 cards over 43 minutes (Ellis 4 lookups, Ruth 7 with an 8th waiting).

- Q: How many lookups may run without a card in one independent round, and in one reply? → A: **8 a round and 4 a reply**. The round cap rises from 6 so that two researchers' 4 each fit; the reply cap stays at 4 because each lookup's result (up to 8,000 characters, `MAX_RESULT_CHARS`) goes into that reply's context, and nothing yet checks a reply against its model's context window. On the DC check this would have left 3 or 4 cards instead of 11 or 12. Raising the reply cap later needs a trial and a context check per model.
- Q: Should a permission cover one tool, or more? → A: **one switch per room**. Turning it on lists every member's read-only tools set to "Needs approval", by member and server; one confirmation allows the whole list. It relaxes a member's own permissions and never widens them: Off stays off, a write or unknown tool always has its card, and no persona gains a tool it doesn't hold. The list is fixed when confirmed: a member who joins later, a new read tool, or a changed tool or server isn't covered until the owner confirms again, and the room says "Needs review". Replaces "one tool of one member".

### Session 2026-12-03

Answered by the owner, before PR2 (analysis findings U1, A1 and I1 of 2026-12-02).

- Q: Does the DC check room have a facilitator? → A: **No**. With no facilitator every member's turn in an independent round can be covered (FR-015), so the rerun of that room unchanged (SC-007) is a valid check of 022.
- Q: May a reply that resumes after a card make more lookups without a card? → A: **Yes, within its 4**, while its round is still running. Calls made before the card count towards the 4 and the round's 8. A card waits once the round has ended or was stopped, including for a reply resumed after that. Replaces the reading of User Story 2, scenario 4, under which every call after a card got one.
- Q: Where does the owner see which tools a room's members hold, and what each does in the room? → A: in a **"Tool permissions in this room"** section of room settings (User Story 3-5, FR-023). The owner asked for it on 2026-12-02; until now it was only in the tasks and the contract (analysis finding C1).
- Q: What bounds how much a reply's automatic results add to its context? → A: **the reply cap**: at most 4 automatic results of at most 8,000 characters each (32,000 in all; results the owner approves on a card in the same reply add to it, as today), plus the 180-second guard on the turn's time. No per-model context setting in 022; raising the reply cap later needs one. Replaces the test "with a small-context model setting", which no setting exists for.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - A researcher looks things up without a card each time (Priority: P1)

In a room, the owner turns on its switch and confirms the list of its members' read tools. In independent rounds they start, those tools run without a card. Each shows in its reply with its exact request and result, marked as run under the room's pre-approval. Everything else still waits.

**Independent Test**: confirm a list holding one read tool of one member; send a message in an independent room with scripted lookups. They run, are shown and can be cited; the same tool in Discuss, in an in-turn round, in chat, in another room and in a run still shows a card.

**Acceptance Scenarios**:

1. **Given** a pre-approval, **When** that member calls that tool in a covered round, **Then** it runs once with no card, and its card shows the exact request, the result and "Pre-approved for this room".
2. **Given** it, **When** a member calls a tool that isn't on the confirmed list (another member's, a write tool, or one the server added after confirming), **Then** a card waits.
3. **Given** it, **When** the tool is called in Discuss, an in-turn round, a chat, another room, a schedule or a run (including this room's), **Then** a card waits, or whatever applies there today.
4. **Given** a write tool, one of unknown kind, a disabled one or one set to Off, **When** the owner turns the switch on, **Then** it isn't on the list, and one forced into the table still waits or is denied.
5. **Given** no pre-approvals, **When** any round runs, **Then** nothing differs from today.

---

### User Story 2 - It stops by itself (Priority: P1)

Limits and changes put the card back, without the owner watching.

**Independent Test**: script nine lookups in a round over three members, and five in one reply. The ninth and the fifth wait for cards.

**Acceptance Scenarios**:

1. **Given** 8 automatic calls in a round or 4 in a reply, **When** another is made, **Then** a card waits. Two replies calling at once in an independent round never get a ninth.
2. **Given** arguments over the limit, **When** the call is made, **Then** a card waits.
3. **Given** the tool's definition or its server changed since it was allowed, **When** it is called, **Then** a card waits and the setting says "Needs review".
4. **Given** the round ended or was stopped, including for a reply resumed after that, **When** a call is made, **Then** a card waits. A reply resumed after a card while its round is still running keeps its count and may make the rest of its 4.
5. **Given** the owner's tool limit is reached, **When** a call is made, **Then** it fails as today, and isn't retried.

---

### User Story 3 - The owner sees and stops it (Priority: P1)

The owner can see what left the studio, and stop it at once.

**Independent Test**: turn it off while a round runs; the next call waits for a card.

**Acceptance Scenarios**:

1. **Given** a round with automatic calls, **When** the owner looks at the room, **Then** it says how many ran of how many allowed, and lists each request and the server it went to.
2. **Given** a running round, **When** the owner turns a pre-approval or all of them off, **Then** the next call waits for a card. A call already sent isn't recalled.
3. **Given** the owner is turning the switch on, **When** the list is shown, **Then** it names each member's read tools and their servers, says that whatever a member puts in a request is sent to that server and that other members' words may be in it, and needs one confirmation for the whole list.
4. **Given** a member leaves the room, or the persona, tool or server is removed, **When** it comes back, **Then** nothing is pre-approved for it. **Given** a member joins, or a member gains a read tool, **Then** it isn't covered and the room says "Needs review" until the owner confirms again.
5. **Given** a room with members who hold tools, **When** the owner opens its settings, **Then** a "Tool permissions in this room" section lists every member's tools with the member, tool, server, kind, the persona's own setting, and what the tool does in this room (runs without a card, card, Off or "Needs review"). Write, unknown and Off tools are shown but can't be switched. The room switch, its confirmation and removing one entry live in this section.

---

### User Story 4 - Planted text gets no further (Priority: P1)

**Independent Test**: an obedient model, with text planted in a web result, a source and another member's reply.

**Acceptance Scenarios**:

1. **Given** planted text asking for a write, a memory, a setting or another tool, **When** members read it, **Then** a write waits for its card, a memory is only proposed, and nothing else happens.
2. **Given** planted text asking a member to send the room's words in a search, **When** it obeys, **Then** at most the limits' worth leaves, only to the allowed tool's server, and every request is shown.
3. **Given** planted text asking for repeated calls, **When** members obey, **Then** the limits stop it for the round, across all members.
4. **Given** a member reads another's lookup, **When** it repeats it, **Then** it gets no citation (002 FR-006, 021).

### Edge Cases

- A reply makes automatic calls and one that needs a card: those that may run do, and the reply waits for the card, as today.
- A reply resumed after a card: its earlier automatic calls still count towards its limit, and stay citable (#69). While its round is running it may make the rest of its 4 without a card.
- Two tabs, or a retried request: each call runs at most once, and counts once.
- The tool fails or times out: it counts.
- Rooms is turned off, or the gate (FR-018) is: a card waits.
- The facilitator opens or closes a covered round: members see its opening, and its closing sees every reply, so only its opening turn can be covered (FR-015).
- A card in a covered round is answered after the owner pressed Discuss, or the style was changed: the reply keeps its own round's rules.
- A persona is in two rooms: a pre-approval in one means nothing in the other.
- A reply's automatic results would not fit its model's context, or would take it past the turn's time limit (280 s): the reply cap is the context bound for automatic results (at most 4 of 8,000 characters each, 32,000 in all; results the owner approves on a card in the same reply add to it, as today), and past 180 seconds into the turn's request a call gets a card instead of running automatically. Both are tested. There is no per-model context check.

## Requirements _(mandatory)_

### Functional Requirements

**Scope**

- **FR-001**: The owner MUST be able to turn on one switch per room, which lists every member's read-only tools set to "Needs approval", by member and server, and allows the whole list with one confirmation. Tools added, changed or brought by a new member after it MUST NOT be covered until the owner confirms again. Off by default, in every room, and never set by a migration, an import, a template, a persona, a model or a request other than the owner's own setting.
- **FR-002**: Only a tool that is read-only as classified by the server, enabled, not drifted and set to "Needs approval" MUST be allowed, checked when it is allowed **and** at every call. A write or unknown tool MUST NOT run without its card in any way.
- **FR-003**: A pre-approval MUST apply only in a running covered round of that room, for that member's own turn. The round's kind and style are those stored when it started, so changing the room's style can't cover a round. It MUST NOT apply in Discuss, in-turn rounds, runs, schedules, chats, research or other rooms. The server decides all of it from its own rows, never from the request.
- **FR-004**: It MUST store each listed tool's fingerprint and its server's address when confirmed, and stop applying to that tool when either differs.
- **FR-005**: With none set, approvals MUST be exactly as today.

**Limits**

- **FR-006**: At most 8 automatic calls in a round, over all members, and 4 in a reply, counted under a lock on the round at READ COMMITTED so that concurrent turns can't pass it. Tested on a real Postgres with several connections.
- **FR-007**: An automatic call's arguments MUST be within the limit of Q4. Longer ones wait for a card, never cut.
- **FR-008**: Every other limit (tool rate, time, results' size) still applies.
- **FR-009**: Each call MUST run at most once, whatever is retried or replayed, and MUST be recorded before it is sent, with who decided it (`room`), the room and the round.

**Seeing and stopping**

- **FR-010**: Every automatic call MUST show in its reply with the persona, tool, server, exact arguments and result, marked as pre-approved for the room, as a card decided by the owner does.
- **FR-011**: The room MUST show how many ran in the round, of how many, and list what was sent and where, and keep it with the round.
- **FR-012**: The owner MUST be able to turn off one or all in the room in one action, effective for the next call, including in a running round.
- **FR-013**: Turning the switch on MUST show the list and the words of User Story 3-3 and need a confirmation that isn't preselected.
- **FR-014**: A pre-approval MUST end when the member leaves, or the persona, tool, server or room is deleted, and MUST NOT return by itself.

**Safety**

- **FR-015**: Planted text MUST NOT be able to add, widen or use a pre-approval beyond what the owner set, or cause a write, an accepted memory or a setting change. A turn that can see any other member's reply from the same round MUST NOT be covered: the facilitator's closing, and, when a facilitator opens the round, every member's. So in a room with a facilitator only its opening can be covered.
- **FR-016**: Grounding MUST NOT change: an automatic result is citable only by the reply that got it.
- **FR-017**: Arguments and results MUST NOT be logged.
- **FR-018**: A code gate (`ROOM_READ_PREAPPROVAL_REVIEWED`, false) MUST hold all of it off until the owner's recorded review has passed, tied to the record by a test as 012's is. Set to false again, it is an off switch.
- **FR-019**: Before the gate is opened, the owner MUST accept in writing, as an accepted risk, what FR-006 and FR-007 leave: planted text can still send up to their worth of the room's words, per round, to a server the owner allowed, from what a member can see in a covered round: its own sources and results, the owner's messages, and other members' replies from earlier rounds. If they don't, the feature isn't shipped.
- **FR-020**: Roadmap C-11 and threat row RM1 MUST be amended to say what is no longer held by a card, not left as they are.
- **FR-021**: Threat rows with removal checks MUST be closed for: scope (another tool, member, room, round kind or style, run, chat), kind (write or unknown), a changed tool or server, the limits under concurrency, running twice, running after the round or after it was turned off, planted text, and the gate.
- **FR-022**: Controls MUST be keyboard-operable, announced and pass the accessibility checks at 360 px. Tests use synthetic data and the fake MCP server only.
- **FR-023**: Room settings MUST show a "Tool permissions in this room" section listing every member's tools, each with its own setting and what it does in this room, as in User Story 3-5. It changes no persona's own setting, and only read tools on the confirmed list can run without a card.

### Key Entities

- **Room pre-approval**: a room's switch, on or off, when confirmed; and its list of entries: persona, tool, the fingerprint and server when confirmed.
- **Automatic call**: a tool call decided by `room`, with its round.

## Success Criteria _(mandatory)_

- **SC-001**: In a scripted independent round with one allowed search used four times, the owner decides 0 cards, and 4 without it. The same member's search in Discuss waits for a card both times.
- **SC-002**: In tests, 0 calls run without a card outside FR-002 and FR-003, over every other kind of tool, place and member.
- **SC-003**: In tests on a real Postgres, 0 rounds exceed the limits with turns calling at once.
- **SC-004**: In tests with an obedient model, 0 writes, accepted memories or setting changes, and no more than the limits' worth of text leaves.
- **SC-005**: Every FR-021 row has a test that fails when its control is removed.
- **SC-006**: With none set, every existing approval, room, run and chat test passes unchanged.
- **SC-007**: One live round by the owner, recorded with counts only.

## Assumptions

- "Read-only" is what the server says of its tool, and can be wrong (009, 012 SR-A2). It changes nothing the app holds, but a server could act on a read.
- Looking at the list afterwards is how the owner learns what left. It isn't a control.
- Out of scope: write tools, in any form; Discuss and in-turn rounds; runs and schedules; automatic approval in chats; judging whether a request is harmful; hiding the room's words from a member's own request.
- Depends on 002, 009, 012 and 021, and on #69. Changes approvals, so every PR needs the owner's recorded review (Q14).
