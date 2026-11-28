# Feature Specification: Landing demo

**Feature Branch**: `spec/016-landing-demo`
**Created**: 2026-11-25
**Status**: Draft
**Input**: Roadmap R12 "landing demo" (owner, 2026-11-07; Q15) and GitHub #188, part 2. Owner decision on 2026-11-25: show the product in the landing hero now (#219), and specify the demo separately, because its no-signup sandbox is a new surface open to anyone.

## Context

The public landing page now shows a screenshot of a cited answer (#219). A visitor still can't see the product move or try it without an account. R12 calls for:

- a short looping video;
- a no-signup "Try it" sandbox with one synthetic persona;
- a Deploy call to action.

Rooms (002) and room runs (003) have shipped since the roadmap described the video's "coming soon: group rooms" segment, so that segment can now show the real feature.

## Clarifications

### Session 2026-11-25

- Q: Which public, read-only tool server does the sandbox's docs-guide persona use? → A: Microsoft Learn's MCP server (read-only docs search and fetch, no account). The persona is a guide to Microsoft documentation. No backup server: if it is unavailable, the lookup fails gracefully.
- Q: What limits does the sandbox have? → A: per visitor, 20 messages and 5 tool lookups an hour; for the whole sandbox, 500 messages and 100 tool lookups a day. Past the per-visitor limit: "try again later"; past the total: "the demo is busy, try again later". The owner can change each limit with an environment variable.
- Q: How does the sandbox recognise a visitor for the per-visitor limits? → A: a hash of the visitor's IP address with a secret salt that changes each day. The raw IP is never stored, and no cookie is needed.
- Q: How does the owner switch the sandbox on and off, and what is the default? → A: a switch in Settings, stored in the database and effective immediately. It is off by default, so a new deployment exposes no public surface until the owner turns it on.
- Q: Where does the sandbox open? → A: on its own public page, `/try`, linked from the landing page's Try it entry. When the sandbox is off, `/try` shows a short "the demo isn't available" page with a link back.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - See the product work in under a minute (Priority: P1)

A visitor on the landing page watches a short silent video. In it, a synthetic persona answers with a citation, and the cited passage opens highlighted. The persona then honestly declines a question its sources don't cover. Next, a tool call shows an approval card, and a stated preference produces a memory proposal. Finally, a room of three synthetic personas discusses a topic in turns and ends with an outcome.

**Why this priority**: it shows the product's main promises (grounding, approval, memory, rooms) to every visitor, at no running cost and with no new attack surface.

**Independent Test**: open the landing page signed out. The video plays muted and loops, and it can be paused. Each of the six moments appears in order, labelled. Nothing in it names a real person or account.

**Acceptance Scenarios**:

1. **Given** a signed-out visitor on the landing page, **When** the page loads, **Then** the video plays muted and looping. It has a visible pause control and a text description of what it shows.
2. **Given** a visitor who prefers reduced motion, **When** the page loads, **Then** the video does not play by itself, and a poster image and a play control are shown.
3. **Given** the video, **When** it is watched end to end, **Then** it shows, in order:
   - a cited answer;
   - the highlighted source passage;
   - an honest "my sources don't cover this";
   - an approval card for a tool call;
   - a memory proposal;
   - a room discussion ending in an outcome.

   It lasts 30–45 seconds.

---

### User Story 2 - Try a persona without signing up (Priority: P1)

A visitor presses **Try it** and chats with one preloaded synthetic persona, a docs guide. The persona answers from its own documents, with citations the visitor can open. Suggested questions help the visitor start. One question leads the persona to look something up with a public, read-only tool. The visitor sees the approval card and decides. Nothing the visitor does is kept after the visit.

**Why this priority**: trying the product is the strongest proof. It is also the riskier story: an unauthenticated surface that costs money if abused. It ships with the limits in FR-008 to FR-014.

**Independent Test**: signed out, open the sandbox. Ask a suggested question and get a cited answer, then open the citation. Ask the tool question, approve the card and see the cited tool result. Reload: the conversation is gone. Check that no owner data is visible or reachable.

**Acceptance Scenarios**:

1. **Given** a signed-out visitor, **When** they open the sandbox, **Then** they see the synthetic persona and three or four suggested questions, with a clear label that this is a demo with synthetic content.
2. **Given** a suggested question, **When** the visitor asks it, **Then** the persona answers with at least one citation, and opening it shows the source passage highlighted.
3. **Given** a question the persona's documents don't cover, **When** asked, **Then** the persona says its sources don't cover it, and invents nothing.
4. **Given** the tool question, **When** the persona wants to use its tool, **Then** an approval card names the tool and its arguments. Approving runs it and shows a cited result. Declining runs nothing.
5. **Given** a visitor who chatted, **When** they reload or come back later, **Then** the conversation is gone and nothing they wrote was stored.
6. **Given** a visitor sending many messages quickly, **When** they pass the demo's limit, **Then** they see a plain message to try again later, and no more replies are produced.

---

### User Story 3 - Deploy your own (Priority: P2)

After the demo, a visitor who wants their own studio sees a **Deploy with Vercel** call to action with a one-line explanation of what they'll need: a Vercel account and a model provider key.

**Why this priority**: it turns interest into installs. It depends on the public repository (R12), so it waits for the release.

**Independent Test**: with the repository's public address set, the call to action appears after the demo and opens the deploy flow for the public repository. With no public address set, it doesn't appear at all.

**Acceptance Scenarios**:

1. **Given** the public repository address is not set, **When** the landing page loads, **Then** no Deploy call to action or repository link is shown (as in #215).
2. **Given** the address is set, **When** a visitor finishes the demo section, **Then** a Deploy with Vercel call to action and a short list of what's needed are shown.

---

### Edge Cases

- **Demo tool server unavailable or slow:** the card's result says the lookup failed, the persona says it couldn't check, and the rest of the demo works.
- **Visitor asks the persona to ignore its instructions, reveal its prompt, or act as another persona:** it stays in role and answers only from its documents, as in the studio.
- **Visitor pastes very long text:** it is refused above the same size limit as studio messages.
- **Many visitors at once, or one visitor in a loop:** limits apply per visitor and in total. When the total demo budget for the period is used up, the sandbox shows "the demo is busy, try again later" instead of failing.
- **The owner signs in on the same browser:** the sandbox and the owner's studio stay fully separate. Nothing from the demo appears in the studio, and nothing from the studio appears in the demo.
- **JavaScript disabled or video unsupported:** the poster image and the text description still explain the product.
- **A request that names the demo tool server but targets another host or a write tool:** refused.

## Requirements _(mandatory)_

### Functional Requirements

**Video**

- **FR-001**: The landing page MUST show a 30–45 second, silent, looping demo video covering the six moments in User Story 1. It MUST have a pause control, a poster image, and a text description.
- **FR-002**: The video MUST honour reduced-motion preferences by not autoplaying.
- **FR-003**: Everything shown in the video MUST be synthetic and labelled as an example (constitution V, C-13): personas, documents, names, accounts and addresses.
- **FR-004**: The video MUST be reproducible from the repository (a scripted recording against the mock model), so it can be regenerated when the interface changes.

**Sandbox**

- **FR-005**: A signed-out visitor MUST be able to open the Try it sandbox on its own public page, `/try`, from the landing page's Try it entry, without creating an account or giving any personal data. When the sandbox is off, `/try` MUST show a short "the demo isn't available" page with a link back, and no chat.
- **FR-006**: The sandbox MUST offer exactly one preloaded synthetic persona (a docs guide), with its own synthetic documents and three or four suggested questions.
- **FR-007**: The sandbox persona MUST answer with citations that open the highlighted source passage, and MUST say when its sources don't cover a question (constitution III).
- **FR-008**: The sandbox MUST use a scripted demo model only: no model provider and no token cost (Q15). The test mock model stays out of production (009 P8; plan research R1). Using a real model is out of scope until the owner decides otherwise.
- **FR-009**: The sandbox persona's only tool MUST be a read-only documentation lookup on Microsoft Learn's public MCP server, the one allow-listed demo server. It MUST run only after the visitor approves its card (constitution IV). The sandbox MUST NOT have write tools, other servers, memory writes, schedules, rooms or uploads.
- **FR-010**: The sandbox MUST NOT read, write or reveal any owner data: personas, knowledge, memory, tool credentials, conversations or settings. It MUST hold no secrets.
- **FR-011**: Nothing a visitor does in the sandbox MUST be kept after the visit. No conversation, message or preference is stored server-side beyond what rate limiting needs.
- **FR-012**: Sandbox use MUST be rate-limited, using the 009 fixed-window rate-limit logic with its own counters table: per visitor, 20 messages and 5 tool lookups an hour; in total, 500 messages and 100 tool lookups a day. Each limit MUST be changeable by an environment variable. Past a per-visitor limit, visitors MUST see a plain "try again later" message; past a total limit, "the demo is busy, try again later".
- **FR-013**: The owner MUST be able to switch the sandbox on and off from Settings, without a code change or redeploy; the change MUST take effect on the next request. The sandbox MUST be off by default on a new deployment. When off, the landing page hides the Try it entry, and requests to the sandbox are refused.
- **FR-014**: Messages to the sandbox MUST respect the same size limits and the same injection defences as studio chat.
- **FR-015**: The sandbox MUST meet the accessibility rules of the rest of the app (constitution VIII): keyboard operable, no serious or critical axe violations, usable at 360 px.

**Deploy**

- **FR-016**: A Deploy with Vercel call to action MUST appear after the demo only when the public repository address is configured, with a one-line list of what's needed. When it isn't configured, no repository or deploy link appears (#215).

**Security record**

- **FR-017**: The sandbox MUST get threat-model rows in 009 (an unauthenticated chat surface, outbound tool calls, cost abuse, data isolation), each with a test and a removal check, before it is turned on in production.

### Key Entities

- **Demo persona**: a fixed, synthetic docs-guide persona with its documents, suggested questions and one read-only tool. It ships with the app and isn't editable from the sandbox.
- **Sandbox visit**: one visitor's conversation, held only for that visit and never stored.
- **Demo allowance**: the rate-limit counters per visitor (keyed by a daily-salted IP hash, never the raw IP) and in total. These are the only things the sandbox records.
- **Demo setting**: the owner's on/off switch for the sandbox, in Settings, stored in the database, off by default.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A signed-out visitor sees a cited answer from the sandbox within 30 seconds of arriving on the landing page.
- **SC-002**: 100% of sandbox answers to the suggested questions carry a citation that opens the right passage, and 100% of out-of-scope questions get an honest "not covered" reply.
- **SC-003**: No sandbox request can read or change owner data. This is shown by tests covering every sandbox entry point.
- **SC-004**: The sandbox costs nothing in model tokens: it uses the scripted demo model only, with no provider calls.
- **SC-005**: Past the per-visitor limit (20 messages or 5 lookups an hour) or the total limit (500 messages or 100 lookups a day), 100% of further requests are refused with the matching message until the period resets.
- **SC-006**: The landing page and sandbox have zero serious or critical accessibility violations at desktop and 360 px.
- **SC-007**: The video can be regenerated from the repository with one command, and shows only synthetic content.

## Assumptions

- **Scripted demo model:** the sandbox uses a scripted, production-safe demo model (Q15 default: no token cost; plan R1). Its replies are built from the demo persona's documents, which is honest for a demo as long as it is labelled as such.
- **Demo tool server:** Microsoft Learn's public MCP server (read-only, no account; clarified 2026-11-25). Its endpoint and terms are rechecked when building. There is no backup server.
- **Rooms in the video:** the room segment uses the shipped rooms feature (002 and 003) with three synthetic personas, recorded against the mock model, so it no longer needs a "coming soon" label. A live sandbox room is out of scope for this spec.
- **Deploy:** the Deploy call to action waits for the public repository (R12 release path). Until then it is hidden.
- **Rate limits:** they reuse the 009 fixed-window logic, with a separate counters table that belongs to no owner. The per-visitor key is a hash of the IP address with a secret salt that changes daily (clarified 2026-11-25): the raw IP is never stored or logged, keys can't be linked across days, and no cookie is set. Visitors sharing an IP (an office, a mobile carrier) share a limit; the total limit is unaffected.
- **Tool server host:** the production deployment may call the one demo tool server. It is added to the outbound allow-list for the sandbox only.

## Out of Scope

- a real model in the sandbox (Q15);
- visitor accounts, saving or sharing a sandbox conversation;
- more than one demo persona;
- uploads, memory, schedules or rooms in the sandbox;
- the owner's own personas or data;
- making the repository public or the release itself (R12 owner actions).
