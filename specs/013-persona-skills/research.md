# Research: Persona Skills with Sandboxed Execution (013)

Phase 0 for [plan.md](./plan.md). Grounded in `origin/main` (post-#166 `c0ef92a`), the Agent Skills specification (https://agentskills.io/specification and the client-implementation guide, checked 2026-11-21), Vercel Sandbox docs (SDK, firewall, timeouts, checked 2026-11-21), and existing patterns from 001 (approvals, `CARDLESS_TOOLS`, `turn-core.ts`), 006/011 proposal cards, 009 (`pending_file_deletions`, `threat-model.md`, `route-sweep.test.ts`), 010 (OAuth tool sources, Q12 recognition), and 011's reserved `skill_run` artifact origin (#165).

## R1. Agent Skills format and progressive disclosure

- **Decision**: Validate and load skills exactly as the Agent Skills specification defines (2026-11-21):
  - Directory with required `SKILL.md`; optional `scripts/`, `references/`, `assets/`, and other files.
  - YAML frontmatter: required `name` (1–64, `[a-z0-9-]`, no leading/trailing/consecutive hyphens, must match the parent directory) and `description` (1–1024, non-empty); optional `license`, `compatibility` (≤ 500), `metadata` (string-to-string), experimental `allowed-tools` (space-separated string, not a YAML list).
  - Three loading stages: discovery (name + description only), activation (full `SKILL.md` body), execution (scripts and referenced files on demand).
  - Relative file references stay one level deep from `SKILL.md` when we load them; path escape is refused.
- **Rationale**: Conformance is an explicit differentiator: a skill written for another compatible client must run unchanged at the format level. The official `skills-ref validate` rules match these constraints.
- **Alternatives rejected**:
  - Inventing a Persona Studio-only skill format: breaks portability.
  - Treating `allowed-tools` as a C-11 bypass: violates Constitution IV and C-11.
  - Injecting every skill body into every turn: wastes context and ignores progressive disclosure.

## R2. Storage, pinning, and import safety

- **Decision**: Store an immutable `skill_versions` snapshot (tar/zip of the validated skill root) in the private Blob store (`lib/server/blob.ts`) under `skills/{ownerId}/{skillId}/{version}-{sha256}.tgz`, plus the `SKILL.md` text and frontmatter in Postgres for catalog queries. Pin GitHub imports to a commit SHA and content hash; pin ZIP imports to a content hash. Enablement is per persona (`persona_skills`).
- **Rationale**: Matches 006/011's "approve, then store a hash-bound snapshot" pattern. Re-install or update is a new version, which also resets first-code-run approval (FR-005).
- **Alternatives rejected**:
  - Re-cloning GitHub on every run: supply-chain drift and a live network dependency inside the run path.
  - Storing only `SKILL.md` and fetching scripts later: scripts could change under a pin.

## R3. Who drives the run (Q22) and the sandbox API (Q18)

- **Decision (recommended default, awaiting owner)**:
  - **Option A:** `runPersonaTurn` (`lib/server/chat/turn-core.ts`) stays in-process. Built-in tools (`activate_skill`, `run_skill_command`, maybe `read_skill_file`) are registered like `propose_artifact`. `run_skill_command` starts a sandbox, copies the pinned skill folder and approved inputs in, runs one command, streams or returns output, copies produced files out, and always `stop()`s the sandbox in `finally`.
  - **Provider (Q18 recommended):** Vercel Sandbox via `@vercel/sandbox` (new dependency; owner's install approval required). `Sandbox.create({ timeout, networkPolicy: "deny-all", persistent: false, resources, image })`, then `runCommand`, `readFile`/`download`, `stop()`. Default session timeout is 5 minutes (Vercel default); product cap can be lower. On Vercel, authentication is deployment-level OIDC/project credentials, never passed into the sandbox `env`.
- **Rationale**: Keeps C-11 cards, citations, memory, cost limits, and audit in one loop; no model key in the sandbox. Vercel Sandbox is already in the same account as the app. Firewall supports `deny-all` and allow-lists (Q20).
- **Alternatives rejected**:
  - Option B (harness such as opencode inside the sandbox) in v1: second model loop, tool calls, and a model key outside Studio's cards. Deferred; any later harness MUST surface tool calls as approval cards and use only the owner's scoped key.
  - Railway sandboxes: higher cost for this workload and a second vendor (roadmap comparison, 2026-11-21).
  - In-browser WASM: out of scope; cannot run Node native canvas, LibreOffice, or pandoc reliably.

## R4. Approvals (C-11, Q14)

- **Decision**: Three card kinds, all hash-bound with a conditional SQL claim (`UPDATE ... WHERE status = 'proposed'`):
  1. **Install** (`propose_skill_install`): full `SKILL.md`, file list, license, source, pin.
  2. **First code run** of a pinned version (`approve_skill_code_run`): command, network policy, timeout. Later runs of the same pin skip this card but not other limits.
  3. **Issue draft** (`propose_skill_issue`) and, if Q19 is accepted, **artifact save** (reuse 011 `propose_artifact` / "Save to Artifacts").
- Wire proposal tools through `lib/server/mcp/policy.ts` (`CARDLESS_TOOLS`) and `turn-core.ts`. All of those slices need **Q14 review**.
- Bound proposals per reply (count before `await`, including resumed turns) so planted skill text cannot flood cards.

## R5. Network, secrets, and teardown

- **Decision**: Create every sandbox with `networkPolicy: "deny-all"` and `persistent: false`. If Q20's recommended default is accepted, an owner-approved allow-list (declared at install / first run) may be applied with a custom policy `{ allow: [...] }`. Never put secrets in `env` or files copied into the sandbox. Always `stop()` after the run, on timeout, on owner stop, and on failure. Record sandbox image and architecture on the run row (needed for AnimSpec hash comparisons).
- **Alternatives rejected**: Default `allow-all` (Vercel default) — too open for untrusted skill scripts.

## R6. Output files and the 011 hook (Q19)

- **Decision (recommended default, awaiting owner)**: Store run outputs in Blob (`skill-runs/{ownerId}/{runId}/{safeName}`) and attach them to the chat. Saving as an 011 artifact is an explicit owner action that sets `artifacts.origin = 'skill_run'` and the reserved `skill_run_id`, `skill_name`, and `skill_version` (no FK required by 011). Auto-capture is out. If the owner chooses chat-only, leave those columns null and still deliver files in chat.
- **Rationale**: Matches 011's already-recorded rule that skill-run files enter Artifacts only via proposal tools or "Save to Artifacts". Avoids a hard 011 implementation dependency for chat delivery.

## R7. Failed-run GitHub issues (Clarification 6)

- **Decision (recommended default)**: Reuse 010-connected MCP tool sources. Recognize a GitHub issue writer by tool names (for example a create-issue / open-issue tool), never by URL (Q12). `prepareSkillIssue` stores title, body, destination, and SHA-256; `confirmSkillIssue` claims `prepared → creating` once and calls the write tool once (`callToolWithTimeout`, `maxRetries: 0`). No GitHub token enters the sandbox. Destination: skill home repo for a skill defect, this project for a runner/sandbox defect, owner choice when unclear.
- **Rationale**: Matches 006 Drive and 011 Notion export. The documented GitHub MCP readonly URL is not sufficient; the owner must connect a source that exposes a write-issue tool at Needs approval.
- **Alternatives rejected**: Putting a fine-grained PAT into the sandbox; a first-party GitHub App unique to 013 without reusing 010.

## R8. Test skills and licensing

- **Decision**: Quickstart and CI (where feasible) use:
  1. **AnimSpec** first (public docs https://tosin2013.github.io/animspec/, `npm` package `animspec`): Node 22, native canvas, schema-validated JSON, frame output, hash pass/fail within the same processor type (record image + arch).
  2. **`xlsx`** from `github.com/anthropics/skills` at `e4bb5d96` (`skills/xlsx`): Python `openpyxl` / `pandas`, LibreOffice headless recalc, formula-error counts.
  3. **`docx`** from the same repo and commit (`skills/docx`): Node docx-js, pandoc, Python helpers, **network off**.
- The README at `e4bb5d96` states those document skills are Apache-2.0. **Re-confirm the license at implementation time before any bundling.** Testing against a clone is not redistribution; do not vendor those trees into this public repo unless the license clearly allows it. In-repo fixtures stay synthetic (C-13).
- A fake in-process sandbox (`FAKE_SKILL_SANDBOX=1`) covers unit/integration/e2e without calling Vercel; live checks (L-series) use a real sandbox on the owner's project when credentials exist.

## R9. UI and accessibility

- **Decision**: Add a Skills area (persona Tools or a `/skills` workspace page plus per-persona enablement) and chat cards for install, first code run, and issue drafts. Keyboard operable, visible focus, polite live regions, persona color paired with name. Axe checks in e2e (Constitution VIII).
