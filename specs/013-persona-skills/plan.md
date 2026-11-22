# Implementation Plan: Persona Skills with Sandboxed Execution

**Branch**: `013-persona-skills` (feature directory `specs/013-persona-skills`) | **Date**: 2026-11-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/013-persona-skills/spec.md`

## Summary

Skills (013) let the owner install Agent Skills packages, attach them per persona, load them with progressive disclosure, and run bundled scripts in a hosted sandbox started from the web app — no user computer required.

**Technical approach** (grounded in `origin/main` post-#166 `c0ef92a`):

- **Format**: Validate `SKILL.md` frontmatter and folder layout against the Agent Skills specification (https://agentskills.io/specification, checked 2026-11-21). Discovery sends name+description; `activate_skill` / `read_skill_file` load the rest on demand.
- **Snapshots**: Immutable `skill_versions` archives in private Blob (`lib/server/blob.ts`). GitHub imports pin commit + sha256; ZIP imports pin sha256.
- **Approvals (C-11, Q14)**: Install, first code run of a pin, and issue drafts are hash-bound proposal cards wired through `lib/server/mcp/policy.ts` and `lib/server/chat/turn-core.ts`.
- **Driver (Q22 recommended: Option A)**: Persona Studio's AI SDK loop stays in-process. The sandbox only runs approved commands and returns output. No model key in the sandbox. A harness backend is deferred.
- **Provider (Q18 recommended: Vercel Sandbox)**: `@vercel/sandbox` (new dependency; owner install approval required). `networkPolicy: "deny-all"` (Q20 recommended: optional declared allow-list after approval), `persistent: false`, short timeout, `stop()` in `finally`. Fake driver for tests.
- **Outputs (Q19 recommended)**: Files always return to the chat. Saving as 011 artifacts uses reserved `origin = 'skill_run'` and skill metadata, only via `propose_artifact` or "Save to Artifacts".
- **Issues (Clarification 6 recommended)**: Connected GitHub MCP write source, recognized by tool names (Q12); at-most-once create; never a token in the sandbox.
- **Deletion**: Queue skill and run Blob paths in `pending_file_deletions` (009 D3).

> **Migration numbering note**: Highest on `main` is `drizzle/0018_room_runs.sql`. **003 is in progress** and may claim `0019+`; **011 is specced** and will also need a migration when implemented. Assign `drizzle/00xx_persona_skills.sql` at implementation time.

> **File overlaps with 003 and 011**: `lib/server/db/schema.ts`, `drizzle/`, `lib/chat/types.ts`, `lib/server/chat/turn-core.ts`, `lib/server/mcp/policy.ts`, `lib/server/rate-limit.ts`, `lib/server/blob.ts`, `lib/server/repos/personas.ts`, `components/studio-sidebar.tsx`, `tests/integration/route-sweep.test.ts`, and (if Q19 is accepted) `lib/server/artifacts/`. Rebase onto then-current `main`.

> **Unresolved clarifications** (recommended defaults used below): Q18 Vercel Sandbox; Q19 explicit artifact save only; Q20 deny-all unless declared and allowed; Q21 no persona-tool calls from the sandbox in v1; Q22 Option A; GitHub issues via a connected write tool source.

## Technical Context

**Language/Version**: TypeScript 5.7 (strict), Node.js 24 on Vercel (22+ locally); ESM.

**Primary Dependencies**:

- **New (owner install approval required):** `@vercel/sandbox` if Q18 is accepted.
- Reused: `drizzle-orm`, `@vercel/blob`, `@ai-sdk/mcp`, `ai`, `zod`, `lib/server/mcp/policy.ts`, `lib/server/chat/turn-core.ts`, `lib/server/blob.ts`, `lib/server/persona-delete.ts`, `lib/server/rate-limit.ts`, 011 artifact types/service when present.

**Storage**: Neon Postgres via Drizzle (`lib/server/db/schema.ts`, migration numbered at implementation time) — enums and tables in [data-model.md](./data-model.md). Private Blob for skill archives, proposal payloads, run logs, and outputs.

**Testing**: Vitest unit (frontmatter validation, path safety, license parse); PGlite integration (schema, scoping, proposal claims, deletion drain, fake sandbox, fake GitHub MCP); Playwright e2e + axe with `AI_PROVIDER=mock` and `FAKE_SKILL_SANDBOX=1` (A1–A8). Live L1–L5 on the owner's project.

**Target Platform**: Vercel (Node.js runtime) and self-hosted Node 24 (Sandbox credentials documented as a deployment secret when not on Vercel).

**Performance Goals**: Discovery catalog adds only name+description per enabled skill; install validation returns in a few seconds for a typical skill zip; sandbox start+short command should complete within the 5-minute cap (AnimSpec / xlsx may need the full cap).

**Constraints**: Single-owner scoping; zero unapproved installs, first code runs, artifact saves, or issue filings; zero secrets in the sandbox; zero orphaned Blobs; no hard dependency on a not-yet-implemented 011 for chat delivery; C-13 synthetic fixtures.

**Scale/Scope**: Per-owner skill cap (e.g. 50, configurable), `maxUploadBytes()` for zips and outputs, default 5-minute run cap, `MAX_SKILL_PROPOSALS_PER_REPLY = 3`.

## Constitution Check

_GATE: Checked before Phase 0 research, and re-checked after Phase 1 design._

| Gate   | Principle                               | What this plan does                                                                                                                     | Pre-research | Post-design |
| ------ | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ----------- |
| G-I    | I. Independent open-source governance   | Generic Agent Skills support; GitHub recognized by tool names (Q12); core studio works without skills or a sandbox provider configured. | PASS         | PASS        |
| G-II   | II. Solo-user-first, optional add-ons   | No orgs or marketplace; script execution is unavailable until the provider is configured; instruction-only skills still work.           | PASS         | PASS        |
| G-III  | III. Grounded by default                | Skills do not replace citations; persona tools stay in the Studio loop (Q21 default).                                                   | PASS         | PASS        |
| G-IV   | IV. User approves every lasting change  | Install, first code run, issue filing, and artifact save are card-gated (C-11). Tasks flagged for Q14.                                  | PASS         | PASS        |
| G-V    | V. Privacy boundary                     | Private Blob; owner-scoped queries; no secrets in the sandbox; C-13 fixtures.                                                           | PASS         | PASS        |
| G-VI   | VI. Provider-agnostic models            | Skills tools use the AI SDK `tool()`; the sandbox is not a second model provider.                                                       | PASS         | PASS        |
| G-VII  | VII. Serverless-friendly, durable state | Postgres + Blob; short-lived sandboxes; durable run rows and logs.                                                                      | PASS         | PASS        |
| G-VIII | VIII. Accessible by default             | Keyboard-operable cards, lists, and dialogs; live regions; axe in e2e.                                                                  | PASS         | PASS        |
| G-IX   | IX. Tested behavior at trust boundaries | Tests for validation, approvals, isolation, hash binding, at-most-once issues, deletion, and path safety; threat rows SK1–SK8.          | PASS         | PASS        |

**Result**: All gates pass. `@vercel/sandbox` is an optional add-on behind owner install approval (G-II).

## Threat Rows (added to `specs/009-security-hardening/threat-model.md`)

| ID  | Risk                                                                                       | Control                                                                                  | Test                                                     |
| --- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| SK1 | Skill text or a reference file injects instructions that skip approvals or request secrets | Full-text install card; `allowed-tools` cannot bypass C-11; proposal caps before `await` | `skill-injection.test.ts`                                |
| SK2 | Supply-chain drift: a GitHub skill changes after install                                   | Pin commit + content hash; runs use the snapshot, not a live clone                       | `skill-pin.test.ts`                                      |
| SK3 | Secrets leak into the sandbox env or a filed issue                                         | Allow-listed non-secret env only; issue body sanitized; assertions in driver tests       | `skill-sandbox-isolation.test.ts`, `skill-issue.test.ts` |
| SK4 | Sandbox reaches the network or other tenants                                               | `deny-all` default; approved allow-list only; `persistent: false`; destroy after run     | `skill-sandbox-isolation.test.ts`                        |
| SK5 | Code runs without the first-run card, or a new pin inherits an old approval                | `first_code_run_approved_at` is per `skill_version_id`                                   | `skill-code-run-approval.test.ts`                        |
| SK6 | Issue draft or install double-submit creates duplicates                                    | Conditional SQL claims                                                                   | `skill-proposals.test.ts`, `skill-issue.test.ts`         |
| SK7 | Zip/Git path escape or symlink write outside the skill root                                | Path validation before store and before sandbox copy                                     | `skill-archive-safety.test.ts`                           |
| SK8 | Another owner reads skills, downloads outputs, or starts a run                             | `ownerId` first; `route-sweep.test.ts`                                                   | `skill-scoping.test.ts`                                  |

## Project Structure

### Documentation (this feature)

```text
specs/013-persona-skills/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md, tasks.md
├── contracts/ (README.md, skill-types.ts, server-actions.md, http-routes.md, sandbox.md, github-tools.md)
└── checklists/requirements.md
```

### Source Code (repository root, at implementation)

```text
lib/skills/types.ts
lib/server/skills/          # validate, import, service, propose-tool, run-tool, sandbox drivers
lib/server/repos/skills.ts
lib/server/actions/skills.ts
lib/server/db/schema.ts     # + 013 enums/tables, rate actions
lib/server/chat/turn-core.ts
lib/server/mcp/policy.ts
app/(studio)/skills/        # or persona Tools tab
app/api/skills/             # upload, output download, log
components/skills/          # list, install card, run output, issue dialog
tests/unit/, tests/integration/, tests/e2e/skills.spec.ts
```

## Suggested PR Slices

| PR  | Contents                                                                                                             | Review Gate                                 |
| --- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| PR1 | Schema & migration (`00xx` at implementation time), types, validation, repo, Blob helpers, rate limits, fake sandbox | normal                                      |
| PR2 | US1 install (GitHub/ZIP), enablement UI, install approval cards                                                      | **Q14 review** (approval)                   |
| PR3 | US2 discovery/activation tools in `turn-core.ts` / `policy.ts`                                                       | **Q14 review** (tool execution)             |
| PR4 | US3 `run_skill_command`, Vercel (or chosen) driver, first-code-run cards, isolation tests                            | **Q14 review** (code execution)             |
| PR5 | US4 issue drafts + fake GitHub MCP                                                                                   | **Q14 review** (write-tool confirmation)    |
| PR6 | US5 chat downloads + optional 011 `skill_run` save                                                                   | **Q14 review** if the proposal path is used |
| PR7 | Threat rows SK1–SK8 + removal checks, quickstart A1–A8 / L1–L5, license notes, docs                                  | normal                                      |

## Complexity Tracking

No constitution violations. The only new production dependency contemplated is `@vercel/sandbox` (or another provider SDK if Q18 changes), and it requires the owner's install approval. A fake driver keeps CI offline.
