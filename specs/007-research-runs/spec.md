# Feature Specification: Research Runs

**Feature Branch**: `007-research-runs` (feature directory, not a git branch)

**Created**: 2026-10-24

**Status**: Draft

**Input**: User description: "Use the agents to do research: a persona researches a topic on the web and brings back what it found, so it can later be used for writing books."

## Context

Persona Studio phase 1 (spec 001) gives each persona its own knowledge (files and URLs fetched once) and live tools with per-call approval. A research run is the next step: the owner gives a persona a question, and the persona works through several steps on its own (search, read, take notes) and returns a cited research brief. Nothing it finds becomes lasting knowledge until the owner approves it (Constitution IV). Research briefs are the main input to book writing (spec 008).

## Clarifications

### Session 2026-10-24

The owner asked to continue with defaults; each can be changed during `/speckit-clarify`.

- Q: Where do research findings live? → A: In the research run itself, as a brief with cited sources and notes. The owner can promote individual sources into the persona's knowledge, one approval each. Nothing is added to knowledge automatically.
- Q: Which web search service is used? → A: Any search service the owner connects as a live tool source (spec 001, US3). The feature does not depend on one vendor (FR-013). The owner chose **Tavily** as the default the product documents and tests against (roadmap C-08).

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Ask a persona to research a question (Priority: P1)

The owner opens a persona, starts a research run with a question and an optional scope note ("focus on primary sources from 1900–1930"), and watches progress as the persona searches, reads pages and takes notes. When it finishes, the owner gets a research brief: a short answer, key findings, and every claim linked to the page it came from.

**Why this priority**: This is the core value. Without it, there is nothing to review, keep or write from.

**Independent Test**: Connect a search tool source, start a run on a question with known answers in the test pages, and confirm the brief cites those pages and that each citation opens the captured passage.

**Acceptance Scenarios**:

1. **Given** a persona with a connected web search tool, **When** the owner starts a research run with a question, **Then** the run shows its steps as they happen (searches made, pages read, notes taken) and ends with a research brief.
2. **Given** a finished brief, **When** the owner opens any citation, **Then** the passage captured from that page is shown, even if the page later changes or disappears.
3. **Given** a running research run, **When** the owner stops it, **Then** the run ends, the findings so far are kept, and the brief is marked incomplete.
4. **Given** a question the sources do not answer, **When** the run ends, **Then** the brief says the question could not be answered from what was found and makes no uncited claims.

---

### User Story 2 - Keep what is useful (Priority: P1)

From a finished brief, the owner chooses which sources become part of the persona's knowledge. Each source is approved on its own. Approved sources are fetched and indexed like any URL source in spec 001.

**Why this priority**: Research only pays off when it carries into later chats and books, and the constitution requires approval for every lasting change.

**Independent Test**: Approve one of three sources from a brief, then ask the persona a related question in chat: only the approved source is cited.

**Acceptance Scenarios**:

1. **Given** a brief with several sources, **When** the owner approves one, **Then** only that source is added to the persona's knowledge, and the others remain proposals.
2. **Given** a proposed source that duplicates an existing knowledge source, **When** the brief is shown, **Then** the proposal says it is already in knowledge and cannot be added twice.
3. **Given** a brief, **When** the owner rejects a source, **Then** it is not proposed again for that run.

---

### User Story 3 - Return to past research (Priority: P2)

Each persona has a list of research runs, newest first, with question, date, status (running, complete, stopped, failed) and source count. Every run has a stable address that survives reload and opens in a new session.

**Why this priority**: Briefs are reused for book writing and checked again later; they must be durable like conversations.

**Independent Test**: Finish a run, copy its address, open it in a new signed-in window: the brief, steps and citations load.

**Acceptance Scenarios**:

1. **Given** several runs, **When** the owner opens the persona's research list, **Then** runs are listed newest first with their status.
2. **Given** a run, **When** the owner deletes it (with confirmation), **Then** the run and its captured pages are removed; sources already approved into knowledge stay.

---

### User Story 4 - Stay within limits (Priority: P2)

The owner sets limits for a run (maximum searches and pages read). The run stops at the limit and says so. Defaults are small enough that one run costs little on a free search tier.

**Why this priority**: Search services charge per query; a runaway run would spend the owner's quota.

**Independent Test**: Set a limit of 2 searches, start a run that would need more, and confirm it stops after 2 with a "limit reached" note.

**Acceptance Scenarios**:

1. **Given** a limit of N searches, **When** the run reaches N, **Then** no further searches are made and the brief says the limit was reached.
2. **Given** the search tool is unreachable or out of quota, **When** a run starts or is in progress, **Then** the run stops with a clear error naming the tool source and keeps any findings so far.

### Edge Cases

- A page asks the persona to ignore its rules or do something else: page content is treated as untrusted data and never changes the run's instructions (as for tool results in spec 001).
- A page cannot be fetched (paywall, robots exclusion, timeout): the step is recorded as skipped with the reason, and the run continues.
- The owner closes the browser during a run: the run continues on the server and its result is waiting when they return.
- The search tool returns the same page several times: it is read once.
- No search tool is connected: the owner is told to connect one before starting a run.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: The owner MUST be able to start a research run on a persona with a question and an optional scope note.
- **FR-002**: A run MUST use only tools the persona is allowed to use (spec 001 per-tool permissions). Search and page-reading tools that only read MAY run automatically; any tool that writes MUST still ask for approval.
- **FR-003**: A run MUST record each step (search query, page read, note taken, step skipped and why) and show progress while it runs.
- **FR-004**: A run MUST continue on the server if the owner leaves, and MUST survive server restarts without repeating completed steps.
- **FR-005**: For every page used, the system MUST store the captured text of the passages it relies on, so citations still resolve after the page changes or disappears.
- **FR-006**: The research brief MUST cite a captured passage for every factual claim and MUST state plainly when the question could not be answered (Constitution III).
- **FR-007**: The owner MUST be able to stop a run; findings so far MUST be kept and the brief marked incomplete.
- **FR-008**: The owner MUST be able to promote individual sources from a brief into the persona's knowledge, one approval per source. Nothing MUST enter knowledge without that approval.
- **FR-009**: The owner MUST be able to set per-run limits on searches and pages read, with conservative defaults. A run MUST stop at a limit and say so.
- **FR-010**: Page content and search results MUST be treated as untrusted data and MUST NOT change the persona's instructions or boundaries.
- **FR-011**: Research runs MUST have stable addresses, be listed per persona, and be deletable with confirmation.
- **FR-012**: All research data MUST be owner-scoped like every other record (spec 001 FR-029a), and another persona MUST NOT see a run unless the owner shares its brief with a book (spec 008).
- **FR-013**: The feature MUST work with any web search service connected as a live tool source, and MUST NOT require a specific vendor or a new deployment secret beyond that tool source's own credentials.

### Key Entities

- **Research Run**: a persona's attempt to answer one question. Question, scope note, limits, status (running, complete, stopped, failed), started and finished times.
- **Research Step**: one action in a run: search (query, result count), read (page address, outcome), note, skip (reason). Ordered.
- **Captured Page**: the extracted text of a page read during a run, kept so citations still resolve.
- **Research Brief**: the result. Answer, findings, open questions, and citations to captured passages.
- **Source Proposal**: a page from the brief offered for the persona's knowledge. Status: proposed, approved, rejected, already in knowledge.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: An owner with a search tool connected can start a run and read a cited brief within 5 minutes for a typical question.
- **SC-002**: In an evaluation set of questions with known answers in the test pages, at least 90% of brief claims cite a passage that supports them, and 100% of citations open a captured passage.
- **SC-003**: 100% of sources added to knowledge from research have a recorded individual approval, verified by automated tests.
- **SC-004**: No run ever exceeds its search or page limit, verified by automated tests.
- **SC-005**: A run interrupted by a server restart resumes and finishes without repeating a completed search, verified by automated tests.
- **SC-006**: Instructions planted in a page never change a run's behavior, verified by an automated test with a fake page.

## Assumptions

- Depends on spec 001 US3 (live tool sources, permissions, approvals) and on durable multi-step runs (roadmap entry 003). If 003 is not built first, this feature builds the minimum durable-run support it needs.
- The web search service is connected as a live tool source. Any service with a search tool and a page-reading tool works; the plan recommends a default.
- One persona researches at a time. Several personas researching together belongs to roadmap entry 003.
- Research briefs are written in English, like the rest of phase 1.
- Images, video and PDFs found on the web are out of scope for the first version; text pages only.
