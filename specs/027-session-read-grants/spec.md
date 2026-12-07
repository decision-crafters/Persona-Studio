# Feature Specification: Approve a read tool for the rest of the session

**Feature Branch**: `docs/027-specify`

**Created**: 2026-12-06

**Status**: Draft. Written from roadmap entry 027 (1.47.0), whose outcome and scope the owner confirmed on 2026-12-06 with Q37–Q40 answered; no plan or code yet

**Input**: the owner, 2026-12-06: "there is an argument reads may need to be auto approved", "approve for the remainder of the session so it works in the chat session or in the room run".

## Context

Today every tool call waits for the owner's card, read or write (roadmap C-11). Three exceptions exist, each for read tools only and each behind its own reviewed gate: a schedule's pre-approval (012), a research run's grants (007) and a room's switch for independent rounds (022). None covers the common case: a persona in a chat, or a member in a room, looking the same thing up again and again.

**The cost is measured.** Settings → Tool approvals (#125) counts the owner's cards. On the dev instance, over 30 days, half the cards (4 of 8) were repeat reads: the same persona, the same read tool, in the same conversation, already approved there. The owner reports far larger counts from rooms on the DC instance (117, 53 and 14 cards in three rooms). Cards approved by habit stop protecting the owner.

**What this feature does.** On a read tool's card the owner can approve that call and allow the tool for the rest of the session. Later calls by that persona to that tool, in that session, run without a card, up to a cap that grows only when the owner grants again.

**What it doesn't remove.** A read changes nothing the studio holds, but its **arguments go to the tool's server**. In a room, a persona reads the other members' replies, so text planted in one member's reply or in a tool result can steer the persona's own lookup arguments and send the room's words to the server (threat row RM1; the reason 022 left out Discuss and runs). The argument limit, the copied-passage check, the cap and **Stop allowing** bound that; they don't prevent it. Whether what remains is acceptable is the owner's decision (FR-024).

## Terms

- **Session**: the span a grant lives in.
  - A **room run** is always its own session, from its start to its end. A run has one session only: if the owner presses **End session** during a run, grants end for the rest of that run, and its later cards offer no grant.
  - Outside runs, a **room** has its own session. It starts with the owner's first message and ends after 30 minutes with no rounds, or when the owner presses **End session**.
  - A **direct chat** has its own session, by the same rule: it starts with the owner's first message and ends after 30 minutes with no messages, or on **End session**.
- **Grant**: the owner's choice, on a read tool's card, to allow that tool for the rest of the session. One tool on one server, for one persona, in one session.
- **Granted call**: a call that ran under a grant, without a card.
- **Allowance**: how many granted calls a grant covers: 25 for the first grant, 50 for the second, and whatever is left of 100 for the third. Never more than 100 per persona, per tool, per session.

## Clarifications

### Session 2026-12-06

Answered by the owner in chat and recorded in roadmap 027 (#129).

- Q37: Should room runs be covered from the start, given that later calls in a run see other members' replies? → A: **Yes, from the start.** A grant covers one run and one persona, never the room's life and never every member. Scoping per persona stops one member's approval from covering another member; the persona still reads the others' replies, so its own arguments can be steered. The argument limit, the cap and Stop allowing bound that, and the owner's Q14 review accepts what remains explicitly.
- Q38: What cap? → A: **an escalating cap driven by the owner's re-grants, never by the model**: 25 calls, then 50, at most 100 per persona, per tool, per session; after that every call gets a card for the rest of the session. No global cap on cards for now. Replaces a fixed 25 per grant: "i like 1 but we can start it at 25 because over 25 to 50 and or 100 is a lot of calls".
- The owner added: "a room should have a session", ending after a stretch with no rounds or on End session. A room run is always its own session.
- Q39: Does a direct chat's session also end after the same idle stretch? → A: **yes**, or on End session.
- From CodeRabbit's review of PR #132: after End session during a room run, can the owner grant again in the same run, starting the cap over? → A: **No, one session per run** (owner, 2026-12-06). Later reads in that run still get cards, which offer no grant, so the cap of 100 per persona, per tool holds for the whole run.
- Q40: Checks that bring the card back before the cap? → A: **the copied-passage check is adopted** (following Claude's recommendation); the burst check is not adopted now, to revisit with the Tool approvals data.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Allow a lookup for the rest of the chat (Priority: P1)

In a direct chat, a persona calls a read tool and its card appears. Besides **Approve** and **Decline**, the card offers **Approve, and allow for the rest of this session (up to 25 calls)**. The owner chooses it. Later calls by that persona to that tool, in this session, run without a card and show in the reply with their exact request and result, marked as allowed for this session.

**Why this priority**: it removes the repeat-read cards the measurement found, in the simplest place.

**Independent Test**: in a scripted chat, a persona calls the same read tool four times. The owner grants on the first card; the other three run without a card, are shown and can be cited. A different tool, a write tool, another persona and another conversation still get cards.

**Acceptance Scenarios**:

1. **Given** a read tool's card in a chat, **When** the owner chooses the grant, **Then** that call runs, and the persona's next calls to the same tool in this session run without a card, each shown with the persona, tool, server, exact request, result and "Allowed for this session".
2. **Given** a grant, **When** the same persona calls a different tool, or the same tool on another server, **Then** a card waits.
3. **Given** a grant, **When** the tool is called in another conversation, a room, a schedule or a research run, **Then** whatever applies there today applies.
4. **Given** a write tool, a tool of unknown kind, a disabled tool or one set to Off, **When** its card appears, **Then** it offers no grant, and a grant forced through a request is refused.
5. **Given** no grants, **When** anything runs, **Then** nothing differs from today.

---

### User Story 2 - Allow a lookup for one member in a room (Priority: P1)

In a room, a member calls a read tool and its card appears. The owner grants it. That member's later calls to that tool run without a card for the rest of the room's session, in every kind of round. Other members still get cards for the same tool. In a room run, a grant lasts until the run ends.

**Why this priority**: rooms produce most of the cards (117, 53 and 14 on the DC instance), including Discuss rounds and runs, which 022 doesn't cover.

**Independent Test**: in a scripted three-member room, one member's search is granted. Its next lookups run without a card in an independent round and in Discuss; another member's call to the same search still gets a card; in a run started afterwards, its first call gets a card again.

**Acceptance Scenarios**:

1. **Given** a grant for one member in a room's session, **When** that member calls the tool in an independent round, a Discuss round, an in-turn round or a facilitator's turn, **Then** it runs without a card, within the limits.
2. **Given** that grant, **When** another member calls the same tool, **Then** a card waits.
3. **Given** a grant made during a room run, **When** the run ends, **Then** the grant ends with it, and the room's own session gains nothing from it.
4. **Given** a grant in the room's own session, **When** a run starts in that room, **Then** the run is a new session and the grant doesn't apply in it.
5. **Given** the room's 022 switch also covers the call, **When** it is made, **Then** 022 decides it under 022's limits, and it doesn't use up the grant's allowance.

---

### User Story 3 - The cap grows only when the owner grants again (Priority: P1)

A grant covers 25 calls. When they are used, the card comes back. If the owner grants again, the next grant covers 50. After 100 calls by that persona to that tool in the session, every call gets a card for the rest of the session.

**Why this priority**: it keeps light use tight and makes heavy, legitimate use cost three cards instead of a hundred, with the owner deciding each step.

**Independent Test**: script 101 calls by one persona to one tool in one session, granting on every card. Cards appear at calls 1, 26 and 76; calls 2–25, 27–75 and 77–100 run without a card; call 101 gets a card that offers no grant.

**Acceptance Scenarios**:

1. **Given** a first grant, **When** 25 calls have run under it, counting the call on its card, **Then** the next call gets a card offering a grant of up to 50 calls.
2. **Given** a second grant, **When** 50 more calls have run, **Then** the next card offers a grant of the remaining 25.
3. **Given** 100 calls by that persona to that tool in this session, **When** another is made, **Then** a card waits and offers no grant until the session ends.
4. **Given** two turns calling at once (two members' replies, or two tabs), **When** a grant has one call left, **Then** only one of them runs without a card.
5. **Given** the owner approves a card without granting, **When** the next call comes, **Then** a card waits, as today, and the allowance doesn't change.

---

### User Story 4 - Planted text gets no further (Priority: P1)

**Why this priority**: the grant removes a card in places where other members' words are visible, so its limits are the protection.

**Independent Test**: an obedient model, with text planted in a tool result and in another member's reply.

**Acceptance Scenarios**:

1. **Given** arguments over the limit (more than 200 characters in the longest text value, or in all text values together), **When** a granted call is made, **Then** a card waits; nothing is cut.
2. **Given** arguments containing a passage of at least 8 consecutive words copied from another member's reply or from a tool result in this session, **When** a granted call is made, **Then** a card waits, whatever is left of the allowance, and the card says why.
3. **Given** planted text asking for a write, a memory, a setting or another tool, **When** the persona obeys, **Then** a write waits for its card, a memory is only proposed, another tool gets a card, and no grant is created or widened.
4. **Given** planted text asking for repeated calls, **When** the persona obeys, **Then** the allowance stops it, and the owner decides each further step.
5. **Given** a persona reads another's granted lookup, **When** it repeats it, **Then** it gets no citation (002 FR-006, 021).

---

### User Story 5 - The owner sees and stops it (Priority: P1)

The owner can see what is allowed and what ran, and stop it at once.

**Independent Test**: stop a grant while a turn is running; the next call waits for a card.

**Acceptance Scenarios**:

1. **Given** a session with grants, **When** the owner looks at the chat or room, **Then** an "Allowed in this session" list shows each grant: persona, tool, server, calls used of the allowance, and a **Stop allowing** control.
2. **Given** a running turn, **When** the owner presses Stop allowing, **Then** the next call to that tool waits for a card. A call already sent isn't recalled.
3. **Given** a session, **When** the owner presses **End session**, **Then** every grant in it ends, and the next message starts a new session with none.
4. **Given** 30 minutes with no rounds in a room, or no messages in a chat, **When** the owner comes back, **Then** the session has ended and its grants with it, and the list says so.
5. **Given** Settings → Tool approvals, **When** the owner opens it, **Then** granted calls are counted apart from cards, by tool and by conversation.

### Edge Cases

- A grant's tool is redefined, its server's address changes, it becomes a write or unknown tool, it is disabled or set to Off: the grant stops applying and a card waits (or the call is refused, as today).
- A member leaves the room, or the persona, tool, server, conversation or room is deleted: its grants end and don't come back.
- A turn is still running when the idle stretch would end: a running turn counts as activity; the session ends 30 minutes after the last round or message finished.
- A session ends while a turn is running: its next call gets a card.
- A reply makes a granted call and one that needs a card: the granted one runs, and the reply waits for the card, as today.
- A retried request, a replayed call id or a second tab: each call runs at most once and counts once.
- The tool fails or times out: it counts.
- A run pauses for a card: still the same session; the run's time limits and pauses apply as today.
- The gate (FR-023) is off, or rooms are off: no card offers a grant, and existing grants don't apply.
- A schedule or research run calls the tool: 012 and 007 decide it; a session grant never applies there.
- A legitimate lookup copies a short identifier or address from a result (a library id, a page id, a URL): it isn't a passage of 8 words, so it doesn't trigger the copied-passage check.

## Requirements _(mandatory)_

### Functional Requirements

**Scope**

- **FR-001**: A read tool's card MUST offer, besides Approve and Decline, a grant for the rest of the session, naming the allowance it gives. The grant MUST NOT be preselected, and MUST NOT be set by a default, a migration, an import, a template, a persona, a model or any request but the owner's own choice on that card.
- **FR-002**: Only a tool that is read-only as classified by its server, enabled, not changed since the grant and set to "Needs approval" MUST be grantable, checked when granted **and** at every call. A write or unknown tool MUST NOT run without its card in any way.
- **FR-003**: A grant MUST apply only to the persona, tool and server on its card, in the session it was made in. It MUST NOT apply to another persona (including other members of the same room), another conversation, room or run, a schedule or a research run. The server decides all of it from its own records, never from the request.
- **FR-004**: Sessions MUST follow the Terms: a room run is its own session; outside runs, a room and a direct chat each have one that ends after 30 minutes with no rounds or messages, or on End session. A grant MUST end with its session and MUST NOT carry into the next one.
- **FR-005**: In a room's session, a grant MUST apply in every kind of round (independent, Discuss, in-turn, a facilitator's turns). Where the room's 022 switch also covers a call, 022 MUST decide it, under 022's limits.
- **FR-006**: The grant MUST store the tool's fingerprint and its server's address, and stop applying when either differs.
- **FR-007**: With no grants, approvals MUST be exactly as today.

**Limits**

- **FR-008**: A grant MUST cover 25 calls, counting the call on its card. When they are used, the next call MUST get a card, whose grant covers 50; then the remainder of 100. At most 100 granted calls per persona, per tool, per session; after that every call MUST get a card that offers no grant. The allowance MUST grow only through the owner's grants, never through anything the model or a request does.
- **FR-009**: Counting MUST hold under concurrency: two turns or tabs calling at once MUST NOT pass the allowance. Tested on a real Postgres with several connections.
- **FR-010**: A granted call's arguments MUST be within 200 characters for the longest text value and for all text values together, as 022. Longer ones MUST wait for a card, never cut.
- **FR-011**: A granted call whose arguments contain a passage of at least 8 consecutive words copied from another member's reply or from a tool result in the same session (compared ignoring case, punctuation and spacing) MUST wait for a card, whatever is left of the allowance, and the card MUST say why. The owner's own messages don't count. The check MUST be a fixed rule a test can switch off.
- **FR-012**: Every other limit (tool rate, time, results' size, a run's limits) MUST still apply.
- **FR-013**: Each call MUST run at most once, whatever is retried or replayed, and MUST be recorded before it is sent, with who decided it (the session grant) and which grant.

**Seeing and stopping**

- **FR-014**: Every granted call MUST show in its reply with the persona, tool, server, exact arguments and result, marked "Allowed for this session", as a card decided by the owner does.
- **FR-015**: Each chat and room MUST show an "Allowed in this session" list: each grant's persona, tool, server and calls used of its allowance, and when the session ends.
- **FR-016**: The owner MUST be able to stop one grant (**Stop allowing**) or end the session (**End session**) in one action, effective for the next call, including during a running turn or run.
- **FR-017**: A grant MUST end when the persona leaves the room, or the persona, tool, server, conversation or room is deleted, and MUST NOT return by itself.
- **FR-018**: Settings → Tool approvals MUST count granted calls apart from cards and from other calls without a card.

**Safety**

- **FR-019**: Planted text MUST NOT be able to create, widen or extend a grant, or cause a write, an accepted memory or a setting change.
- **FR-020**: Grounding MUST NOT change: a granted result is citable only by the reply that got it.
- **FR-021**: Arguments and results MUST NOT be logged.
- **FR-022**: Controls MUST be keyboard-operable, announced and pass the accessibility checks at 360 px. Tests use synthetic data, the mock model and the fake MCP server only.
- **FR-023**: A code gate (`SESSION_READ_GRANT_REVIEWED`, false) MUST hold all of it off until the owner's recorded review has passed, tied to the record by a test, as 012's and 022's are. Set to false again, it is an off switch.
- **FR-024**: Before the gate is opened, the owner MUST accept in writing, as an accepted risk, what FR-008, FR-010 and FR-011 leave: planted text can still steer up to 100 calls per persona, per tool, per session, each with up to 200 characters, to a server the owner allowed, from what the persona can see: its own sources and results, the owner's messages and, in a room, other members' replies. If they don't, the feature isn't shipped.
- **FR-025**: Roadmap C-11 and threat row RM1 MUST be amended to say what is no longer held by a card.
- **FR-026**: Threat rows with removal checks MUST be closed for: scope (another tool, server, persona, member, conversation, room, run, schedule or research run), kind (write or unknown), a changed tool or server, the allowance and its escalation under concurrency, running twice, running after Stop allowing, End session or the idle end, the argument limit, the copied-passage check, planted text, and the gate.

### Key Entities

- **Session**: a chat's or a room's current span, or a room run; when it started, its last activity, and whether and why it ended (idle, End session, run ended).
- **Session grant**: persona, tool, server, session; the tool's fingerprint and server address when granted; how many grants the owner has made for that persona and tool in the session, the current allowance and calls used; when stopped and why.
- **Granted call**: a tool call decided by a session grant, recorded with its grant.

## Success Criteria _(mandatory)_

- **SC-001**: In a scripted chat where one persona calls one read tool four times, the owner answers 1 card instead of 4.
- **SC-002**: In a scripted session of 100 calls by one persona to one tool, the owner answers 3 cards instead of 100, and the 101st call gets a card.
- **SC-003**: In tests, 0 calls run without a card outside FR-002 to FR-005, over every other kind of tool, persona, member, place and session.
- **SC-004**: In tests on a real Postgres, 0 allowances are exceeded with turns calling at once.
- **SC-005**: In tests with an obedient model, 0 writes, accepted memories, setting changes or new grants, and no granted call carries a copied 8-word passage or more than 200 characters.
- **SC-006**: Every FR-026 row has a test that fails when its control is removed.
- **SC-007**: With no grants, every existing approval, room, run, schedule and chat test passes unchanged.
- **SC-008**: After release, Settings → Tool approvals on a live instance shows repeat-read cards falling, recorded by the owner with counts only.

## Assumptions

- "Read-only" is what the server says of its tool, and can be wrong (009, 012 SR-A2). It changes nothing the studio holds, but a server could act on a read.
- The idle stretch is 30 minutes, the value the roadmap proposed and the owner accepted with Q39. Changing it is a setting for a later change, not this one.
- A passage is 8 consecutive words so that short identifiers and addresses copied from a result (a library id, a page id, a URL), which normal lookups use, don't trigger the check. Prose planted in a reply or result usually runs longer.
- The allowance counts the call on the card, so the three grants cover exactly 100.
- Looking at the list afterwards is how the owner learns what left. It isn't a control.
- Out of scope: write tools in any form; any grant that outlives its session; a bulk "approve all"; the burst check (Q40, to revisit with data); a global cap on cards; changing 012, 007 or 022; judging whether a request is harmful.
- Depends on 003, 009, 012 and 022. Changes approvals, so every PR needs the owner's recorded review (Q14).
