# Feature Specification: Persona Skills with Sandboxed Execution

**Feature Branch**: `013-persona-skills`

**Created**: 2026-11-21

**Status**: Draft

**Input**: User description: "013 Persona skills with sandboxed execution. Owners install skills in the open Agent Skills format (agentskills.io: a folder with SKILL.md plus optional scripts, references, and assets), attach them to personas, and load them with progressive disclosure (discovery, activation, execution). Skills with scripts run in a hosted, isolated sandbox started from the web app, so the user needs no computer of their own. Persona Studio drives the run (Q22 Option A, recommended); the sandbox only executes commands. Guardrails: approval card on the first code run of a skill (C-11), no network unless allowed (Q20), no secrets in the sandbox, short timeouts, sandbox destroyed after each run. Failed runs can produce a draft GitHub issue filed only behind an approval card, routed to the skill's repository or this project by fault. Output files may use the 011 Artifacts reserved skill_run origin, entering only through proposal tools or Save to Artifacts (Q19 remains an owner decision). Test skills: AnimSpec first, then xlsx and docx from github.com/anthropics/skills at e4bb5d96, with a license check before bundling. Out of scope: a public marketplace, sharing (005), long-lived sandboxes, in-browser WASM. Governed by C-02, C-06, C-11, C-13; Q14 for approval, memory, and tool or code execution."

## Context

Personas today follow instructions in their soul, knowledge files, and live tools. They have no portable, version-pinned way to take on a specialized method — a folder of instructions and, optionally, real scripts — that already works in other Agent Skills-compatible clients.

Skills (013) add that capability inside the web app:

- **An open format, used unchanged:** a skill is a directory with a required `SKILL.md` (YAML frontmatter `name` and `description`, plus Markdown instructions) and optional `scripts/`, `references/`, and `assets/`, per the Agent Skills specification (https://agentskills.io/specification, checked 2026-11-21).
- **Progressive disclosure:** the persona always sees each enabled skill's name and description (discovery); it loads the full `SKILL.md` only when a task matches (activation); it runs bundled scripts or reads referenced files only when the instructions require it (execution).
- **Real script execution from the browser:** a hosted, isolated sandbox runs the skill's commands. The user needs no desktop app, local CLI, or computer of their own.
- **Studio drives the run (recommended):** the persona's own model loop stays in Persona Studio. The sandbox only executes commands and returns output and files, so approvals, citations, memory, cost limits, and the audit trail stay in one place, and no model key enters the sandbox.
- **User-approved lasting change (C-02, C-11):** installing a skill shows the full skill text on an approval card. The first code run of a pinned skill version also waits behind an approval card. Draft GitHub issues for failed runs are never filed automatically.
- **Tight isolation:** no secrets or credentials are passed into the sandbox; the sandbox is destroyed after each run; network access is off unless the owner allows it.

This is the product differentiator against clients that treat skills as instructions only, or that need a local computer to run scripts.

## Clarifications

### Decisions Carried from Roadmap and Constitution (2026-11-21)

- **Q: Must skills conform to the Agent Skills specification?** → **Yes.** Folder layout, required `name` and `description` frontmatter (and the optional `license`, `compatibility`, `metadata`, and experimental `allowed-tools` fields), and the three loading stages (discovery, activation, execution) are in scope, so a skill written for another compatible client runs unchanged. Verified against https://agentskills.io/specification on 2026-11-21. The experimental `allowed-tools` field MUST NOT bypass C-11 approval cards.
- **Q: Where do scripts run?** → **In a hosted, isolated sandbox started from the web app.** Long-lived or always-on sandboxes, and in-browser WASM (Pyodide, WebContainers), are out of scope for v1.
- **Q: Who approves install and code execution?** → **The owner, per skill, on an approval card** (C-02, C-11). The install card shows the full skill text. The first code run of a skill (for that pinned version) waits behind a card. Code-execution and approval-path changes need the owner's recorded GitHub review (Q14).
- **Q: May secrets enter the sandbox?** → **No.** Model keys, OAuth tokens, encryption keys, deployment credentials, and tool-source secrets stay on the server and are never copied into the sandbox environment or filesystem.
- **Q: What happens after a run?** → **The sandbox is destroyed.** Output (stdout, stderr, and produced files) is collected first. A short per-run timeout applies.
- **Q: What happens when a run fails?** → **A draft GitHub issue may be prepared** (reproduction, run id, sandbox and runtime versions, the failing step's output) and filed only behind the owner's approval card, never automatically. It goes to the skill's home repository for a skill defect, or to this project for a sandbox or runner defect; the owner chooses when the cause is unclear.
- **Q: Which skills are used to test the sandbox?** → **Real skills from real GitHub repositories**, in this order: (1) AnimSpec (`npm` package `animspec`, public docs at https://tosin2013.github.io/animspec/) as the first dogfood skill — Node 22, a native canvas module, model-written JSON validated against a schema, frame files out, and a byte-identical hash check within the same processor type; (2) `xlsx` from https://github.com/anthropics/skills at commit `e4bb5d96` — Python (`openpyxl`, `pandas`) plus a LibreOffice headless recalculation; (3) `docx` from the same repository and commit — Node (`docx` / docx-js), pandoc, and Python helpers, runnable with the network off. Check each third-party skill's license before bundling any of it; testing against a clone does not redistribute it. (README at that commit states Apache-2.0 for those document skills; re-confirm at implementation time.)
- **Q: Are sharing and a marketplace in scope?** → **No.** Sharing skills with other users belongs to 005. A public skill marketplace is out of scope.
- **Q: How are examples kept public-safe?** → **All fixtures, tests, and documentation examples must be synthetic and generic** (C-13). No private brand records, deployment URLs, credentials, agent-coordination configuration, or registry content.

### Genuine Open Questions Needing Owner Confirmation

1. **Sandbox provider (roadmap Q18)** — [NEEDS CLARIFICATION: Which hosted sandbox provider should 013 use in v1?]
   - _Recommended default:_ **Vercel Sandbox** (`@vercel/sandbox`), because Persona Studio already deploys there (one account, one bill, no cross-cloud calls). Use `networkPolicy: "deny-all"` by default, `persistent: false`, a short session timeout (the product default is 5 minutes unless the owner raises a per-run cap), and `sandbox.stop()` after collecting output. Railway was compared (2026-11-21) and costs more for this short-lived, memory-heavy workload.

2. **Output files and 011 Artifacts (roadmap Q19)** — [NEEDS CLARIFICATION: Are files a skill script produces stored as 011 artifacts, or only returned into the chat?]
   - _Recommended default:_ **Always return output files into the chat** (downloadable, with size and type checks). **Persist them as 011 artifacts only** when the owner approves a `propose_artifact` card or clicks "Save to Artifacts", using 011's reserved `origin = 'skill_run'` and nullable `skill_run_id`, `skill_name`, and `skill_version`. Do not auto-capture every sandbox file. 013 may depend on 011's reserved hook if this default is accepted; it must still work if the owner chooses chat-only (leave the reserved columns unused).

3. **Network access in v1 (roadmap Q20)** — [NEEDS CLARIFICATION: May a skill script have network access in v1 at all?]
   - _Recommended default:_ **No network unless the skill declares it and the owner allows it.** Default policy is deny-all (including DNS). At install or first code run, if the skill's `compatibility` (or an explicit install-time declaration) names required hosts, the approval card lists them and the owner may allow that exact allow-list for this pinned version. Undeclared egress is never granted.

4. **Calling the persona's tools from a skill run (roadmap Q21)** — [NEEDS CLARIFICATION: May a running skill call the persona's existing tools (search, Drive, and so on), or only return output for the persona to use afterwards?]
   - _Recommended default:_ **Not in v1.** The sandbox cannot invoke the persona's MCP or built-in tools. The skill returns output and files; the persona may then call tools in the ordinary Studio loop, behind the usual cards.

5. **Who drives a skill run (roadmap Q22)** — [NEEDS CLARIFICATION: Should Persona Studio drive the run, or may a coding-agent harness run inside the sandbox?]
   - _Recommended default:_ **Option A.** Persona Studio's own model loop (AI SDK tools) stays in the app. The sandbox only executes commands and returns output and files. Approvals (C-11), citations, memory, cost limits, and the audit trail stay in one place, and no model key enters the sandbox. A harness backend (for example opencode) is deferred. If it is added later, every tool call it would make MUST surface as an approval card in the app and MUST use only the owner's scoped, revocable key — never a platform key placed in the sandbox.

6. **How draft GitHub issues are filed** — [NEEDS CLARIFICATION: Which connected account or tool files the draft issue?]
   - _Recommended default:_ A **connected GitHub MCP tool source** recognized by its issue-create tool names (Q12; never a hard-coded URL), with that write tool set to Needs approval. Persona Studio prepares the exact title and body, shows them on the approval card, and calls the create-issue tool once. A GitHub token is never placed in the sandbox. If no eligible GitHub write source is connected, the UI explains how to connect one and does not fail silently.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Install a skill, review it, pin a version, and enable it per persona (Priority: P1)

The owner imports a skill from a GitHub URL (optionally at a commit, tag, or default branch) or a ZIP upload. They review the full `SKILL.md` (and a file listing) on an approval card, see the detected license, and approve or decline. On approval, the skill is stored as a pinned version and can be switched on or off for each persona.

**Why this priority**: Nothing else works until a skill is safely installed and attached.

**Independent Test**: Import a synthetic valid skill from a fixture ZIP and from a public GitHub URL at a known commit; decline one proposal and confirm nothing is stored; approve another; enable it for persona A only; confirm persona B does not see it.

**Acceptance Scenarios**:

1. **Given** a ZIP or GitHub URL that contains a valid Agent Skills directory (`SKILL.md` with legal `name` and `description` frontmatter), **When** the owner starts an install, **Then** they see an approval card with the full skill text, file listing, declared license (or "license not declared"), source, and pin (commit SHA or content hash), and no skill is stored until they approve.
2. **Given** a pending install card, **When** the owner declines it, **Then** nothing is stored; **When** they approve it, **Then** one pinned skill version is stored and survives reload.
3. **Given** an installed skill, **When** the owner enables it for one persona and leaves it off for another, **Then** only the enabled persona receives it in discovery.
4. **Given** an invalid skill (missing `SKILL.md`, illegal `name`, `name` not matching the directory, or a zip path that escapes the skill root), **When** the owner tries to import it, **Then** the import is refused with a clear validation error and nothing is stored.
5. **Given** a third-party skill, **When** the install card is shown, **Then** the detected license is visible, and the product does not bundle or redistribute the skill into the public repo as part of the install.

---

### User Story 2 - Discover and activate skills with progressive disclosure (Priority: P1)

In chat, a persona whose skills are enabled sees a short catalog of each skill's name and description. When a request matches, the persona loads the full `SKILL.md` into context and follows the instructions. Instruction-only skills (no scripts) complete without starting a sandbox.

**Why this priority**: This is how any compatible skill, including ones without scripts, delivers value, and it is required by the Agent Skills specification.

**Independent Test**: Enable an instruction-only synthetic skill; ask a matching question; confirm the catalog was present from the start, the full instructions loaded only on activation, and no sandbox was started.

**Acceptance Scenarios**:

1. **Given** a persona with two enabled skills, **When** a chat turn starts, **Then** the model is given only each skill's `name` and `description` (discovery), not the full bodies.
2. **Given** a user request that matches a skill's description, **When** the persona activates that skill, **Then** the full `SKILL.md` body is loaded, and referenced `references/` or `assets/` files are loaded only when the instructions require them.
3. **Given** an instruction-only skill (no `scripts/` and no command execution), **When** the persona completes the task, **Then** no sandbox is created.
4. **Given** a skill the owner has switched off for that persona, **When** a matching request arrives, **Then** the persona does not see or activate that skill.

---

### User Story 3 - Run skill scripts in a hosted sandbox from the browser (Priority: P1)

When the activated skill's instructions call for a bundled script or a command, Persona Studio starts a fresh hosted sandbox, copies in the pinned skill folder and any approved inputs, and runs the command there. The first code run of that pinned skill version waits behind an approval card. Output and files come back into the chat, the sandbox is destroyed, and no secrets entered the sandbox.

**Why this priority**: Hosted script execution from the browser, with approvals, is the core differentiator.

**Independent Test**: Enable a synthetic skill with a script; decline the first-code-run card and confirm no sandbox ran; approve it; confirm the command's output and a produced file appear in the chat; confirm a subsequent run of the same pinned version does not require a new first-run card; confirm the sandbox is gone afterwards.

**Acceptance Scenarios**:

1. **Given** a persona activates a skill that needs a script, **When** this pinned version has never had a code run approved, **Then** an approval card names the persona, the skill, the pinned version, the command, the network policy, and the timeout, and no sandbox starts until the owner approves.
2. **Given** the owner declines the first-code-run card, **When** the turn continues, **Then** no sandbox is created and no files are written.
3. **Given** the owner approves the first code run, **When** the command finishes, **Then** stdout/stderr and produced files return to the chat, the sandbox is stopped and destroyed, and a subsequent run of the same pinned version may execute without repeating the first-run card (later runs still obey timeouts, network policy, and size limits).
4. **Given** a running sandbox, **When** the timeout is reached or the owner stops the run, **Then** the command is halted, the sandbox is destroyed, and the run is recorded as failed or stopped with a reason.
5. **Given** any skill run, **When** the sandbox environment is inspected (by test), **Then** it contains no model keys, OAuth tokens, encryption keys, deployment credentials, or tool-source secrets, and (unless the owner allowed a declared network allow-list) it has no outbound network access.

---

### User Story 4 - Draft a GitHub issue for a failed run, filed only behind an approval card (Priority: P2)

When a skill run fails, the owner can ask to file a draft issue with reproduction details, the run id, sandbox and runtime versions, and the failing step's output. The draft is shown on an approval card and is filed only if the owner approves, to the skill's home repository (skill defect) or this project's repository (sandbox or runner defect), or to the destination the owner picks when the cause is unclear.

**Why this priority**: Turns failed dogfood runs into actionable reports without automatic filing or leaking secrets.

**Independent Test**: Fail a synthetic skill run; start "File a draft issue"; confirm the previewed body has no secrets; decline once (nothing is filed); approve once against a fake GitHub MCP and confirm exactly one create-issue call.

**Acceptance Scenarios**:

1. **Given** a failed skill run, **When** the owner chooses to file a draft issue, **Then** they see a preview of the title, destination repository, and body (reproduction, run id, sandbox image and architecture, runtime versions, failing step output) with secrets and raw credentials stripped.
2. **Given** the likely fault is in the skill, **When** the preview is shown, **Then** the default destination is the skill's home repository when it is known; if the fault looks like the sandbox or runner, the default is this project; if it is unclear, the owner must choose.
3. **Given** the owner declines the card, **When** the action completes, **Then** no issue is created; **When** they approve, **Then** exactly one issue is created and its URL is shown.
4. **Given** no eligible GitHub write tool source is connected, or it is off or drifted, **When** the owner tries to file, **Then** they are told what to connect or enable, and nothing is sent.

---

### User Story 5 - Return run files to the chat and optionally save them as artifacts (Priority: P2)

Files a skill run produces appear in the chat and can be downloaded. If the owner accepts the Q19 recommended default, they can also save those files as 011 artifacts through an approval card or "Save to Artifacts", tagged with `origin = skill_run` and the run's skill id, name, and version. Files are never auto-captured as artifacts.

**Why this priority**: Completes the output path and exercises 011's reserved hook without forcing a hard dependency until Q19 is decided.

**Independent Test**: Run a synthetic skill that writes a file; download it from the chat; if artifact saving is enabled, save it once and confirm `origin = skill_run` and the skill metadata; confirm a second automatic pass does not create a duplicate without an explicit save.

**Acceptance Scenarios**:

1. **Given** a successful run that wrote files, **When** the turn completes, **Then** each file is listed in the chat with a safe name, type, size, and download link, within upload size limits.
2. **Given** the owner clicks "Save to Artifacts" (or approves a proposal) on a run file, **When** the save completes, **Then** an 011 artifact is created with `origin = 'skill_run'` and the run's `skill_run_id`, `skill_name`, and `skill_version`, and the file is not saved again unless the owner asks.
3. **Given** the owner has chosen chat-only for Q19, **When** a run produces files, **Then** they still appear in the chat and no `skill_run` artifact is created automatically.

---

## Edge Cases

- **Skill text as prompt injection (supply chain):** a planted instruction in `SKILL.md` or a reference file must not bypass approval cards, raise limits, request secrets, or auto-file issues. Install and first-code-run cards show the full text the persona will obey.
- **Zip and GitHub path safety:** archive entries or repo paths that escape the skill root (`..`, absolute paths, symlinks outside the root) are rejected.
- **Oversized skills or outputs:** imports and run outputs obey size and file-count caps; excess is refused cleanly.
- **Version change:** enabling a newly pinned version requires a new first-code-run approval; the previous version's approval does not carry over.
- **Concurrent runs:** two clicks on Approve for the same install, first-code-run, or issue draft create at most one stored version, one sandbox run, or one issue.
- **Processor-type hash checks (AnimSpec):** frame-hash comparisons are recorded against the sandbox image and architecture; a mismatch across processor types is not treated as a product defect.
- **License unknown or incompatible:** the install card says so; the owner can still decline. The public repo must not vend third-party skill files that the license forbids redistributing.
- **Sandbox provider outage or creation failure:** the run is marked failed with a sanitized reason; no partial secret-bearing environment is left running.
- **Owner or persona deletion:** all skill blobs, run outputs, and pending files for that owner or persona are queued in `pending_file_deletions` and drained (009 D3).

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001 (Agent Skills conformance):** Installed skills MUST validate against the Agent Skills specification: a directory whose `SKILL.md` has required `name` (1–64 chars, lowercase alphanumeric and hyphens, no leading, trailing, or consecutive hyphens, matching the parent directory) and `description` (1–1024 chars, non-empty), optional `license`, `compatibility` (≤ 500 chars), `metadata` (string-to-string map), and experimental `allowed-tools` (space-separated string). Optional `scripts/`, `references/`, and `assets/` MUST be accepted. A skill written for another compatible client MUST run unchanged at the format level.
- **FR-002 (Progressive disclosure):** Discovery MUST expose only `name` and `description` for enabled skills. Activation MUST load the full `SKILL.md` body on demand. Execution MUST load referenced files or run bundled scripts only when the instructions require them.
- **FR-003 (Install from GitHub or ZIP):** The owner MUST be able to import from a GitHub URL (with an optional commit, tag, or default branch, pinned to a content hash) or a ZIP upload, after validation and an approval card that shows the full skill text.
- **FR-004 (Per-persona enablement and version pin):** The owner MUST be able to switch a pinned skill version on or off per persona. Disabled skills MUST be invisible to that persona.
- **FR-005 (First code-run approval — C-11):** The first code execution of a pinned skill version MUST wait behind an approval card naming the persona, skill, version, command, network policy, and timeout. Declining MUST start no sandbox. A later run of the same pin may skip this first-run card but MUST still obey policy and limits. Approval and code-execution wiring MUST be flagged for Q14 review.
- **FR-006 (Hosted sandbox, no user computer):** Script execution MUST run in a hosted, isolated sandbox started from the web app (provider per Clarification 1). The sandbox MUST be created per run, used only to execute approved commands and return output, and destroyed afterwards (`persistent: false` or equivalent).
- **FR-007 (Studio-driven runs — Clarification 5):** Unless the owner rejects the Q22 default, Persona Studio's model loop MUST drive the run; the sandbox MUST NOT host a second model loop or receive a model key.
- **FR-008 (No secrets in the sandbox):** The sandbox environment, filesystem, and command arguments MUST NOT be given model keys, OAuth tokens, encryption keys, deployment credentials, tool-source secrets, or other credentials.
- **FR-009 (Network policy — Clarification 3):** Default egress MUST be denied. If the owner accepts the Q20 default, a declared host allow-list may be granted only after explicit approval for that pinned version.
- **FR-010 (Timeouts and limits):** Each run MUST have a short timeout and resource cap, and MUST count against a per-owner skill-run rate limit. Outputs MUST obey the workspace file-size cap.
- **FR-011 (Output in chat):** Stdout, stderr, and produced files MUST return to the chat. Files MUST use safe names and be downloadable by the owner.
- **FR-012 (011 artifact hook — Clarification 2):** If Q19's recommended default is accepted, run files MAY be saved as 011 artifacts only through `propose_artifact` or "Save to Artifacts", with `origin = 'skill_run'` and `skill_run_id`, `skill_name`, and `skill_version` set. Auto-capture is forbidden. If Q19 is chat-only, 013 MUST still function without writing those fields.
- **FR-013 (Failed-run issue drafts — Clarification 6):** A draft GitHub issue for a failed run MUST be filed only after an approval card, at most once, with secrets stripped, routed as specified in US4, using a connected GitHub write tool source recognized by tool names (Q12).
- **FR-014 (Experimental allowed-tools):** The `allowed-tools` frontmatter field MUST NOT auto-approve MCP tools, sandbox network, or code execution, and MUST NOT weaken C-11.
- **FR-015 (Owner scoping):** Every skill, version, enablement, run, output, proposal, and issue draft MUST belong to one `owner_id` (C-03) and every access MUST verify the owner session.
- **FR-016 (Real deletion):** Deleting a skill, a run's files, a persona, or the owner MUST remove or queue all associated Blob objects via `pending_file_deletions` (009 D3).
- **FR-017 (Test skills):** Automated and live checks MUST cover AnimSpec (hash pass/fail within the same processor type), then `xlsx` and `docx` from `github.com/anthropics/skills` at `e4bb5d96`, after a recorded license check. Fixtures in this repo MUST be synthetic (C-13); third-party skills are pulled at test time, not vendored unless the license clearly allows it.
- **FR-018 (Public/private boundary — C-13):** Documentation, tests, and fixtures MUST be synthetic and generic: no private brand records, deployment URLs, credentials, agent-coordination configuration, or registry content.
- **FR-019 (Accessibility):** Install cards, skill lists, run output, and issue-draft dialogs MUST meet WCAG 2.2 AA (keyboard, visible focus, polite live regions, no information by color alone).
- **FR-020 (Threat model):** New threat rows covering prompt injection from skill text, supply-chain risk, secret leakage, network escape, unsandboxed execution, and unapproved issue filing MUST be added to `specs/009-security-hardening/threat-model.md` with removal checks.

### Key Entities

- **Skill:** An owner-installed Agent Skills package, identified by `name`, source (GitHub URL or ZIP), and license metadata.
- **Skill Version:** An immutable pinned snapshot (content hash, optional git SHA, stored folder archive, `SKILL.md` text).
- **Persona Skill Enablement:** The on/off state and approved pin for one persona, plus first-code-run approval and optional network allow-list.
- **Skill Run:** One sandbox execution: skill version, command, network policy, timeout, status, sandbox image and architecture, exit code, logs, and timestamps.
- **Skill Run Output:** A file produced by a run, stored for chat download and, if Q19 allows, optionally saved as an 011 artifact with `origin = skill_run`.
- **Skill Install / Code-Run / Issue Proposal:** A pending owner decision bound to exact content (and hash) that writes nothing lasting until approved.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001 (Format compatibility):** A valid skill that follows the Agent Skills specification (checked 2026-11-21) can be installed, discovered, activated, and, if it has scripts, executed without format changes.
- **SC-002 (Zero unapproved lasting change):** 100% of installs, first code runs, artifact saves, and issue filings require an explicit owner approval; concurrent or repeated approvals produce at most one of each.
- **SC-003 (Isolation):** 100% of sandbox runs in tests start with deny-all network unless an approved allow-list is present, contain no secrets in the environment, and are stopped afterwards.
- **SC-004 (AnimSpec dogfood):** The same AnimSpec document, signal, and seed in the same sandbox image and architecture produce matching frame hashes (pass); a deliberate change fails the check.
- **SC-005 (xlsx and docx dogfood):** After a recorded license check, `xlsx` at `e4bb5d96` can produce a workbook and a headless LibreOffice recalc error count, and `docx` at the same commit can produce a document with the network denied.
- **SC-006 (Trust-boundary and accessibility verification):** Automated tests verify owner isolation, approval gating, hash binding, path safety, output size limits, real file deletion, and zero critical accessibility violations on new Skills screens.

## Assumptions

- Persona Studio remains single-owner per deployment in Phase 1 (`owner_id` on every table, C-03).
- Specs 001 (chat, tools, approvals), 009 (deletion queue, threat model), and 010 (OAuth tool sources) are on `main`. 011 Artifacts is specced (#165, roadmap 1.26.1) with a reserved `skill_run` origin; 011 implementation may land in parallel.
- On Vercel, Sandbox credentials are deployment-level (OIDC or project credentials) and never injected into the sandbox. Self-hosting documents any extra provider credential as a deployment secret, not a user-facing key.
- `@vercel/sandbox` (or the chosen provider SDK) is a new dependency and needs the owner's install approval before it is added to `package.json`.
- Instruction-only skills need no sandbox provider to be useful; script execution is unavailable until the provider is configured.

## Out of Scope

- A public skill marketplace; sharing skills with other users (005).
- Long-lived or always-on sandboxes; resuming a previous sandbox filesystem as a feature.
- In-browser WASM runtimes (Pyodide, WebContainers) as a v1 execution backend.
- A coding-agent harness inside the sandbox (deferred; see Clarification 5).
- Letting a skill script call the persona's tools in v1 (see Clarification 4).
