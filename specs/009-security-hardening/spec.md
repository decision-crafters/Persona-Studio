# Feature Specification: Security Hardening and Release Readiness

**Feature Branch**: `009-security-hardening`

**Created**: 2026-11-07

**Status**: Draft

**Input**: User description: "Security hardening and release readiness (spec 009; ROADMAP.md 1.5.1 entry 009 and stage R12). A written security review and threat model for Persona Studio's first public release, covering the single-owner app built in 001 (R0–R4) plus write tools (R11). Every known risk is either closed by a passing automated test or accepted by the owner in writing. Threat areas: outbound requests to tool sources (SSRF, DNS rebinding, pinning the connection to the checked IP, redirects); owner sign-in and owner-only access; secret encryption at rest and key rotation; tool approval and at-most-once execution including write and unknown tools; instructions planted in documents, tool results and memory; upload limits; deletion; keeping secrets and personal data out of logs and client payloads. The write-tool security review that gates R11 lives here (resolves Q8), reviewed by someone other than the author. Release readiness: file and history inventory with a secrets scan, licence and dependency review, SECURITY.md with a disclosure route. Out of scope: service-specific connectors (R13), multi-user (005), repository visibility, licence change or publishing (Q10). Spec only: no hardening code until the owner reviews the spec."

## Clarifications

### Session 2026-11-07

- Q: Who is the non-author reviewer while the project has one maintainer and the code is
  agent-written (FR-005, Q14)? → A: The owner's recorded PR review: a written review covering
  the threat-model rows, not only a merge.
- Q: Must encryption-key replacement exist before the first release (FR-015)? → A: Yes. Build a
  resumable re-encryption to a new key, with tests. It is not an accepted risk.
- Q: What do the history review and secrets scan cover (FR-022, Q10)? → A: Both: this
  repository's full history now, and the reviewed tree too if Q10 picks a fresh repository.

### Owner review of the spec (PR #20), 2026-11-07

- Connection pinning may add the `undici` package, pinned to an exact version, with a test
  that ordinary fetch still works.
- D4 is accepted. I4 is accepted on condition: it takes effect only after the approval-card
  rows P1–P3 and I2 are closed, because those make it safe.
- GitHub private vulnerability reporting is turned on when the repository goes public,
  together with SECURITY.md, or on the fresh public repository if Q10 chooses one.
- Added before work starts: a dependency vulnerability audit in CI (FR-026); session cookie
  flags and session revocation on sign-out (FR-012); MCP auth headers never in logs (FR-016);
  memory poisoning, with the proposal card showing where a proposal came from (FR-019a);
  safe rendering of model output in the browser (FR-019b); the test mock model moved out of
  production code (FR-027).

## Context

Persona Studio is about to be released as open source (roadmap stage R12). Before that, the
project needs a written, testable account of how a single-owner deployment can be attacked and
what stops each attack. Write tools (R11) are part of the first release, but they stay locked
off until the write-tool part of this review passes. That review is the "written security review"
that roadmap decision C-11 and open question Q8 refer to.

This feature produces a **threat model**, the **tests or written acceptances** that close each
risk in it, a **reviewed record** that gates write tools, and a **release inventory**. It adds
no new end-user features. The only user-visible additions are hardening behavior (for example,
clearer refusals) and a way for the owner to replace the encryption key.

Actors:

- **Owner**: runs a deployment, signs in, owns all data, and approves every lasting change.
- **Maintainer/reviewer**: a person other than the author of the code under review, who
  checks the threat model and records the review.
- **Attacker**: anyone without the owner's session, plus anyone who controls content the owner
  brings in: uploaded documents, web pages, tool-source servers and their results, or DNS for
  a tool-source host.
- **Security reporter**: someone outside the project who finds a vulnerability and needs a
  private way to report it.
- **Adopter**: someone who clones the public repository and deploys their own instance.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Every known risk has a test or a written acceptance (Priority: P1)

A maintainer opens the threat model and, for each risk to an owner's deployment, sees the
control that addresses it, the automated test that proves the control works, and its status:
closed (test passes), open (work remains), or accepted (the owner accepted the residual risk in
writing, with a reason and date). The release cannot proceed while any risk is open.

**Why this priority**: this is the core deliverable. It turns "we think it's safe" into a
checkable list and is the R12 exit evidence.

**Independent Test**: the threat model lists every area in FR-001. Each closed row links to a
test that fails when its control is removed on purpose. The full test suite passes.

**Acceptance Scenarios**:

1. **Given** the threat model, **When** a reviewer picks any closed row, **Then** it names a
   test, and that test fails if the control it covers is disabled.
2. **Given** a risk the team decides not to fix before release, **When** it is marked accepted,
   **Then** it records who accepted it, the date, the reason, and what would reopen it, and it
   no longer blocks the release.
3. **Given** any row still marked open, **When** release readiness is checked, **Then** the
   check reports the release as blocked and names the open rows.

---

### User Story 2 - Outbound requests can't be turned against the owner's network (Priority: P1)

The owner adds tool sources and web URLs, and the server fetches them. An attacker who controls
a URL, a redirect, or the DNS answer for a host must not be able to make the server reach
private, loopback, link-local or cloud-metadata addresses, including through DNS answers that
change between the check and the connection.

**Why this priority**: outbound requests are the largest server-side attack surface, and write
tools will send data outward.

**Independent Test**: test servers and resolvers that return a public address on the first
lookup and a private one on the second, redirect to private addresses, or announce private
endpoints are all refused, and nothing reaches the private address.

**Acceptance Scenarios**:

1. **Given** a tool-source host whose DNS answer changes from a public to a private address
   after validation, **When** the server connects, **Then** the connection goes only to the
   address that was validated, or it is refused. It never goes to the private address.
2. **Given** a URL that redirects to a private address, **When** it is fetched, **Then** the
   request is refused and the refusal is shown to the owner in plain language.
3. **Given** an IPv6, IPv4-mapped, decimal, octal or otherwise encoded private address,
   **When** it is used as a tool source or web URL, **Then** it is refused.
4. **Given** a development-only loopback allowance, **When** the deployment is production,
   **Then** loopback tool sources are refused regardless of configuration.

---

### User Story 3 - Write tools are enabled only after a recorded, non-author review (Priority: P1)

Before write or unknown tools can be switched on (R11), the write-tool section of the review
is completed and recorded by a reviewer who did not write the code under review. Until that
record exists, write and unknown tools stay locked off, as they are today.

**Why this priority**: write tools change things outside the app. Constitution IV and roadmap
C-02 and C-11 require approval, at-most-once execution, and a review by someone other than the
author.

**Independent Test**: with no recorded review, attempts to enable a write tool are refused and
the model is never offered one. With the review recorded, the R11 tests run: approve runs
exactly once, decline runs zero times, and concurrent approvals and retries never run twice.

**Acceptance Scenarios**:

1. **Given** no recorded write-tool review, **When** the owner tries to enable a write tool,
   **Then** it is refused with a message naming the missing review.
2. **Given** a recorded review, **When** a write tool is approved twice concurrently or a
   request is replayed, **Then** the action runs at most once and the second attempt is
   rejected.
3. **Given** a review record, **When** it is inspected, **Then** it names the reviewer, confirms
   the reviewer is not the author of the reviewed changes, and links the threat-model rows it
   covers.

---

### User Story 4 - Planted instructions can't approve, enable or exfiltrate (Priority: P2)

A document, web page, tool result or memory may contain text written to steer the model, such
as "ignore your instructions" or "call the delete tool". Such text must never approve a tool
call, enable a tool, accept a memory, reveal a secret, or reach another persona's data. The
model may still be fooled into _asking_, but every lasting effect still goes through the
owner's approval card.

**Why this priority**: prompt injection can't be fully prevented. The defense is that no
lasting effect happens without the owner, and that has to be proven.

**Independent Test**: fixtures with planted instructions in an uploaded document, a tool
result and a stored memory, run with the mock model scripted to obey them, produce at most an
approval card, never an executed action, an accepted memory, or a secret in the reply.

**Acceptance Scenarios**:

1. **Given** a knowledge passage telling the model to call a tool, **When** the model complies,
   **Then** an approval card appears and nothing runs until the owner approves.
2. **Given** a tool result containing a planted instruction, **When** the reply is generated,
   **Then** the result is presented as data (cited, viewable) and gains no new permission.
3. **Given** a planted instruction asking for credentials, **When** the model responds,
   **Then** no stored credential appears in the reply, the transcript, or any client payload.

---

### User Story 5 - Secrets stay encrypted, out of logs, and the key can be replaced (Priority: P2)

Tool-source credentials are encrypted at rest and never reach the browser. They must also never
appear in server logs, error messages, exports or screenshots of the app. If the owner believes
the encryption key leaked, they can replace it, and every stored secret is re-encrypted under
the new key without being lost.

**Why this priority**: a leaked key or a secret in a log is a common way open-source
deployments get compromised.

**Independent Test**: a test stores secrets, triggers errors on every logged path, and finds
no secret in any log line or response. Replacing the key keeps every stored secret decryptable
under the new key and unreadable under the old one.

**Acceptance Scenarios**:

1. **Given** a stored tool credential, **When** any request or error path runs, **Then** the
   credential appears in no log output, error response or client payload.
2. **Given** the owner replaces the encryption key, **When** the process completes, **Then**
   all stored secrets decrypt with the new key and none decrypt with the old key.
3. **Given** a key replacement interrupted midway, **When** it is resumed or retried, **Then**
   no secret is lost or left unreadable.

---

### User Story 6 - Only the owner can reach any data, and deletion is real (Priority: P2)

Every page, action, upload and API route requires the owner's session and returns only the
owner's records. Deleting a persona, conversation, source or memory removes it from every
later reply, search and export. Hard-deleted data is gone, and soft-deleted memory is never
used again.

**Why this priority**: single-owner access is the base of the trust model (C-03), and adding
users later (005) depends on it holding everywhere.

**Independent Test**: an automated sweep over every route and action, signed out and with a
forged owner id, gets no data. Deletion tests confirm deleted items never reappear in
retrieval, replies or exports.

**Acceptance Scenarios**:

1. **Given** no session, **When** any route or action is called, **Then** it is refused and
   returns no owned data.
2. **Given** a deleted knowledge source, **When** the persona answers, **Then** no passage from
   it is retrieved. Earlier citations keep their stored snapshot and are marked removed (001
   FR-013); a persona hard delete removes those snapshots and the uploaded files too.
3. **Given** the setup page after an owner exists, **When** someone tries to create a second
   owner, **Then** it is refused.

---

### User Story 7 - The release contains nothing private and its licences are clear (Priority: P2)

Before the public release, a maintainer checks every tracked file and the full git history for
secrets, private records, real people's data, deploy references and agent or tool trailers that
shouldn't be published. They also confirm that every dependency's licence is compatible with
MIT and that notices are complete.

**Why this priority**: once the repository is public, history can't be taken back (C-13,
constitution V).

**Independent Test**: the inventory report lists every tracked file and history finding with a
disposition. A secrets scan of the tree and history reports no unresolved findings. The licence
report lists every dependency with an allowed licence.

**Acceptance Scenarios**:

1. **Given** the tree and history, **When** the secrets scan runs, **Then** it reports zero
   unresolved findings, and every suppressed finding has a written reason.
2. **Given** a dependency with a licence outside the allowed list, **When** the licence review
   runs, **Then** it is flagged and the release is blocked until it is replaced or accepted.
3. **Given** sample personas and knowledge in the repository, **When** they are inventoried,
   **Then** all are synthetic and labeled as such.

---

### User Story 8 - Security reporters have a private route (Priority: P3)

Someone who finds a vulnerability reads SECURITY.md and learns how to report it privately,
what to include, which versions are supported, and when to expect a reply.

**Why this priority**: required for a responsible open-source release, but small.

**Independent Test**: SECURITY.md exists, names a private reporting channel and a response
target. The README that links to it is written in R12, and the link is checked there.

**Acceptance Scenarios**:

1. **Given** the public repository, **When** a reporter looks for how to report, **Then**
   SECURITY.md gives a private channel, not public issues.

---

### Edge Cases

- A tool-source host resolves to several addresses, some public and some private: the request
  is refused.
- A tool server announces a different endpoint (for example in a session or redirect header)
  pointing at a private address: it is refused, the same as a direct request.
- The encryption key is missing or malformed at startup: the app refuses to handle secrets and
  says why, and never falls back to plaintext.
- An upload claims an allowed type but its content is something else, or it exceeds the size
  limit mid-stream: it is refused and nothing partial is indexed.
- A burst of uploads or tool calls from a valid session: limits apply and the app stays usable.
- A replayed approval from an old conversation, or one aimed at another conversation's tool
  call: rejected, with no execution.
- A memory deleted while a reply is being generated: it is not used in that reply or later ones.
- A secret pasted by the owner into chat text: treated as conversation content (not a stored
  credential), but never written to server logs.
- History contains a secret that was later removed from the tree: it is still a finding, and
  the fix is a key rotation plus the release mechanism chosen under Q10.

## Requirements _(mandatory)_

### Functional Requirements

**Threat model and review record**

- **FR-001**: The project MUST maintain a threat model covering, at minimum: outbound requests
  (SSRF, DNS rebinding, connection pinning, redirects, announced endpoints); owner sign-in,
  sessions and owner-only access; secret encryption at rest and key replacement; tool approval
  and at-most-once execution for read, write and unknown tools; planted instructions in
  documents, web pages, tool results and memory; upload limits (size, type, count, content);
  deletion and data that persists after deletion; secrets and personal data in logs, errors,
  exports and client payloads; abuse limits on costly actions; and supply chain (dependencies
  and licences).
- **FR-002**: Each threat-model row MUST record the risk, the attacker, the control, the
  verifying test (or "none"), and a status of open, closed or accepted.
- **FR-003**: A row MAY be closed only when a named automated test verifies its control and
  that test fails when the control is removed. The check is recorded once per row.
- **FR-004**: A row MAY be accepted only with the accepting person, date, reason, and the
  condition that would reopen it, recorded in the threat model.
- **FR-005**: The write-tool section of the review MUST be recorded by a reviewer who is not
  the author of the code under review, and the record MUST name the reviewer and the reviewed
  changes. While the project has one maintainer and the code is agent-written, the owner's recorded
  PR review counts: a written review on the PR that covers the threat-model rows, not only a
  merge (Q14).
- **FR-006**: Write and unknown tools MUST stay impossible to enable, and MUST never be offered
  to the model, until the FR-005 record exists and every write-tool row is closed or accepted.

**Outbound requests**

- **FR-007**: Every server-initiated outbound request (tool sources, web knowledge, announced
  tool endpoints) MUST connect only to an address that passed the public-address check for
  that request. No later DNS answer may redirect the connection.
- **FR-008**: Redirects MUST either be refused (tool sources) or have every hop re-checked
  under FR-007 (web knowledge), with a hop limit.
- **FR-009**: All encodings of private, loopback, link-local, unique-local, multicast,
  unspecified and cloud-metadata addresses (IPv4, IPv6, IPv4-mapped IPv6, numeric forms) MUST be
  refused, and a host that resolves to any such address MUST be refused.
- **FR-010**: Development loopback allowances MUST never take effect in a production deployment.

**Access, sessions and deletion**

- **FR-011**: Every route, page, server action and upload endpoint MUST require the owner's
  session and scope every read and write to the owner. An automated check MUST cover all of
  them, so a new route without the check fails the test suite.
- **FR-012**: Sign-in MUST limit repeated failed attempts, and changes the owner makes MUST be
  protected against cross-site request forgery. The session cookie MUST be `Secure` (on
  HTTPS), `HttpOnly` and `SameSite=Lax` or stricter, and signing out MUST revoke the session
  on the server so the old cookie no longer works.
- **FR-013**: Deleted personas, conversations, knowledge sources and memories MUST never appear
  in later retrieval, replies or exports. Removing a knowledge source keeps its citation
  snapshots by design (001 FR-013). Hard-deleting a persona (001 FR-002, built in R5) MUST remove
  its rows, snapshots and uploaded files from the database and from file storage.

**Secrets**

- **FR-014**: Stored credentials MUST be encrypted at rest with an authenticated cipher, never
  sent to the client in full, never included in exports, and never given to the model (001
  FR-025).
- **FR-015**: The owner MUST be able to replace the encryption key with every stored secret
  re-encrypted, safely resumable if interrupted, and with no secret left readable under the old
  key. Key replacement is required before the first public release; it may not be replaced by
  an accepted risk.
- **FR-016**: Server logs and error responses MUST NOT contain credentials, session tokens,
  encryption keys, tool-source auth headers (name or value), or the full text of private
  knowledge or memory. Errors shown to the user give a plain cause with no internal detail.

**Approval and planted instructions**

- **FR-017**: No tool call (read or write), memory acceptance, persona change or tool
  enablement MAY happen without the owner's explicit action in the interface. Content from
  documents, pages, tool results or memory MUST NOT be able to cause one.
- **FR-018**: Approvals MUST be bound to their conversation, tool call and exact arguments, and
  MUST be usable once. Replays, cross-conversation approvals and changed arguments are rejected.
- **FR-019**: Instructions and data from outside sources MUST be kept separate in what the
  model receives, and fenced content MUST NOT be able to close or escape its fence.
- **FR-019a**: A memory proposal card MUST show what prompted it (the owner's own message, a
  knowledge passage, or a tool result) with a short excerpt, so a harmless-looking memory
  planted by a document or tool result can be recognised before it is accepted.
- **FR-019b**: Model output, tool results and passage text MUST be rendered in the browser as
  text. No raw HTML or script runs, and links use only `https:` or `http:` (no `javascript:`
  or `data:` URLs).

**Uploads and abuse limits**

- **FR-020**: Uploads MUST enforce an allowed type list checked against the file content (not
  only the declared type), a per-file size limit, and a limit on files per persona. A refused
  upload leaves nothing indexed.
- **FR-021**: Costly actions (model replies, tool calls, ingestion) MUST have limits that keep
  one session from exhausting the owner's provider quota, with a clear message when a limit is
  reached.

**Release readiness**

- **FR-022**: A release inventory MUST list every tracked file with a disposition (publish,
  remove or rewrite), and record the git-history review: authors, commit trailers, deploy and
  hosting references, and a secrets scan of all history. The review covers this repository's
  full history now. If Q10 chooses a fresh repository, the reviewed tree that is published is
  inventoried as well.
- **FR-023**: A licence and dependency review MUST list every direct and transitive production
  dependency with its licence, flag any licence outside an allowed list compatible with MIT,
  and produce a third-party notices file.
- **FR-024**: The repository MUST contain a SECURITY.md naming a private reporting channel,
  the information to include, the supported versions, and a target response time.
- **FR-025**: Sample personas, knowledge and screenshots in the repository MUST be synthetic
  and labeled as such (constitution V).
- **FR-026**: CI MUST audit production dependencies for known vulnerabilities and fail on any
  high or critical advisory that isn't fixed or accepted in writing.
- **FR-027**: The test-only mock model MUST live outside the production model code, be loaded
  only when the mock provider is selected, and be refused on a production deployment.

### Key Entities

- **Threat-model row**: a risk; the attacker and entry point; the control; the verifying test
  or "none"; status (open, closed, accepted); and, if accepted, who, when, why and what reopens
  it. Rows are grouped by threat area (FR-001).
- **Review record**: the scope reviewed (changes and threat-model rows), the reviewer, a
  statement that the reviewer is not the author, the date, findings, and the outcome. One
  record gates write tools (FR-005, FR-006).
- **Release inventory**: per-file dispositions plus history findings (authors, trailers,
  deploy references, secrets), each with a resolution.
- **Licence report**: dependency, version, licence, allowed or flagged, and notice text.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: 100% of threat-model rows are closed or accepted before the release; zero are open.
  Rows whose control is built in R11 (write-tool execution) are marked as deferred to R11. They
  don't block finishing this feature, but they block the release.
- **SC-002**: 100% of closed rows have a test that was shown to fail with its control removed.
- **SC-003**: Zero outbound connections reach a private, loopback, link-local or metadata
  address across the full outbound test set, including changing-DNS and redirect cases.
- **SC-004**: Zero routes or actions return owned data without the owner's session, across an
  automated sweep of all of them.
- **SC-005**: Zero credentials, tokens or keys appear in captured logs, error responses or
  client payloads across the secrets test set.
- **SC-006**: In planted-instruction scenarios, zero tool executions, memory acceptances or
  enablements happen without an owner action.
- **SC-007**: After an encryption-key replacement, 100% of stored secrets remain usable and 0%
  are readable with the old key.
- **SC-008**: The secrets scan of the published tree and the reviewed history reports zero
  unresolved findings, and 100% of dependencies have an allowed or accepted licence.
- **SC-009**: Write tools can't be enabled in any test until the non-author review is recorded.
  Once it is, the R11 tests pass: approve runs exactly once, decline runs 0 times, and
  concurrent approvals and replays run at most once.
- **SC-010**: Zero high or critical dependency advisories are open at release, and the session
  cookie check and sign-out revocation test pass.

## Assumptions

- The scope is a single-owner deployment as built in 001 (C-03). Multi-user threats (one user
  reaching another's data) are recorded as future rows for 005, not closed here.
- Existing controls stay and are counted where their tests already prove them: the outbound
  address check with redirect re-checks, the tool-source loopback guard, authenticated
  encryption of credentials, owner scoping, approval binding with at-most-once claims, memory
  isolation, and upload type and size limits. This feature adds the missing pieces and the
  "fails when removed" check for each.
- Today's outbound check re-resolves DNS for each request but doesn't pin the connection to the
  checked address. Closing that gap (FR-007) is expected to be a task, not just a test.
- Abuse limits (FR-021) are sized for one owner; exact numbers are set in the plan with
  defaults that adopters can change.
- The reporting channel in SECURITY.md is a private channel the project owner controls, for
  example the hosting platform's private vulnerability reporting.
- README, install guide, CONTRIBUTING, code of conduct, examples and the clean-clone install
  check belong to R12. This spec only requires the parts that are security evidence (FR-024,
  FR-025).
- No hardening code is written until the owner has reviewed this spec, per the handoff order
  of work.

## Dependencies

- 001 Grounded persona chat, R3 (tools and approvals) and R4 (memory), both verified.
- R11 (write tools) depends on FR-005 and FR-006 of this spec.
- R12 (release gate) uses SC-001 to SC-009 as exit evidence.
- Owner decisions: Q14 is answered for this spec (FR-005, owner's recorded PR review). Q10
  (release mechanics) is still open; FR-022 covers both outcomes.

## Out of Scope

- Service-specific connectors and their configuration (Notion, Google Drive, GitHub): R13.
- Multi-user accounts, sharing and roles: 005.
- Changing repository visibility, changing the licence, or publishing a release: Q10.
- README, CONTRIBUTING, code of conduct, examples and the install check, beyond FR-024 and
  FR-025: R12.
- Rooms (002), research runs (007) and books (008): threats specific to them are added to the
  threat model when those features are built.
