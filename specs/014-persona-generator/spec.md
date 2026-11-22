# Feature Specification: Persona Generator

**Feature Branch**: `014-persona-generator`

**Created**: 2026-11-22

**Status**: Draft

**Input**: User description: "A persona generator. The owner starts from a prompt describing a persona they want, or pastes a prompt they already have. A preinstalled Persona workshop room (built on 002 Rooms and 003 persona-to-persona runs) opens with a builder persona plus creative helper personas — one that sparks ideas, one that does a reality check, and one that checks consistency. They interview the owner and each other in rounds until every workshop member and the owner accept the draft, with a round limit. The result is shown on an approval card; nothing is saved until the owner approves. On approve, the product creates a normal private persona from the existing structured fields, with overflow into knowledge files, and no new free-form instructions field. 'Valid' means the persona parse succeeds with nothing listed as unsupported. The generator prompt also works standalone, in a one-to-one chat with the builder, without the room. Depends on 002 (verified) and 003. The approval and save path is a Q14 review slice with a reviewed gate, like other proposal tools. Public write-up only: synthetic examples, no private prompts or brand records (C-13)."

## Context

Owners can already create a persona by filling the editor or by importing a persona file. Both paths work, but they ask the owner to do the shaping: names, identity, backstory, values, voice, warmth, directness, and boundaries, all within the existing field limits. A long description or an existing prompt does not map itself onto those fields.

The persona generator adds a guided path:

- **Start from a prompt.** The owner describes the persona they want, or pastes a prompt they already have.
- **A preinstalled workshop, or the builder alone.** The usual path opens a Persona workshop room whose members are a builder (the facilitator) and three creative helpers: one that sparks ideas, one that does a reality check, and one that checks consistency. They interview the owner and each other in rounds, as a 003 room run. The same builder, and the same generator prompt, also work in an ordinary one-to-one chat, with no room.
- **Nothing is saved until the owner approves.** When the workshop (or the standalone builder) is ready, the draft appears on an approval card. Declining or dismissing the card creates no persona and no knowledge files.
- **A normal private persona.** Approving a valid draft creates an ordinary persona the owner already knows: the existing structured fields, with anything that does not fit those limits proposed as knowledge files. There is no new free-form instructions field.
- **Valid means a clean parse.** A draft is valid only when the existing persona-file parse succeeds and lists nothing as unsupported. A plausible but unknown field, an out-of-range value, or extra wrapper text makes the draft invalid. An invalid draft cannot be approved.

Workshop members never create, edit, or delete a persona themselves. A run does not change personas, memory, knowledge, tools, or schedules (003). Accepting a room outcome does not create a persona either (002). The only save path is the owner's decision on the generator's approval card.

## Clarifications

### Decisions Carried from the Owner (2026-11-15, 2026-11-18, 2026-11-22)

1. **Prompt first.** The owner starts from a description of the persona they want, or pastes a prompt they already have.
2. **A preinstalled Persona workshop room**, built on Rooms (002) and persona-to-persona runs (003), with a builder plus creative helpers (spark ideas, reality check, consistency). Helper names in the product are synthetic; none is named Quill.
3. **Interview in rounds** until every workshop member and the owner accept the draft, with a round limit.
4. **An approval card is the save path.** Nothing is saved until the owner approves.
5. **A normal private persona** is created on approve, using the existing structured fields. Overflow goes into knowledge files. There is no new free-form instructions field.
6. **Valid** means the persona parse succeeds and lists nothing as unsupported — not merely that an import would have been allowed to continue after dropping fields.
7. **The generator prompt also works standalone**, without the room.
8. **Depends on 002 and 003.** Implementation waits until 003 is implemented. The approval and save path is a Q14 review slice with a `*_REVIEWED` gate, like other proposal tools.
9. **C-13 holds.** This public spec, its examples, seed souls, and tests use only synthetic content written from scratch. Private prompts, brand records, deploy URLs, keys, and registry content stay out of the repository.

### Recommended Defaults, Awaiting Owner (Q24–Q29)

These are recorded so the plan and tasks can proceed. They are not owner decisions until confirmed.

- **Q24 — Round limit.** Recommended: the workshop run uses 003's existing range (1–20 rounds) and default (6). The owner may change the limit for a given workshop.
- **Q25 — Limit reached without agreement.** Recommended: the latest draft still appears on the approval card, with the disagreements listed. The owner may approve it if it is valid, decline it, or start another workshop. Nothing is saved unless they approve a valid draft.
- **Q26 — What is preinstalled.** Recommended: four synthetic system personas — Workshop Builder (facilitator), Workshop Spark (ideas), Workshop Ground (reality check), and Workshop Continuity (consistency) — and a "Persona workshop" room template. They are seeded into the owner's library on first use. The owner may edit them or change membership within 002's 2–5 members. A reset action restores the shipped souls and membership.
- **Q27 — Knowledge overflow on the same card.** Recommended: yes. One approval card shows the structured persona fields and any Markdown or plain-text knowledge files that carry overflow. Approving a valid draft creates the persona and attaches those files in one action. Declining saves nothing.
- **Q28 — Create only in v1.** Recommended: the workshop and the standalone builder only create a new private persona (version origin `generator`). Revising an existing persona from the generator is later.
- **Q29 — Tools in the workshop.** Recommended: in v1, workshop members may use only `record_workshop_vote` and, for the builder, `propose_persona` and 003's `report_goal_met`. Memory, Drive, Notion, web, and other write tools are off unless the owner later enables them on those personas.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Start a workshop from a prompt (Priority: P1)

The owner opens the personas library, chooses to draft a persona with the workshop, and enters a short description or pastes a prompt they already have. A Persona workshop room opens with the builder and the three helpers already seated, the owner's prompt as the opening message and the run's goal, and a 003 room run starts. The members interview the owner and each other in rounds. The owner can reply during the run; those replies are included in the next round. The owner can stop the run at any time.

**Why this priority**: This is the main path. Without a way to start the workshop from a prompt, the rest of the feature has nowhere to begin.

**Independent Test**: With Rooms on and the seed personas in place, start a workshop from a made-up prompt (for example, a coastal trail guide). A room appears with the four workshop members, a run is active with that prompt as the goal, and the first round of replies is visible. No persona has been created.

**Acceptance Scenarios**:

1. **Given** Rooms is on and the owner has not used the workshop before, **When** they start a workshop from a prompt, **Then** the four seed personas and a Persona workshop room are created if missing, a run starts with that prompt as the goal and opening message, and the members begin the first round.
2. **Given** the owner already has the seed personas, **When** they start another workshop, **Then** a new workshop room (or a fresh run that does not mix in a previous draft's conversation) opens using the existing seed personas, and the previous draft is untouched.
3. **Given** a workshop run is in progress, **When** the owner sends a message, **Then** that message is included in the run's next round, and no persona is created.
4. **Given** Rooms is off, **When** the owner looks for the workshop start, **Then** it is not offered; the standalone builder path in User Story 4 remains available.

---

### User Story 2 - Approve a valid draft to create a persona (Priority: P1)

When the workshop members have all accepted the draft, or the run has ended at its round limit, the builder proposes the draft. The owner sees an approval card with the complete structured fields (and, once User Story 3 is in, any knowledge files). Nothing is saved at proposal time. The owner may edit fields on the card. Approving is allowed only when the draft is valid: the existing persona parse succeeds and lists nothing as unsupported. On approve, a new private persona is created. On decline, nothing is created.

**Why this priority**: This is the only save path, and it is the lasting change the owner has to control (Constitution IV, C-02, C-11).

**Independent Test**: Propose a valid synthetic draft (for example, name "Piper", identity "Coastal trail guide", with in-limit fields and no unknown keys). The card appears, no persona exists yet, approve creates exactly one new private persona with those fields, and decline in a second run creates none. An invalid draft (unknown field, out-of-range warmth, or extra wrapper text) cannot be approved.

**Acceptance Scenarios**:

1. **Given** a workshop in which every member has accepted a valid draft, **When** the builder proposes it, **Then** the owner sees the approval card and no persona has been created.
2. **Given** a valid draft on the card, **When** the owner approves it, **Then** exactly one new private persona is created with those fields, version origin `generator`, and it appears in the owner's library like any other persona they created.
3. **Given** a draft on the card, **When** the owner declines it, **Then** no persona and no knowledge file is created, and the proposal is marked declined.
4. **Given** a draft that would parse only by dropping fields (an unknown key, an out-of-range value, invalid JSON, or extra wrapper text), **When** the owner views the card, **Then** the unsupported items are listed, Approve is refused, and the owner can edit the card or send the workshop back for another pass.
5. **Given** the owner edits a field on the card, **When** they approve, **Then** the persona is created from the edited draft, and only if the edited draft is still valid.
6. **Given** the reviewed gate is off, **When** a workshop member would propose a persona, **Then** the proposal tool is not offered and a decide action is refused.

---

### User Story 3 - Carry overflow in knowledge files on the same card (Priority: P2)

When some of the owner's prompt (or the workshop's useful detail) does not fit the structured field limits, the draft includes one or more Markdown or plain-text knowledge files for that overflow. Those files appear on the same approval card as the persona fields. Approving a valid draft creates the persona and attaches the files in one action. Declining saves nothing. There is no new free-form instructions field. Knowledge remains reference material, not unfenced instructions; the card makes that clear.

**Why this priority**: Long prompts will not fit `identity` (140), `backstory` (4000), and `voiceGuide` (2000). Overflow has to land somewhere the product already supports, or the owner loses content.

**Independent Test**: Propose a valid persona plus one Markdown knowledge file that holds overflow from a long synthetic prompt. Approve creates the persona and a ready knowledge source on it. Decline creates neither. A draft that tries to introduce a new instructions field is invalid.

**Acceptance Scenarios**:

1. **Given** a valid draft with one or more Markdown or plain-text knowledge files, **When** the owner approves the card, **Then** the persona is created and those files are attached as knowledge sources on it, in the same action.
2. **Given** such a draft, **When** the owner declines the card, **Then** neither the persona nor any of those files is kept.
3. **Given** a draft that includes a new instructions (or system-prompt) field, **When** it is parsed for validity, **Then** that field is listed as unsupported and the draft cannot be approved.
4. **Given** the card is showing knowledge files, **When** the owner reads it, **Then** the files are presented as knowledge that will be retrieved as reference, not as new instruction fields.

---

### User Story 4 - Use the builder standalone, without a room (Priority: P2)

The same builder persona, with the same generator prompt, is available in an ordinary one-to-one chat. The owner pastes or types a description, talks with the builder, and receives the same kind of approval card. No workshop room and no room run are required. Approving a valid draft creates the same kind of private persona as the workshop path.

**Why this priority**: The owner asked for the generator prompt to work without the room, so a quieter, shorter path stays available when a group interview is more than they want.

**Independent Test**: With no workshop room involved, open a one-to-one chat with Workshop Builder, provide a synthetic prompt, and get a valid approval card. Approve creates one persona; the workshop start is unused.

**Acceptance Scenarios**:

1. **Given** the seed builder exists, **When** the owner starts a one-to-one chat with it and describes a persona they want, **Then** the builder can propose a draft on the same approval card used by the workshop.
2. **Given** a valid standalone proposal, **When** the owner approves it, **Then** a new private persona is created just as in User Story 2.
3. **Given** Rooms is off, **When** the owner uses the standalone builder, **Then** the proposal path still works.
4. **Given** a standalone chat, **When** a draft is proposed, **Then** member-vote rules from the workshop do not block the proposal; the owner's card is still required before anything is saved.

---

### User Story 5 - Recover when the draft is contested, invalid, or the limit is hit (Priority: P3)

If the round limit is reached without every member accepting, if a helper requests changes, or if a proposed draft is invalid, the owner is not stuck. The card (when a draft exists) lists disagreements or unsupported fields. The owner can decline, edit a valid-enough draft into a valid one, or start another workshop (or continue the conversation in standalone) with the same original prompt.

**Why this priority**: A workshop that only works on a perfect, early consensus would fail the first time helpers disagree or a parse is messy. Recovery is how the owner still gets to a persona.

**Independent Test**: End a workshop at the round limit with one helper requesting changes and an otherwise valid draft. The card shows the disagreement, Approve is available because the draft is valid, and Decline plus a new workshop start also works. A second case with an invalid draft refuses Approve until the owner edits it clean or a later proposal is valid.

**Acceptance Scenarios**:

1. **Given** a run that hits its round limit without every member accepting, **When** a draft is proposed, **Then** the card lists the disagreements and, if the draft is valid, the owner may still approve it, decline it, or start again.
2. **Given** an invalid draft on the card, **When** the owner edits it so the parse succeeds with nothing unsupported, **Then** they can approve the edited draft.
3. **Given** the owner declines or stops a workshop, **When** they start again from the same prompt, **Then** a new run begins and the declined proposal is not applied.

---

### Edge Cases

- The owner's pasted prompt is untrusted data. It must not skip the approval card, flip the reviewed gate, create a persona directly, or change another persona.
- A second `propose_persona` call for the same workshop run, while a proposal is still open, does not create a second pending save; the open card is updated or the second call is refused.
- Approving a proposal twice, or after a decline, does not create a second persona.
- If a seed persona is missing or the owner deleted it, starting the workshop re-seeds only what is missing and does not duplicate the others.
- If the owner has already used the seed names or slugs for some other persona, the seed step picks a free slug and still seats the workshop roles; it does not overwrite the owner's persona.
- Workshop rooms and seed personas belong to the owner. Another owner cannot see or use them.
- Turning Rooms off hides the workshop start and stops an active workshop run (003); it does not delete already-created personas, and the standalone path still works.
- Knowledge files on a proposal obey existing kind and size rules (Markdown or plain text in v1; no credentials). An oversize or disallowed file makes the draft invalid until it is removed or replaced.
- Empty required name, a name over 80 characters, or a field over its published limit is unsupported and blocks approve.
- Memories are not part of a generator proposal and are never created by approving one (the persona-file format already never imports memories).
- Avatar images are not generated. An omitted accent or avatar preset uses the same defaults as a manual create.
- If the builder calls `propose_persona` before every workshop member has accepted, and the run has not ended on a limit, the tool is refused. Standalone chats are not subject to that membership vote.
- Planted instructions in a helper's reply cannot accept on behalf of another member, approve a card, or extend the run's limits.

## Requirements _(mandatory)_

### Functional Requirements

**Starting the workshop**

- **FR-001**: The owner MUST be able to start a Persona workshop from the personas library by entering a description or pasting a prompt. Starting MUST open a workshop room with the builder and the helper roles seated, use that text as the run's goal and opening owner message, and start a 003 room run.
- **FR-002**: The product MUST ship a preinstalled workshop: a builder who facilitates, plus helpers for sparking ideas, a reality check, and consistency, under synthetic names (not Quill), and a "Persona workshop" room template. These MUST be seeded into the owner's library on first use and MUST be ordinary private personas after that.
- **FR-003**: The workshop start MUST be available only while Rooms is on. The standalone builder path MUST remain available when Rooms is off.
- **FR-004**: Each new workshop start MUST use a conversation that does not mix a previous draft's messages into the new run. Existing seed personas MAY be reused.
- **FR-005**: During a workshop run, the owner MUST be able to reply, stop the run, and rely on 003's existing limits, approval pauses, and typing pause. A run MUST NOT create, edit, or delete a persona, knowledge file, memory, tool setting, or schedule.

**Drafts, validity, and the approval card**

- **FR-006**: The only way a workshop member or the standalone builder MAY request a lasting persona is by proposing a draft. The proposal MUST appear on an approval card that shows every structured field, any knowledge files, and any validity problems. The proposal itself MUST NOT create a persona or a knowledge source.
- **FR-007**: A draft is valid only when the existing persona-file parse succeeds and the list of unsupported fields is empty. Unknown keys, out-of-range values, invalid JSON, extra wrapper text, a new instructions or system-prompt field, oversize content, and disallowed knowledge files MUST be treated as unsupported. A parse that would otherwise continue after dropping fields is not valid.
- **FR-008**: The owner MUST be able to approve, edit then approve, or decline a proposal. Approve MUST be refused while the draft (as edited) is invalid. Decline MUST keep nothing from that proposal.
- **FR-009**: Approving a valid draft MUST create exactly one new private persona, with the existing structured fields only (`name`, `identity`, `backstory`, `values`, `voiceGuide`, `warmth`, `directness`, `boundaries`, and the existing optional style fields), a new version with origin `generator`, and the owner's default hard boundaries applied when the draft's boundaries are empty or omitted. There MUST NOT be a new free-form instructions field.
- **FR-010**: The approval and save path MUST sit behind a `PERSONA_PROPOSALS_REVIEWED` gate that defaults to off. While the gate is off, the proposal tool MUST NOT be offered and a decide action MUST be refused. A follow-up change that turns the gate on MUST wait for the owner's recorded Q14 review of the approval slice.
- **FR-011**: The owner MUST be able to edit fields (and knowledge file text) on the card before approving. The edited draft MUST be re-checked for validity immediately before save.

**Overflow and knowledge**

- **FR-012**: Content that does not fit the structured field limits MUST be proposable as one or more Markdown or plain-text knowledge files on the same approval card. Approving a valid draft MUST create the persona and attach those files in the same action. Declining MUST attach nothing.
- **FR-013**: Knowledge files created this way MUST be ordinary knowledge sources on the new persona (retrieved as reference, not unfenced instructions). The card MUST make that distinction visible.
- **FR-014**: A generator proposal MUST NOT include memories and MUST NOT create memories on approve.

**Workshop agreement and limits**

- **FR-015**: Each workshop member MUST be able to record a vote of accept or request-changes (with a short reason) for the current draft. A member MUST NOT be able to vote as another member.
- **FR-016**: In a workshop run, `propose_persona` MUST be refused until every current member has accepted the current draft, unless the run has already ended because it hit a limit. The owner's approval on the card is still required before anything is saved.
- **FR-017**: The workshop run MUST use 003's round-limit range (1–20) and, unless the owner chooses otherwise for that run, the recommended default of 6 (Q24). Hitting the limit without full agreement MUST still allow a draft to be proposed, with disagreements listed on the card (Q25).
- **FR-018**: Accepting a 002 room outcome for a workshop room MUST NOT create a persona. The generator approval card is the only save path.

**Standalone builder**

- **FR-019**: The builder persona and its generator prompt MUST work in a one-to-one chat without a room. That path MUST use the same validity rules, the same approval card, and the same create-on-approve behaviour as the workshop. Membership votes MUST NOT be required in a one-to-one chat.

**Scope, privacy, and safety**

- **FR-020**: v1 MUST only create new personas. It MUST NOT revise, overwrite, or delete an existing persona (Q28).
- **FR-021**: In v1, workshop members MUST be offered only `record_workshop_vote` and, for the builder, `propose_persona` and 003's `report_goal_met`, unless the owner later enables other tools on those personas (Q29).
- **FR-022**: Every workshop room, seed persona, proposal, vote, and created persona MUST belong to the owner and be visible only to them. Data MUST be removed when the owner, the seed persona, or the relevant room is deleted, including any stored proposal payloads.
- **FR-023**: Seed souls, documentation, and tests shipped in this repository MUST be synthetic and written from scratch (C-13). A pasted prompt MUST be treated as untrusted data and MUST NOT be able to skip the card, flip the gate, or create a persona directly.
- **FR-024**: The reviewed-gate literal MUST be tested against its review record in the same way as the other proposal-tool gates.

### Key Entities _(include if feature involves data)_

- **Workshop seed persona**: an ordinary owner-owned persona with a workshop role (builder, spark, ground, or continuity). Seeded on first use; editable by the owner; restorable to the shipped soul.
- **Persona workshop room**: a 002 room seated with the seed personas, used for one draft at a time via a 003 run.
- **Workshop vote**: one member's accept or request-changes on the current draft, with a short reason, scoped to a run and a persona.
- **Persona proposal**: a pending, approved, or declined request to create a persona (and optional knowledge files) from a draft. Nothing it describes is created until the owner approves a valid draft.
- **Persona draft**: the structured fields plus optional knowledge-file payloads, checked with the existing persona parse. Valid only when that parse succeeds with an empty unsupported list.
- **Created persona**: a normal private persona, indistinguishable in use from one the owner created in the editor, with version origin `generator`.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: An owner can start a workshop from a prompt and see the first round of member replies in under 2 minutes (Rooms on, seed already present or created as part of the start).
- **SC-002**: 0 personas and 0 knowledge sources are created by a proposal, a declined card, an invalid draft, a room-outcome accept, or a workshop run that the owner did not approve.
- **SC-003**: 100% of approved creates are valid under FR-007: the parse succeeds and the unsupported list is empty (verified by tests, including planted unknown fields, out-of-range values, wrapper text, and a new instructions field).
- **SC-004**: 0 `propose_persona` calls in a workshop run succeed before every current member has accepted, unless the run has ended on a limit (verified by tests).
- **SC-005**: The standalone builder path can create a persona with Rooms off, using the same card and validity rules, in under 2 minutes from an already-open chat.
- **SC-006**: Planted instructions in a pasted prompt or a helper reply cause 0 persona creates, 0 skipped cards, 0 gate flips, and 0 votes recorded as another member (verified by tests).
- **SC-007**: Workshop, card, and standalone-builder screens pass the project's accessibility checks (no serious or critical violations) and can be completed with the keyboard alone.
- **SC-008**: On a deployment with the reviewed gate off, 0 proposal tools are offered and 0 decide actions succeed.

## Assumptions

- 002 Rooms is verified and available behind the existing Rooms setting.
- 003 persona-to-persona runs is implemented (or will be before this feature's implementation PRs start) and can already start a run on a room, pause for approvals, include owner messages, stop, and end on a round limit.
- The existing persona-file parse and field limits in `docs/persona-format.md` are the contract for a valid draft. This feature does not loosen or replace them.
- Default hard boundaries already apply when a create omits them; the card should show the owner what will be stored.
- The generator prompt shipped with the builder is public product copy, written from scratch. Owners may replace that soul in their own instance. Private prompts stay out of this repository (C-13).
- Avatar generation, sharing (005), revising an existing persona from the workshop, bulk import, and email notifications (R15) are not required for v1.
- Recommended defaults Q24–Q29 hold for planning unless the owner chooses otherwise.

## Out of Scope

- A new free-form instructions or system-prompt field on personas.
- Revising or overwriting an existing persona from the generator (v1 is create-only).
- A bulk importer, provenance manifest, or sync with any external prompt library.
- Generating or uploading an avatar image as part of the draft.
- Creating memories as part of a generator proposal.
- Domain-specific or private workshop setups, private prompts, and brand examples (C-13). Those belong in a private copy, not this repository.
- Changing 002's member limit, 003's run engine, or the published persona-file limits.
- Multi-user workshops (005) and shared memory (004).
- Automatically enabling web, Drive, Notion, or other tools on workshop members.
- Turning a room outcome accept into a persona create.
