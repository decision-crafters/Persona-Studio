---
description: "Tasks for 013 persona skills with sandboxed execution"
---

# Tasks: Persona Skills with Sandboxed Execution

**Input**: design documents from `specs/013-persona-skills/`:

- `spec.md`, `plan.md`, `research.md` (R1–R9), `data-model.md`;
- `contracts/skill-types.ts`, `contracts/server-actions.md`, `contracts/http-routes.md`, `contracts/sandbox.md`, `contracts/github-tools.md`;
- `quickstart.md` (A1–A8, L1–L5).

**Open decisions before implementation starts**: resolve the 6 `[NEEDS CLARIFICATION]` items in `spec.md` (Q18–Q22 and GitHub issue filing). Tasks below follow the recommended defaults.

**Migration numbering note**: Highest on `main` is `drizzle/0018_room_runs.sql`. Specs **003** (in progress) and **011** (specced) may claim later numbers. Assign `drizzle/00xx_persona_skills.sql` at implementation time.

**File overlaps with 003 and 011**: `lib/server/db/schema.ts`, `drizzle/`, `lib/chat/types.ts`, `lib/server/chat/turn-core.ts`, `lib/server/mcp/policy.ts`, `lib/server/rate-limit.ts`, `lib/server/blob.ts`, `lib/server/repos/personas.ts`, `components/studio-sidebar.tsx`, `tests/integration/route-sweep.test.ts`, and (if Q19 is accepted) `lib/server/artifacts/`.

**Tests**: required (Constitution IX). Write every test task first and see it fail before implementing the code that makes it pass. Threat rows `SK1`–`SK8` close only after removal checks in `specs/009-security-hardening/reviews/removal-checks.md`.

**Q14 review gates**: Tasks and PR slices touching **approvals, memory, tool execution, or code execution** require **Tosin's recorded GitHub review (Q14)** and are marked `**[Q14 review]**` below.

**New dependency**: `@vercel/sandbox` (if Q18 is accepted) requires the **owner's install approval** before T035's production driver is added to `package.json`.

**PR slices**, each with CI green:

| PR  | Contents                                                                                      | Review                                          |
| --- | --------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| PR1 | Setup, schema & migration (`00xx`), validation, repo, Blob helpers, rate limits, fake sandbox | normal                                          |
| PR2 | US1 install (GitHub/ZIP), enablement UI, install approval cards                               | **`[Q14 review]`** (approval)                   |
| PR3 | US2 discovery / `activate_skill` / `read_skill_file` in `turn-core.ts` and `policy.ts`        | **`[Q14 review]`** (tool execution)             |
| PR4 | US3 `run_skill_command`, chosen sandbox driver, first-code-run cards, isolation tests         | **`[Q14 review]`** (code execution)             |
| PR5 | US4 failed-run issue drafts + fake GitHub MCP                                                 | **`[Q14 review]`** (write-tool confirmation)    |
| PR6 | US5 chat downloads + optional 011 `skill_run` save                                            | **`[Q14 review]`** if the proposal path is used |
| PR7 | Threat rows SK1–SK8, A1–A8 / L1–L5, license notes, docs; roadmap restatus is a separate PR    | normal                                          |

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks).
- **[Story]**: `[US1]`–`[US5]` from `spec.md`. Setup, Foundational, and Polish tasks carry no story label.

---

## Phase 1: Setup (PR1)

**Purpose**: Shared types, validation utilities, and dependency documentation.

- [ ] T001 Copy `specs/013-persona-skills/contracts/skill-types.ts` to `lib/skills/types.ts` (PR1)
- [ ] T002 [P] Write `tests/unit/skill-frontmatter.test.ts` covering Agent Skills `name` (1–64, `[a-z0-9-]`, no leading/trailing/consecutive hyphens, must match the parent directory), `description` (1–1024, non-empty), optional `license`, `compatibility` (≤ 500), `metadata` (string-to-string), and rejection of `allowed-tools` as a YAML list (PR1)
- [ ] T003 [P] Implement `lib/server/skills/validate.ts` to pass T002 and to reject zip/git paths that escape the skill root or use outbound symlinks (PR1)
- [ ] T004 [P] Write `tests/unit/skill-archive-safety.test.ts` for path-escape and symlink cases (PR1)
- [ ] T005 [P] Document optional sandbox provider credentials (no new required secret on Vercel OIDC) in `.env.example` and `docs/deploy.md` (PR1)

---

## Phase 2: Foundational (PR1) ⚠️ Blocks every user story

**Purpose**: Schema, migration, Blob helpers, rate limits, repository, and fake sandbox driver.

### Tests first

- [ ] T006 [P] Write `tests/integration/skills-schema.test.ts` (PGlite) verifying every constraint in `specs/013-persona-skills/data-model.md`:
  - `skills.name` CHECK (Agent Skills name rules), `description` CHECK `char_length between 1 and 1024`, unique `(owner_id, name)`;
  - `skill_versions.pin` CHECK `char_length between 7 and 128`, `sha256` 64-char hex, unique `(skill_id, sha256)`;
  - `persona_skills` unique `(persona_id, skill_id)`, CHECK `network_mode = 'deny_all' OR (allowed_hosts IS NOT NULL)`;
  - `skill_proposals` status/kind enums, CHECK `decided_at IS NULL OR status <> 'proposed'`;
  - `skill_runs.timeout_ms` CHECK `timeout_ms >= 1000 AND timeout_ms <= 300000`, `command` CHECK `char_length between 1 and 2000`;
  - `skill_run_outputs.filename` CHECK `char_length between 1 and 200`, `byte_size >= 0`;
  - `skill_issue_exports` CHECK `status <> 'created' OR created_issue_url IS NOT NULL`;
  - `rate_limit_counters_action` accepts `'skill_upload'` and `'skill_run'` (PR1)
- [ ] T007 [P] Write `tests/integration/skills-scoping.test.ts` verifying every method in `lib/server/repos/skills.ts` takes `ownerId` first (SK8) (PR1)

### Implementation

- [ ] T008 Add the enums and tables from `specs/013-persona-skills/data-model.md` plus `'skill_upload'` and `'skill_run'` on `rate_limit_counters_action` to `lib/server/db/schema.ts` (PR1)
- [ ] T009 Generate `drizzle/00xx_persona_skills.sql` at implementation time (after the then-highest migration on `main`, currently `0018_room_runs.sql`; 003 and 011 may land first) and verify T006 passes (PR1)
- [ ] T010 [P] Add `'skill_upload'` and `'skill_run'` to `RateAction` in `lib/server/rate-limit.ts` (PR1)
- [ ] T011 [P] Add skill archive, proposal, run-output, and issue-body Blob path helpers to `lib/server/blob.ts` (PR1)
- [ ] T012 Implement owner-scoped repository functions in `lib/server/repos/skills.ts` so T007 passes (PR1)
- [ ] T013 [P] Implement the fake `SkillSandboxDriver` (`FAKE_SKILL_SANDBOX=1`) in `lib/server/skills/sandbox/fake.ts` matching `contracts/sandbox.md` (records commands, returns fixtures, always "stops") (PR1)
- [ ] T014 Write `tests/unit/skill-sandbox-fake.test.ts` asserting `stop()` runs on success, throw, and timeout, and that host secret names are not in the sandbox env (SK3) (PR1)

**Checkpoint**: Schema, repo, fake driver, and foundational tests pass.

---

## Phase 3: User Story 1 — Install, Pin, and Enable (P1, PR2)

**Goal**: Owner imports a skill from GitHub or ZIP, reviews full text on an approval card, pins a version, and enables it per persona.

**Independent test**: Quickstart A1 and A2.

### Tests first

- [ ] T015 [P] [US1] Write `tests/integration/skill-install.test.ts` covering valid ZIP and GitHub-fixture import, decline vs approve (at-most-once claim), illegal name / missing SKILL.md / path escape, license field captured or marked undeclared, and `skill_upload` rate limit (PR2)
- [ ] T016 [P] [US1] Write `tests/e2e/skills-install.spec.ts` (Playwright + axe) for A1 (PR2)

### Implementation

- [ ] T017 [US1] Implement import and snapshot services in `lib/server/skills/import.ts` and `lib/server/skills/service.ts` (GitHub public fetch pinned to commit + sha256; ZIP from Blob) (PR2)
- [ ] T018 [US1] Implement `POST /api/skills/upload/route.ts` (`ownerOr401`, `skill_upload`, size and type checks) matching `contracts/http-routes.md` (PR2)
- [ ] T019 [US1] **`[Q14 review]`** Add install proposal tools/helpers and `decideSkillProposal` (kind `install`) in `lib/server/skills/propose-tool.ts` and `lib/server/actions/skills.ts` (PR2)
- [ ] T020 [US1] **`[Q14 review]`** Build `components/skills/skill-install-card.tsx` showing full `SKILL.md`, file manifest, license, source, and pin, with Approve / Decline and a polite live region (PR2)
- [ ] T021 [P] [US1] Build `components/skills/skills-list.tsx` and per-persona enablement controls (`setPersonaSkillEnabled`) (PR2)
- [ ] T022 [US1] Add a Skills page or Tools-tab section and a sidebar entry in `components/studio-sidebar.tsx` (`app/(studio)/skills/` or equivalent) (PR2)

**Checkpoint**: US1 is independently testable.

---

## Phase 4: User Story 2 — Discover and Activate (P1, PR3) **`[Q14 review]`**

**Goal**: Enabled personas see name+description at turn start, load full `SKILL.md` on demand, and run instruction-only skills with no sandbox.

**Independent test**: Quickstart A3.

### Tests first

- [ ] T023 [P] [US2] Write `tests/integration/skill-activation.test.ts` proving the turn catalog includes only enabled skills' `name` and `description`, `activate_skill` injects `skill_md_text` for that pin, `read_skill_file` refuses paths outside the snapshot, and a disabled skill is invisible (PR3)
- [ ] T024 [P] [US2] Write `tests/e2e/skills-activate.spec.ts` for A3 (instruction-only, no sandbox) (PR3)

### Implementation

- [ ] T025 [US2] **`[Q14 review]`** Add `activate_skill` and `read_skill_file` AI SDK tools in `lib/server/skills/run-tool.ts` and list them in `CARDLESS_TOOLS` / policy helpers in `lib/server/mcp/policy.ts` (PR3)
- [ ] T026 [US2] **`[Q14 review]`** Add skill catalog + `SkillProposalPartData` (if needed for later stories) to `PersonaDataParts` in `lib/chat/types.ts` (coordinate with 003/011 if those files changed) (PR3)
- [ ] T027 [US2] **`[Q14 review]`** Wire discovery (name+description of enabled skills) and the activation tools into `runPersonaTurn` in `lib/server/chat/turn-core.ts` (PR3)

**Checkpoint**: Instruction-only skills work end to end with no sandbox.

---

## Phase 5: User Story 3 — Sandboxed Script Execution (P1, PR4) **`[Q14 review]`**

**Goal**: Persona Studio drives `run_skill_command`; the first code run of a pin waits behind a card; the sandbox has no secrets, default deny-all network, a timeout, and is destroyed after the run.

**Independent test**: Quickstart A4 and A5.

### Tests first

- [ ] T028 [P] [US3] Write `tests/integration/skill-code-run-approval.test.ts` **`[Q14 review]`** covering first-run card required, decline starts no sandbox, approve claims once, a later run of the same pin skips the first-run card, and a new pin requires a new card (SK5) (PR4)
- [ ] T029 [P] [US3] Write `tests/integration/skill-sandbox-isolation.test.ts` covering deny-all default, no host secrets in env, `stop()` on timeout/failure, and `MAX_SKILL_PROPOSALS_PER_REPLY` (SK3, SK4, SK1) (PR4)
- [ ] T030 [P] [US3] Write `tests/e2e/skills-run.spec.ts` for A4 and A5 (PR4)

### Implementation

- [ ] T031 [US3] After the owner's install approval, add `@vercel/sandbox` (if Q18 is accepted) to `package.json` and `pnpm-lock.yaml`; confirm `pnpm licence:check` and the security audit stay green (PR4)
- [ ] T032 [US3] Implement `HostedSkillSandboxDriver` (or the chosen provider) in `lib/server/skills/sandbox/vercel.ts` matching `contracts/sandbox.md` (`deny-all`, `persistent: false`, `stop()` in `finally`, empty/non-secret env) (PR4)
- [ ] T033 [US3] **`[Q14 review]`** Implement `run_skill_command` in `lib/server/skills/run-tool.ts` (proposal when first code run is unapproved; otherwise start sandbox, one command, collect outputs, always stop) (PR4)
- [ ] T034 [US3] **`[Q14 review]`** Wire `run_skill_command` and first-code-run cards into `turn-core.ts` and `policy.ts`; render `components/skills/skill-code-run-card.tsx` (command, network policy, timeout) (PR4)
- [ ] T035 [US3] Implement `stopSkillRun`, run listing, and log/output persistence in `lib/server/skills/service.ts` and `lib/server/actions/skills.ts` (PR4)
- [ ] T036 [US3] Extend `deletePersonaRow` in `lib/server/repos/personas.ts` to queue skill archive, proposal, log, issue-body, and run-output Blob paths into `pending_file_deletions` (009 D3) (PR4)

**Checkpoint**: Script skills run from the browser tab with isolation and first-run approval.

---

## Phase 6: User Story 4 — Failed-Run Issue Drafts (P2, PR5) **`[Q14 review]`**

**Goal**: A failed run can produce a sanitized GitHub issue draft, filed only after an approval card, via a connected GitHub write tool source.

**Independent test**: Quickstart A6.

### Tests first

- [ ] T037 [P] [US4] Add `FAKE_MCP_GITHUB_ISSUES=1` to `tests/fake-mcp/server.ts` and write `tests/unit/github-issue-recognize.test.ts` (recognition by tool names, not URL — Q12) (PR5)
- [ ] T038 [P] [US4] Write `tests/integration/skill-issue.test.ts` **`[Q14 review]`** covering prepare/confirm, concurrent double-confirm (one create), secret stripping, declined card files nothing, and missing/drifted source refused (SK3, SK6) (PR5)

### Implementation

- [ ] T039 [P] [US4] Implement GitHub issue-source recognition in `lib/server/skills/github-recognize.ts` matching `contracts/github-tools.md` (PR5)
- [ ] T040 [US4] **`[Q14 review]`** Implement `prepareSkillIssue` and `confirmSkillIssue` in `lib/server/skills/issue-export.ts` (at-most-once, `maxRetries: 0`, no token in the sandbox) (PR5)
- [ ] T041 [US4] Add issue actions to `lib/server/actions/skills.ts` and `components/skills/skill-issue-dialog.tsx` (fault routing: skill repo vs this project vs owner choice) (PR5)
- [ ] T042 [US4] Write `tests/e2e/skills-issue.spec.ts` for A6 (PR5)

**Checkpoint**: Failed runs can be reported without automatic filing.

---

## Phase 7: User Story 5 — Chat Files and Optional 011 Save (P2, PR6)

**Goal**: Run files are downloadable in chat. If Q19's default is accepted, the owner can save them as 011 artifacts with `origin = 'skill_run'` and skill metadata; never auto-capture.

**Independent test**: Quickstart A7 and A8.

### Tests first

- [ ] T043 [P] [US5] Write `tests/integration/skill-run-outputs.test.ts` covering download headers, size limits, owner gating, and deletion drain of output Blob paths (PR6)
- [ ] T044 [P] [US5] If Q19 default is accepted, write `tests/integration/skill-run-artifact.test.ts` covering `saveSkillRunOutputAsArtifact` sets `origin = 'skill_run'`, `skill_run_id`, `skill_name`, and `skill_version`, does not auto-save, and still no-ops cleanly if 011 tables are not yet present (document the skip) (PR6)

### Implementation

- [ ] T045 [US5] Implement `GET /api/skills/runs/[skillRunId]/outputs/[outputId]/download` and `.../log` routes matching `contracts/http-routes.md` (PR6)
- [ ] T046 [P] [US5] Show run outputs in chat / run detail with safe names and a download control (`components/skills/skill-run-outputs.tsx`) (PR6)
- [ ] T047 [US5] **`[Q14 review]`** If Q19 default is accepted, implement `saveSkillRunOutputAsArtifact` (and optional `propose_artifact` reuse) in `lib/server/skills/artifacts.ts`, calling 011's service when available (PR6)
- [ ] T048 [US5] Implement `deleteSkill` (confirm required) and verify A8 (persona delete already queued in T036) (PR6)

**Checkpoint**: Files return to the chat; optional artifact save uses the reserved 011 hook only on explicit action.

---

## Phase 8: Polish, Security Hardening & Validation (PR7)

- [ ] T049 Verify `tests/integration/route-sweep.test.ts` covers new skills pages, actions, and `/api/skills/*` routes (PR7)
- [ ] T050 Add threat rows `SK1`–`SK8` from `plan.md` to `specs/009-security-hardening/threat-model.md` and log removal checks in `specs/009-security-hardening/reviews/removal-checks.md` (PR7)
- [ ] T051 [P] Write `tests/integration/skill-injection.test.ts` (planted SKILL.md text cannot skip cards, raise limits, or auto-file issues — SK1) (PR7)
- [ ] T052 [P] Write `tests/integration/skill-pin.test.ts` (runs use the snapshot, not a later GitHub change — SK2) (PR7)
- [ ] T053 Run full CI (`typecheck`, `lint`, `test:unit`, `test:integration`, `test:e2e`, `licence:check`) and confirm `quickstart.md` A1–A8 pass (PR7)
- [ ] T054 Record the license check for `xlsx` and `docx` at `github.com/anthropics/skills@e4bb5d96` (L1) before any bundling; keep in-repo fixtures synthetic (C-13) (PR7)
- [ ] T055 Execute live checks L2–L5 when the owner provides a sandbox project and (for L5) a GitHub write source: AnimSpec hash pass/fail on the same image/arch, xlsx LibreOffice recalc, docx with network denied, optional issue draft to a throwaway test repo (PR7)
- [ ] T056 Confirm C-13 (no private brand records, deploy URLs, keys, or registry content). Roadmap restatus of 013 to `specced` is a **separate** roadmap-skill PR, not this package (PR7)

---

## Dependencies & Execution Order

- **Phase 1** starts immediately. **Phase 2** depends on Phase 1 and **blocks Phases 3–7**.
- **US1 (Phase 3)** depends on Phase 2 (MVP start: install + enable).
- **US2** depends on US1 enablement + Phase 2.
- **US3** depends on US2 tools and Phase 2's fake driver (production driver in T031–T032).
- **US4** depends on US3 failed-run records.
- **US5** depends on US3 outputs; 011 save is optional.
- **Phase 8** depends on Phases 3–7.

### Parallel opportunities

- T002/T003/T004/T005; T006/T007; T010/T011/T013; T015/T016; T023/T024; T028/T029/T030; T037/T038; T043/T044; T051/T052.

### MVP scope

Phase 1–5 (PR1–PR4): install, progressive disclosure, and hosted sandbox execution with first-run approval. US4, US5, and live dogfood follow.
