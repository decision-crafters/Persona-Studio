# Feature Specification: Book Writing

**Feature Branch**: `008-book-writing` (feature directory, not a git branch)

**Created**: 2026-10-24

**Status**: Draft

**Input**: User description: "Use the agents to write books, using the research they do."

## Context

The constitution's model user is a solo novelist who creates characters and talks to them. Book writing turns that into a manuscript. The owner creates a book, picks an author persona, gives the book its material (research briefs from spec 007, knowledge sources, and for fiction a story bible), and works with the persona chapter by chapter. The persona drafts and proposes changes; nothing in the manuscript changes without the owner's approval (Constitution IV).

Grounding (Constitution III) works differently for fiction and nonfiction:

- **Nonfiction**: every factual claim cites research or knowledge, exactly as in chat.
- **Fiction**: the story bible (characters, places, rules of the world, plot outline) is the book's knowledge. Drafts may invent, but anything that contradicts the story bible is flagged for the owner. No constitution amendment is needed, because the bible plays the role of grounding.

## Clarifications

### Session 2026-10-24

The owner asked to continue with defaults; each can be changed during `/speckit-clarify`.

- Q: Fiction, nonfiction or both? → A: Both. Nonfiction from research is P1; fiction with a story bible is P2.
- Q: Who writes? → A: One persona is the book's author. The owner edits and approves. Several personas co-writing, or characters voiced by their own personas, is P3 and needs rooms (roadmap 002).
- Q: Where do research findings go? → A: A book links research runs and knowledge sources as its material. Linking does not copy them into another persona's knowledge.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Write a nonfiction chapter from research (Priority: P1)

The owner creates a book (title, kind: nonfiction, author persona, audience note), links one or more research briefs, and writes an outline of chapters. They ask the author persona to draft chapter 1. The draft arrives as a proposal, with citations to the research. The owner accepts it, edits it, or asks for a revision with a note.

**Why this priority**: This is the smallest end-to-end path from research to a usable book, and it reuses grounding as it already works in chat.

**Independent Test**: Link a brief with known facts, ask for a chapter, and confirm every factual sentence cites the brief, the chapter is not saved until accepted, and an accepted chapter survives reload.

**Acceptance Scenarios**:

1. **Given** a book with linked research and an outline, **When** the owner asks for a chapter draft, **Then** the persona writes it in its own voice, cites the research for factual claims, and the draft is shown as a proposal.
2. **Given** a proposed draft, **When** the owner accepts it, **Then** it becomes the chapter's current version; when they reject it, the chapter is unchanged.
3. **Given** an accepted chapter, **When** the owner asks for a revision with a note ("shorter, more concrete examples"), **Then** the persona proposes a new version and the owner sees what changed before accepting.
4. **Given** material that does not cover a topic in the outline, **When** the persona drafts that part, **Then** it marks the gap instead of inventing facts.

---

### User Story 2 - Keep and export the manuscript (Priority: P1)

Every accepted chapter version is kept. The owner can see a chapter's history, restore an earlier version (as a new version), reorder chapters, and export the book as a single Markdown file, with sources listed at the end for nonfiction.

**Why this priority**: A book has to leave the app. Without history and export, the owner can't trust drafts to the tool.

**Independent Test**: Accept two versions of a chapter, restore the first, and export: the file has the restored text, chapters in order, and a source list.

**Acceptance Scenarios**:

1. **Given** a chapter with several accepted versions, **When** the owner opens its history, **Then** each version shows its date, its origin (persona draft, revision or owner edit) and a summary of what changed.
2. **Given** a book, **When** the owner exports it, **Then** they get one Markdown file with the title, chapters in order and, for nonfiction, the sources cited.
3. **Given** a book, **When** the owner deletes it (confirming its title), **Then** the book, its chapters and versions are removed; linked research runs and knowledge stay.

---

### User Story 3 - Write fiction from a story bible (Priority: P2)

The owner creates a fiction book, fills in a story bible (characters with traits and voice, places, world rules, plot outline) or imports it from personas they already made, and drafts chapters. The persona writes freely but flags any passage that contradicts the bible ("Mara has brown eyes in the bible, green in this draft"). The owner decides: fix the draft, or update the bible (each bible change is approved like any other).

**Why this priority**: This is the novelist case from the constitution, but it depends on the approval and versioning flow from US1 and US2.

**Independent Test**: Put a fact in the bible, ask for a scene that would naturally state it, plant a contradiction in the prompt, and confirm the draft is flagged.

**Acceptance Scenarios**:

1. **Given** a story bible, **When** a draft contradicts it, **Then** the contradiction is shown next to the passage with the bible entry it conflicts with.
2. **Given** a persona the owner already created, **When** they add it to the bible as a character, **Then** its identity, voice and values pre-fill the character entry.
3. **Given** a draft that suggests a new fact about a character, **When** the owner accepts the suggestion for the bible, **Then** the bible is updated as a new version; it is never changed without approval.

---

### User Story 4 - Several personas on one book (Priority: P3)

The owner assigns characters to their own personas so each character's dialogue is drafted in that persona's voice, or adds a second persona as co-author for some chapters.

**Why this priority**: Valuable, but it needs group conversations (roadmap 002 rooms) and coordinated runs (003).

**Independent Test**: Assign two characters to two personas and draft a dialogue scene: each character's lines come from its persona.

**Acceptance Scenarios**:

1. **Given** two characters assigned to two personas, **When** the owner drafts a dialogue scene, **Then** each character's lines are drafted by its persona and the scene is proposed as one draft.

### Edge Cases

- A chapter draft is longer than one model reply can hold: the persona drafts in sections and the owner sees one proposal for the whole chapter.
- The owner edits a chapter while a revision is being drafted: the revision is proposed against the version it started from, and the owner is told the chapter has changed since.
- A linked research run is deleted: chapters keep their citations' captured passages, and the source list notes that the research was removed.
- A persona's voice or boundaries change after chapters were drafted: existing chapters stay as accepted; new drafts use the new voice.
- The owner closes the browser during a long draft: drafting continues and the proposal is waiting when they return.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: The owner MUST be able to create a book with a title, kind (fiction or nonfiction), an author persona and an optional audience note.
- **FR-002**: The owner MUST be able to link research runs (spec 007) and knowledge sources of any of their personas to a book as its material, without copying them into another persona's knowledge.
- **FR-003**: The owner MUST be able to write and reorder a chapter outline.
- **FR-004**: The author persona MUST draft chapters and revisions in its own voice and within its boundaries.
- **FR-005**: Every draft and revision MUST be a proposal. A chapter's current version MUST change only when the owner accepts a proposal or edits it themselves (Constitution IV). There MUST be no "accept all".
- **FR-006**: For nonfiction, every factual claim in a draft MUST cite the book's material, and gaps MUST be marked instead of filled with invented facts (Constitution III).
- **FR-007**: For fiction, drafts MUST be checked against the story bible, and contradictions MUST be shown with the bible entry they conflict with.
- **FR-008**: The story bible MUST be versioned, and every change to it MUST be approved individually.
- **FR-009**: Every accepted chapter version MUST be kept with its date, origin and a change summary. Restoring an old version MUST create a new version.
- **FR-010**: The owner MUST be able to export a book as one Markdown file, with sources for nonfiction.
- **FR-011**: Long drafts MUST continue on the server if the owner leaves and MUST NOT be lost on a server restart.
- **FR-012**: Books, chapters and the story bible MUST have stable addresses and be owner-scoped (spec 001 FR-029a). Deleting a book MUST require typing its title and MUST NOT delete linked research or knowledge.
- **FR-013**: The owner MUST be able to stop a draft in progress; nothing is proposed from a stopped draft unless the owner asks to keep the partial text.

### Key Entities

- **Book**: title, kind, author persona, audience note, status (outline, drafting, complete).
- **Book Material**: a link from a book to a research run or knowledge source.
- **Chapter**: position, title, outline note, current version.
- **Chapter Version**: text, origin (draft, revision, owner edit, restore), parent version, created time, change summary, citations (nonfiction).
- **Draft Proposal**: a proposed chapter version waiting for a decision. Status: proposed, accepted, rejected, superseded.
- **Story Bible**: versioned entries for characters, places, world rules and plot outline; a character entry may link to a persona.
- **Continuity Flag**: a passage in a draft that contradicts a bible entry.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: An owner with one research brief can create a nonfiction book, outline three chapters and accept a first chapter draft within 15 minutes.
- **SC-002**: In an evaluation set, at least 90% of factual sentences in nonfiction drafts cite material that supports them, and 100% of citations resolve.
- **SC-003**: 100% of chapter versions and story bible changes have a recorded owner acceptance or owner edit, verified by automated tests.
- **SC-004**: In an evaluation set of planted contradictions, at least 80% are flagged against the right bible entry.
- **SC-005**: An exported book opens in a standard Markdown viewer with chapters in order and no missing sections.

## Assumptions

- Depends on spec 007 (research runs) for nonfiction material, spec 001 (personas, knowledge, citations, approvals), and durable runs (roadmap 003). US4 depends on rooms (002).
- Export is Markdown only in the first version. EPUB, PDF and Word export are later work.
- A book has one owner and one author persona at a time. Sharing a book with other people belongs to multi-user (roadmap 005).
- Publishing, cover design, ISBNs and sales are out of scope.
- The interface and manuscripts are English-only in this phase.
