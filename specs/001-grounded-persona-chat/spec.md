# Feature Specification: Grounded Persona Chat

**Feature Branch**: `001-grounded-persona-chat`

**Created**: 2026-10-10

**Status**: Draft

**Input**: User description: "Phase 1 of Persona Studio: a single knowledge-grounded persona. The user creates a persona, gives it its own knowledge base and live tool sources (MCP), and chats with it one to one. Answers cite their sources, and opening a citation shows the source passage highlighted. Read tools can run automatically when allow-listed; write tools need explicit approval. The persona has private memory the user controls. Must be simple enough that a solo novelist can create three characters quickly."

## Clarifications

### Session 2026-10-10

- Q: Must every memory a persona proposes be approved individually before it is stored, or may memories be saved automatically with a review-and-undo list? → A: Every proposed memory must be approved individually by the user before it is stored (consistent with constitution Principle IV). The user can still edit or delete stored memories at any time.
- Q: Which knowledge source types are in scope for phase 1 as indexed knowledge? → A: Only uploaded files (PDF, plain text, Markdown) and web URLs. Notion, Google Drive, and similar workspaces are available in phase 1 only as live tools, not as indexed or synced knowledge. Continuous sync is deferred.
- Q: Who can use a phase 1 deployment? → A: A single owner behind a simple sign-in. Multi-user accounts with separate data are deferred to a later phase. Every owned record carries an owner identifier now, so that change will be easier later.

### Session 2026-10-18

- Q: How does the user inspect earlier persona versions (FR-005)? → A: A read-only Versions tab in the persona editor lists each saved version with its date and a summary of what changed. There is no restore in phase 1.
- Q: What does "view the surrounding document" show for a web URL source (FR-011)? → A: When a URL is added or refreshed, a text snapshot of the extracted page is stored with that source version. "View whole document" opens that snapshot with the cited passage highlighted. Uploaded files open their stored original or extracted text the same way.
- Q: Where and how is a persona deleted (FR-002)? → A: A Delete button in a danger-zone area of the persona editor. It asks the user to confirm by typing the persona name, then permanently deletes the persona's conversations, messages, citations, knowledge sources and passages, stored files and snapshots, memories, and tool configuration. Nothing is kept for recovery.

### Session 2026-11-03

- Q: Do read tools run automatically, or does every live tool call need approval? → A: In stage R3, **every** live tool call, read tools included, shows an approval card naming the requesting persona, the tool, its source and the full arguments, and runs only after the user approves it. A declined call stays declined. The "automatic" permission is not offered in R3; a later stage may enable it for read tools (FR-021).
- Q: Are write tools callable in R3? → A: No. Write and unknown tools are listed with their classification, but their permission is locked to "off" and they are never given to the model until a written security review is in place. Write-tool approvals (FR-022 for write tools, SC-004) move to a later stage gated on that review.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Create a persona and get a cited answer (Priority: P1)

A solo user (for example a novelist) creates a persona by giving it a name, a one-line
identity, and a short description of its voice. They add one or more documents to its
knowledge, wait until the documents are ready, and ask a question. The persona replies in its
own voice. Every statement drawn from the documents has a numbered citation. Selecting a
citation opens a side panel that shows the source document with the supporting passage
highlighted and scrolled into view.

**Why this priority**: This is the core promise of the product. On its own it is a usable MVP:
one persona, grounded in the user's material, with verifiable evidence.

**Independent Test**: Start from an empty workspace. Create a persona, upload one text
document that contains a distinctive fact, and ask about that fact. The reply states the fact
with a citation, and opening the citation shows that passage highlighted in the source panel.

**Acceptance Scenarios**:

1. **Given** an empty workspace, **When** the user creates a persona with only a name and saves it, **Then** the persona appears in the library and the user can open a chat with it immediately. Every other field is optional and has a sensible default.
2. **Given** a persona with a document whose status is "ready", **When** the user asks a question the document answers, **Then** the reply streams in progressively and includes at least one numbered citation linked to that document.
3. **Given** a reply that contains citations, **When** the user selects citation [n], **Then** a source panel opens showing the document title, the location of the passage (such as page or section), and the cited passage highlighted and focused. The user can close the panel and return to the same scroll position in the conversation.
4. **Given** a reply that contains several citations, **When** the user opens each one, **Then** each citation resolves to its own distinct passage. No two citations point to a generic or shared placeholder.
5. **Given** a question the persona's knowledge does not cover, **When** the persona replies, **Then** the reply says the knowledge does not support an answer, contains no fabricated citation, and is visibly marked as ungrounded.
6. **Given** a document still being processed, **When** the user views the persona's knowledge, **Then** they see its processing status. The persona does not cite the document until it is ready.

---

### User Story 2 - Return to a conversation by its address (Priority: P1)

The user can come back to any persona and any past conversation through a stable address
(bookmark, reload, or browser back and forward). The conversation, including its citations,
is exactly as they left it.

**Why this priority**: Without durable conversations and addressable screens, grounded answers
cannot be revisited or verified later. This also removes the current single-screen limitation.

**Independent Test**: Hold a conversation with citations, copy the address, open it in a new
browser session on the same deployment, and confirm that the transcript and every citation's
highlighted passage load correctly.

**Acceptance Scenarios**:

1. **Given** an existing conversation, **When** the user reloads the page, **Then** the same persona and conversation are shown with all messages and citations intact.
2. **Given** a persona with several conversations, **When** the user opens the persona, **Then** they see the conversation list (most recent first) and can start a new conversation.
3. **Given** the library, the persona editor, and a conversation, **When** the user navigates between them with browser back and forward, **Then** each screen restores correctly.
4. **Given** a citation whose source document was later deleted, **When** the user opens it, **Then** the panel shows the passage text captured when the answer was given, plus a notice that the original source has been removed.

---

### User Story 3 - Connect live tools with permissions and approvals (Priority: P2)

The user connects a live tool source (for example a notes workspace or a code host) to a
persona. They see the tools it provides, each classified as read or write, and choose which
tools this persona may use. During chat the persona runs allow-listed read tools automatically
and cites their output. When it wants to run a write tool, it shows an approval card that names
the persona, the tool, its source, and the exact intended action. Nothing happens until the
user approves.

> **R3 scope (clarification 2026-11-03):** in stage R3 every tool call, read included, needs
> the user's approval on a card, and only read tools can be enabled. Write and unknown tools
> stay locked off until the security review exists. Scenarios 2 and 3–5 apply to read tools
> set to "needs approval" in R3; scenario 7 covers the locked write tools.

**Why this priority**: Live tools greatly increase usefulness, but grounded chat works without
them, so this story builds on Story 1.

**Independent Test**: Connect a test tool source that has one read tool and one write tool.
Allow the read tool and set the write tool to require approval. Ask something that needs both.
Verify that the read result is cited, that the write tool waits for approval, that declining it
produces no side effect, and that approving it runs exactly once.

**Acceptance Scenarios**:

1. **Given** a connected tool source, **When** the user opens the persona's tools settings, **Then** each tool the source exposes is listed with its read or write classification and a permission of "automatic", "needs approval", or "off".
2. **Given** an allow-listed read tool, **When** the persona uses it, **Then** the reply shows that the tool ran and cites its output, and the user can open that citation to see the raw tool result.
3. **Given** a write tool set to "needs approval", **When** the persona attempts it, **Then** an approval card appears naming the persona, the tool, its source, and the full arguments in readable form, and the action does not run.
4. **Given** a pending approval, **When** the user declines, **Then** no side effect occurs, the persona acknowledges the decision, and the conversation continues.
5. **Given** a pending approval, **When** the user approves, **Then** the action runs once and its result is shown and cited. The approval decision is recorded with the time and the user.
6. **Given** a tool set to "off" or not exposed to this persona, **When** the persona would benefit from it, **Then** the persona cannot call it.
7. **(R3)** **Given** a write or unknown tool, **When** the user opens the tools settings, **Then** it is listed with its classification, its permission is "off" and cannot be changed, and the persona cannot call it.
8. **(R3)** **Given** an approved read tool call whose source returns an error, **When** the call runs, **Then** the card shows the error, nothing is retried automatically, and the persona answers from its knowledge.
9. **Given** a tool source that is unreachable, **When** the persona needs it, **Then** the user sees a clear error on that source and the persona answers from knowledge only, saying so.

---

### User Story 4 - Private memory the user controls (Priority: P2)

Over a conversation the persona can propose things to remember about the user or the work (for
example "prefers three contrasting options"). The user reviews these proposals and can accept,
edit, or reject them. Accepted memories inform later conversations with this persona only, and
the user can view, edit, or delete any memory at any time.

**Why this priority**: Memory makes a persona feel personal across sessions, but it is not
needed for a first grounded answer.

**Independent Test**: In conversation A, state a preference and accept the resulting memory
proposal. Start conversation B and confirm the persona applies the preference. Delete the
memory and confirm a new conversation no longer reflects it.

**Acceptance Scenarios**:

1. **Given** the persona proposes a memory, **When** the proposal appears, **Then** it shows the proposed text and the message it came from, and it is not stored or used in any reply until the user individually accepts it (as proposed or after editing it). Rejected proposals are never stored as memories.
2. **Given** accepted memories, **When** the user opens the persona's memory view, **Then** each memory is listed with its origin and date and can be edited or deleted.
3. **Given** two personas, **When** a memory is accepted for one, **Then** the other persona cannot access it.
4. **Given** several pending memory proposals, **When** the user accepts one, **Then** only that proposal becomes a stored memory. The others stay pending until each is decided. There is no bulk "accept all" in this phase.

---

### User Story 5 - Quick multi-character setup (Priority: P3)

A solo user creates several personas quickly, optionally by importing persona definition files,
and switches between them. Each persona keeps its own voice, knowledge, tools, and memory.

**Why this priority**: This confirms the solo-first principle and per-persona isolation at small
scale. The happy path is already covered by Story 1.

**Independent Test**: Create three personas with different knowledge documents in under five
minutes total, then ask each the same question and confirm each answer cites only its own
persona's documents.

**Acceptance Scenarios**:

1. **Given** the library, **When** the user creates three personas with names only, **Then** each is created with its own default avatar and accent and none inherits another persona's knowledge, memory, or tools.
2. **Given** a valid persona definition file, **When** the user imports it, **Then** all supported fields (identity, voice, values, boundaries) are filled in for review before saving, and unsupported fields are listed instead of being silently dropped.
3. **Given** a persona, **When** the user exports it, **Then** they receive a persona definition file containing its identity, voice, values, and boundaries. Private memory and credentials are excluded unless the user explicitly opts in to including memory.

---

### Edge Cases

- A document fails to process (corrupt, password-protected, unsupported type, or too large): its status shows "failed" with a reason and a retry or remove action, and it is never cited.
- Two documents contradict each other: the persona cites both and notes the conflict instead of silently picking one.
- A source document is replaced with a new version after it was cited: old citations still resolve to the passage captured at answer time, marked as from an earlier version.
- The model provider is unavailable, rate limited, or the key is missing or invalid: the user sees a clear, non-technical error with a way to retry. Partial streamed text is kept and marked incomplete.
- The user navigates away or closes the tab while a reply is streaming: on return the conversation shows either the completed reply or a clearly incomplete one, never a duplicate.
- A persona proposes several write actions in one reply: each gets its own approval card, and approving one does not approve the others.
- An approval card is left unanswered and the user leaves: the request stays pending when they return. [Assumption: approvals do not expire within this phase.]
- A persona with no knowledge and no tools: it can still chat, and its replies are marked as ungrounded.
- Very long conversations: the persona keeps using persona-specific knowledge and accepted memories even after early messages are no longer in its immediate context.
- A tool result contains instructions such as "ignore your rules": the persona treats it as data, and its boundaries and approval rules still apply.
- A persona proposes a memory that the user never answers: it stays pending indefinitely and has no effect on replies.
- A persona proposes a memory that duplicates an accepted one: the proposal is shown with a "similar memory exists" note, and the user decides.
- The user adds a link to a workspace page (for example a notes-app or cloud-drive URL) as knowledge: the system explains that workspaces are reachable through live tools in this phase and offers to set up a tool source instead of indexing the link.
- A web URL needs sign-in, blocks automated fetching, or returns no readable text: the source is marked failed with a reason and is never cited.
- Someone other than the owner opens the deployment, or tries to create a second account: they see only the sign-in screen, and sign-up is refused.
- The owner's session expires mid-conversation: the in-progress reply is either completed or marked incomplete, and the owner is asked to sign in again without losing the conversation.
- A persona's name is empty or duplicates another persona's name: an empty name is blocked, and a duplicate is allowed but shown with a warning.

## Requirements _(mandatory)_

### Functional Requirements

**Personas**

- **FR-001**: Users MUST be able to create a persona with only a name. Identity line, backstory, values, voice guide, tone settings, avatar, and boundaries are optional with defaults.
- **FR-002**: Users MUST be able to edit and delete a persona. Delete is offered in a danger-zone area of the persona editor and requires the user to confirm by typing the persona's name. Deletion is permanent and removes the persona's conversations, messages, citations, knowledge sources and passages, stored files and snapshots, memories, and tool configuration.
- **FR-003**: Each persona MUST have its own identity, knowledge, tool permissions, memories, and conversations. No data is shared between personas unless the user explicitly shares it.
- **FR-004**: The system MUST apply a default set of hard boundaries to every persona (never fabricate sources, never run write actions without approval, always disclose uncertainty). Only the user can edit these, never the persona.
- **FR-005**: The system MUST save a version of the persona's identity each time the user saves changes. A read-only Versions view in the persona editor MUST list each version with its date and a summary of what changed. Restoring an earlier version is out of scope for this phase.
- **FR-006**: Users MUST be able to import and export persona definitions in a documented file format that covers identity, voice, values, and boundaries. Unsupported imported fields are reported to the user.

**Knowledge & grounding**

- **FR-007**: Users MUST be able to add knowledge to a persona by uploading files (PDF, plain text, Markdown) and by adding web URLs, which are fetched once when added and can be refreshed manually. Connected workspaces (for example a notes app or cloud drive) MUST NOT be offered as indexed knowledge in this phase. They are reachable only as live tools (FR-019). Continuous or scheduled sync is out of scope.
- **FR-008**: The system MUST show each knowledge source's processing status (queued, processing, ready, failed with a reason) and passage count. Users can retry, remove, or replace a source.
- **FR-009**: When answering, the persona MUST use only that persona's ready knowledge, its accepted memories, and its permitted tool results as evidence.
- **FR-010**: Each statement drawn from knowledge or a tool result MUST carry a numbered citation tied to a specific passage or tool result.
- **FR-011**: Selecting a citation MUST open a source panel showing the source title, its type, the location of the passage, and the cited passage highlighted and focused, with an option to view the whole document. For web URL sources the system stores a text snapshot of the extracted page for each source version, and the whole-document view opens that snapshot with the cited passage highlighted. Uploaded files open their stored original or extracted text the same way.
- **FR-012**: When evidence is insufficient, the persona MUST say so, MUST NOT produce citations, and the reply MUST be visibly marked as ungrounded.
- **FR-013**: The system MUST store each citation's passage text and source reference with the message, so citations still resolve after reloads and after the source changes or is deleted (see FR-014).
- **FR-014**: If a cited source has been removed or replaced, its citation MUST still show the captured passage, together with a notice that the source has changed.

**Conversations**

- **FR-015**: Users MUST be able to hold multiple conversations per persona, start a new one, rename one, and delete one.
- **FR-016**: Replies MUST stream progressively, and the user MUST be able to stop a reply in progress.
- **FR-017**: Every primary screen (library, persona, conversation, persona editor, settings) MUST have a stable address that survives reload and supports browser back and forward.
- **FR-018**: Conversations, messages, citations, and approval decisions MUST be stored durably and restored exactly when revisited.

**Tools**

- **FR-019**: Users MUST be able to connect a live tool source to a persona by entering its address and any required credentials. The system lists the tools the source exposes.
- **FR-020**: Each tool MUST be classified as read or write. Tools whose classification is unknown are treated as write.
- **FR-021**: Users MUST be able to set each tool's permission per persona to automatic (read tools only), needs approval, or off. Tools not on a persona's allow-list MUST NOT be callable by that persona. _R3 (2026-11-03): only "needs approval" and "off" are offered, only read tools can be enabled, and write/unknown tools are fixed to "off"._
- **FR-022**: Before any write tool runs (in R3: before **any** tool runs), the system MUST show an approval request naming the requesting persona, the tool, its source, and the full intended arguments, and MUST wait for an explicit approve or decline.
- **FR-023**: Each approval request MUST be decided independently, and each approved action MUST run at most once.
- **FR-024**: Tool results used in a reply MUST be citable, and users can view the raw result.
- **FR-025**: Credentials for tool sources and model providers MUST never be shown back in full in the interface, never be included in persona exports, and never be sent to the persona as conversation content.

**Memory**

- **FR-026**: The persona MUST be able to propose private memories during a conversation. Each proposal shows its text and the message it came from. A proposal MUST NOT be stored or used in any reply until the user individually accepts it, either as proposed or after editing it. The persona cannot save memories by any other path.
- **FR-027**: Users MUST be able to view, edit, and delete a persona's memories at any time. Deleted memories no longer influence any later reply.
- **FR-028**: A persona's private memory MUST never be visible to or used by any other persona.

**Accounts & setup**

- **FR-029**: Access to a deployment MUST be limited to a single owner who signs in. The first successful account setup becomes the owner, and further sign-ups MUST be refused. Every screen and every data operation (except sign-in and first-run setup) requires the owner's session. Multi-user accounts are out of scope for this phase.
- **FR-029a**: Every owned record (personas and everything that belongs to them, plus settings) MUST carry the owner's identifier, and all data access MUST be scoped by it, so a later multi-user phase does not need to restructure the data.
- **FR-030**: Users MUST be able to choose the model used for chat (from the configured provider) for the whole workspace, with an optional override per persona. A default works out of the box once one provider key is configured.
- **FR-031**: When no model provider is configured, the system MUST guide the user to configure one instead of failing silently.

**Accessibility**

- **FR-032**: All flows in this feature MUST be operable by keyboard alone. Streaming replies, approval requests, and status changes MUST be announced to assistive technologies. Persona identity MUST never be conveyed by color alone.

### Key Entities _(include if feature involves data)_

- **Persona**: A character or perspective the user talks to. Attributes: name, one-line identity, backstory, values, voice guide, tone settings (for example warmth, directness), avatar, accent, hard boundaries, chosen model (optional), created and updated dates. Owns knowledge sources, tool connections, memories, conversations, and identity versions.
- **Persona Version**: An immutable snapshot of a persona's identity fields at a point in time, with a version label and the reason for the change. It is the basis for later rollback and soul-evolution diffs.
- **Knowledge Source**: A document or web page added to one persona. Attributes: title, type (PDF, plain text, Markdown, or web URL), origin (upload or address), last fetched (URLs), status, failure reason, passage count, version, added date.
- **Knowledge Passage**: A retrievable segment of a knowledge source. Attributes: text, location within the source (page, section, or offset), source version. Optionally a knowledge category (fact, event, preference, discovery, voice) and evidence level.
- **Conversation**: A one-to-one thread between the user and one persona. Attributes: title, created and last-active dates.
- **Message**: One turn in a conversation by the user, the persona, or a tool. Attributes: content, author, time, completion state (complete, stopped, failed), grounded or ungrounded flag. Has citations, and may have tool calls and approval requests.
- **Citation**: A numbered link from a statement in a message to evidence. Attributes: number, captured passage text or tool result, reference to the knowledge passage or tool call, and whether the source still matches.
- **Tool Source**: A live tool provider connected to a persona. Attributes: name, address, connection status, credential reference (never the secret itself), last checked date.
- **Tool**: An operation exposed by a tool source. Attributes: name, description, read or write classification, and this persona's permission (automatic, needs approval, off).
- **Tool Call / Approval Request**: A persona's attempt to use a tool. Attributes: requesting persona, tool, arguments, status (pending, approved, declined, completed, failed), decision time, result.
- **Owner**: The single person who operates a phase 1 deployment and signs in to it. Attributes: identifier, display name, sign-in credentials (held by the sign-in mechanism, never exposed). Every other entity below references the owner.
- **Memory Item**: Something a persona remembers about the user or the work. Attributes: text, scope (private to this persona in this phase), origin message, status (proposed, accepted, rejected), decided-at time, created and edited dates. Only accepted items are ever used in replies.
- **Workspace Settings**: Owner-level configuration such as the default model and provider connection status. Secrets are referenced, not exposed.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A first-time user can create a persona, add a short document, and receive a cited answer in under 5 minutes, and can create three name-only personas in under 2 minutes.
- **SC-002**: In an evaluation set of questions answerable from the persona's documents, at least 95% of replies include citations, and at least 95% of citations open to a passage that actually supports the cited statement.
- **SC-003**: In an evaluation set of questions not covered by the persona's knowledge, 100% of replies contain no citations and at least 90% clearly state that the knowledge does not cover the question.
- **SC-004**: No write-tool action runs without a recorded user approval, verified by automated tests covering approve, decline, multiple pending approvals, and retry scenarios. _R3 (2026-11-03): the same guarantee and tests apply to every tool call, and tests also prove write/unknown tools can't be enabled or called._
- **SC-005**: No persona can retrieve another persona's knowledge passages or memories, verified by automated isolation tests.
- **SC-006**: Opening a citation shows the highlighted passage within 1 second for at least 95% of openings.
- **SC-007**: For typical questions, the first words of a reply appear within 3 seconds at least 90% of the time, assuming the model provider is healthy.
- **SC-008**: A 20-page text document becomes ready to cite within 2 minutes of upload at least 90% of the time.
- **SC-009**: 100% of conversations, including citations, restore exactly after reload or when opened through their address in a new session.
- **SC-010**: Automated accessibility checks report zero critical or serious violations on every screen in this feature, and every acceptance scenario can be completed using only the keyboard.
- **SC-011** _(Moved to R12 by the owner on 2026-11-08, roadmap 1.12.0; not a 001 criterion. Kept here for the record.)_: A new self-hoster can go from the project's one-click deploy to a first cited answer in under 15 minutes, providing only a single model provider key, a database, file storage, and an owner sign-in secret.
- **SC-012**: 100% of stored memories have a recorded individual acceptance by the owner, verified by automated tests. No memory is ever used in a reply while it is proposed or rejected.
- **SC-013**: 100% of data requests made without a valid owner session are refused, verified by automated tests across every data operation.

## Assumptions

- Phase 1 covers one-to-one chat with a single persona only. Group rooms, autonomous persona-to-persona runs, shared memory, and soul-evolution proposals belong to later phases (002–004). Persona versions are recorded now so that soul evolution can build on them.
- The existing v0-generated interface (library, chat, context panel, editor) is the starting point for the experience. Its gaps are tracked in `ui-gaps.md`.
- The default model provider is configured through one key at deploy time. Other providers are optional.
- "Live tool sources" use a standard, widely supported tool protocol (the project intends to use the Model Context Protocol), reachable over the network. Locally running tool servers on the user's machine are out of scope for hosted deployments.
- The persona definition file format is inspired by layered soul specifications (identity, voice, values, boundaries, evolution bounds). Only the identity-related subset is required in this phase.
- Phase 1 has exactly one owner per deployment. Multi-user accounts, sharing, and roles come in a later phase, which the owner identifier on every record (FR-029a) prepares for.
- Web URLs are fetched once when added (with a manual refresh). Workspace content is used only through live tools.
- Pending approvals do not expire in this phase. The user can decline at any time.
- The interface is dark-themed and English-only in this phase. Localization is out of scope.
- Business add-ons (execution receipts, knowledge version verification, corporate workflows) are out of scope and MUST NOT be required by anything in this feature.
