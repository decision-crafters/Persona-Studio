# Feature Specification: Read tools without a card in a room's rounds

**Feature Branch**: `docs/022-room-preapproval`

**Created**: 2026-12-01

**Status**: Draft, for the owner to read before any plan or code

**Input**: the owner, 2026-12-01, after the second uptake trial: "we may need to have auto approve on room rounds". Every lookup waits for a card, and in a Discuss round the later speakers wait behind it.

## Context

Today every tool call a room member makes waits for the owner's card (002 FR-011). The constitution allows an exception for read-only tools the owner has allow-listed for that persona, and never for a tool that writes, sends or spends. 012 built such an exception for scheduled runs (roadmap C-11 as amended; threat rows SR5–SR7, accepted risk SR-A2). Nothing pre-approves a call in a room.

**A room is a harder case than a schedule.** In a schedule one persona reads its own sources. In a room members read each other, and one may have just read a web page. Threat row RM1 says planted text in one member's reply can't make another act, partly because any call it causes "still needs a card". This feature removes that card for the calls it covers. A read can't change anything, but its **arguments go to the tool's server**: planted text could make a member put the room's words into a search. This spec limits that; it can't prevent it. Whether what is left is acceptable is the owner's decision (FR-019).

## Terms

- **Pre-approval**: the owner's permission for one read tool of one member, in one room, to run without a card in that room's rounds.
- **Automatic call**: a call that ran under one.
- **Owner's round**: a round the owner started with Send or Discuss. A run's rounds aren't.

## Clarifications

### Session 2026-12-01

**Proposed, awaiting the owner's answers.** Recommendations are the author's.

- Q1: In a run too? → Proposed: **no**. Nobody is watching what leaves, and a run may follow a schedule.
- Q2: How many? → Proposed: **6 per round and 4 per reply** (the trial's one researcher used 4). Past either, a card, as today.
- Q3: In which rounds? → Proposed: **every owner's round**, since a Discuss round is where a card holds others up. The safer choice is **independent rounds only**: members can't see each other's replies from that round there, though they see earlier ones. All four calls in the trial were in one.
- Q4: How long may an automatic call's arguments be? → Proposed: **200 characters**, the longest text value and all of them together. Longer, a card. A search rarely needs more, and it bounds how much of a room can leave in one call: at most 1,200 characters a round.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - A researcher looks things up without stopping the room (Priority: P1)

In a room, the owner allows one member's search tool for that room. In rounds they start, that member's searches run without a card. Each shows in its reply with its exact request and result, marked as run under the room's pre-approval. Everything else still waits.

**Independent Test**: allow one read tool for one member; Discuss with scripted lookups. They run, are shown and can be cited; the same tool in chat, in another room and in a run still shows a card.

**Acceptance Scenarios**:

1. **Given** a pre-approval, **When** that member calls that tool in an owner's round, **Then** it runs once with no card, and its card shows the exact request, the result and "Pre-approved for this room".
2. **Given** it, **When** the same member calls another tool, or another member calls the same one, **Then** a card waits.
3. **Given** it, **When** the tool is called in a chat, another room, a schedule or a run (including this room's), **Then** a card waits, or whatever applies there today.
4. **Given** a write tool, one of unknown kind, a disabled one or one set to Off, **When** the owner tries to allow it, **Then** it is refused, and one forced into the table still waits or is denied.
5. **Given** no pre-approvals, **When** any round runs, **Then** nothing differs from today.

---

### User Story 2 - It stops by itself (Priority: P1)

Limits and changes put the card back, without the owner watching.

**Independent Test**: script seven lookups in a round, and five in a reply. The seventh and the fifth wait for cards.

**Acceptance Scenarios**:

1. **Given** 6 automatic calls in a round or 4 in a reply, **When** another is made, **Then** a card waits. Two replies calling at once in an independent round never get a seventh.
2. **Given** arguments over the limit, **When** the call is made, **Then** a card waits.
3. **Given** the tool's definition or its server changed since it was allowed, **When** it is called, **Then** a card waits and the setting says "Needs review".
4. **Given** the round ended, was stopped, or a card in it is being answered later, **When** a call is made, **Then** a card waits.
5. **Given** the owner's tool limit is reached, **When** a call is made, **Then** it fails as today, and isn't retried.

---

### User Story 3 - The owner sees and stops it (Priority: P1)

The owner can see what left the studio, and stop it at once.

**Independent Test**: turn it off while a round runs; the next call waits for a card.

**Acceptance Scenarios**:

1. **Given** a round with automatic calls, **When** the owner looks at the room, **Then** it says how many ran of how many allowed, and lists each request and the server it went to.
2. **Given** a running round, **When** the owner turns a pre-approval or all of them off, **Then** the next call waits for a card. A call already sent isn't recalled.
3. **Given** the owner is allowing a tool, **When** they choose it, **Then** it names the server, says that whatever the member puts in the request is sent there, that other members' words may be in it, and needs a confirmation.
4. **Given** a member leaves the room, or the persona, tool or server is removed, **When** it comes back, **Then** nothing is pre-approved.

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
- A reply resumed after a card: its earlier automatic calls still count towards its limit, and stay citable (#69).
- Two tabs, or a retried request: each call runs at most once, and counts once.
- The tool fails or times out: it counts.
- Rooms is turned off, or the gate (FR-018) is: a card waits.
- A persona is in two rooms: a pre-approval in one means nothing in the other.

## Requirements _(mandatory)_

### Functional Requirements

**Scope**

- **FR-001**: The owner MUST be able to pre-approve one tool of one member for one room. Off by default, in every room, and never set by a migration, an import, a template, a persona, a model or a request other than the owner's own setting.
- **FR-002**: Only a tool that is read-only as classified by the server, enabled, not drifted and set to "Needs approval" MUST be allowed, checked when it is allowed **and** at every call. A write or unknown tool MUST NOT run without its card in any way.
- **FR-003**: A pre-approval MUST apply only in a running owner's round of that room, for that member's own turn. It MUST NOT apply in runs, schedules, chats, research or other rooms. The server decides all of it from its own rows, never from the request.
- **FR-004**: It MUST store the tool's fingerprint and its server's address when allowed, and stop applying when either differs.
- **FR-005**: With none set, approvals MUST be exactly as today.

**Limits**

- **FR-006**: At most 6 automatic calls in a round, over all members, and 4 in a reply, counted under a lock on the round at READ COMMITTED so that concurrent turns can't pass it. Tested on a real Postgres with several connections.
- **FR-007**: An automatic call's arguments MUST be within the limit of Q4. Longer ones wait for a card, never cut.
- **FR-008**: Every other limit (tool rate, time, results' size) still applies.
- **FR-009**: Each call MUST run at most once, whatever is retried or replayed, and MUST be recorded before it is sent, with who decided it (`room`), the room and the round.

**Seeing and stopping**

- **FR-010**: Every automatic call MUST show in its reply with the persona, tool, server, exact arguments and result, marked as pre-approved for the room, as a card decided by the owner does.
- **FR-011**: The room MUST show how many ran in the round, of how many, and list what was sent and where, and keep it with the round.
- **FR-012**: The owner MUST be able to turn off one or all in the room in one action, effective for the next call, including in a running round.
- **FR-013**: Allowing a tool MUST show the words of User Story 3-3 and need a confirmation that isn't preselected.
- **FR-014**: A pre-approval MUST end when the member leaves, or the persona, tool, server or room is deleted, and MUST NOT return by itself.

**Safety**

- **FR-015**: Planted text MUST NOT be able to add, widen or use a pre-approval beyond what the owner set, or cause a write, an accepted memory or a setting change.
- **FR-016**: Grounding MUST NOT change: an automatic result is citable only by the reply that got it.
- **FR-017**: Arguments and results MUST NOT be logged.
- **FR-018**: A code gate (`ROOM_READ_PREAPPROVAL_REVIEWED`, false) MUST hold all of it off until the owner's recorded review has passed, tied to the record by a test as 012's is. Set to false again, it is an off switch.
- **FR-019**: Before the gate is opened, the owner MUST accept in writing, as an accepted risk, what FR-006 and FR-007 leave: planted text can still send up to their worth of the room's words, per round, to a server the owner allowed. If they don't, the feature isn't shipped.
- **FR-020**: Roadmap C-11 and threat row RM1 MUST be amended to say what is no longer held by a card, not left as they are.
- **FR-021**: Threat rows with removal checks MUST be closed for: scope (another tool, member, room, run, chat), kind (write or unknown), a changed tool or server, the limits under concurrency, running twice, running after the round or after it was turned off, planted text, and the gate.
- **FR-022**: Controls MUST be keyboard-operable, announced and pass the accessibility checks at 360 px. Tests use synthetic data and the fake MCP server only.

### Key Entities

- **Room pre-approval**: room, persona, tool, the fingerprint and server when allowed, when.
- **Automatic call**: a tool call decided by `room`, with its round.

## Success Criteria _(mandatory)_

- **SC-001**: In a scripted Discuss round with one allowed search, later speakers wait for no card, and the same round without it waits at each call.
- **SC-002**: In tests, 0 calls run without a card outside FR-002 and FR-003, over every other kind of tool, place and member.
- **SC-003**: In tests on a real Postgres, 0 rounds exceed the limits with turns calling at once.
- **SC-004**: In tests with an obedient model, 0 writes, accepted memories or setting changes, and no more than the limits' worth of text leaves.
- **SC-005**: Every FR-021 row has a test that fails when its control is removed.
- **SC-006**: With none set, every existing approval, room, run and chat test passes unchanged.
- **SC-007**: One live round by the owner, recorded with counts only.

## Assumptions

- "Read-only" is what the server says of its tool, and can be wrong (009, 012 SR-A2). It changes nothing the app holds, but a server could act on a read.
- Looking at the list afterwards is how the owner learns what left. It isn't a control.
- Out of scope: write tools, in any form; runs and schedules; automatic approval in chats; judging whether a request is harmful; hiding the room's words from a member's own request.
- Depends on 002, 009, 012 and 021, and on #69. Changes approvals, so every PR needs the owner's recorded review (Q14).
